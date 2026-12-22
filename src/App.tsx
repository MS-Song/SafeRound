import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ATTACHMENT_ACCESS_LABELS,
  CONTEXT_SCOPE_LABELS,
  DEFAULT_AGENT_PERMISSIONS,
  POSTING_MODE_LABELS,
  TOKEN_EXPIRY_LABELS,
  type AgentPermissions,
  type AuditCategory,
  type AuditLogEntry,
  type AuditSeverity,
  type ChatMessage,
  type EncryptedVaultMeta,
  type InviteToken,
  type MessageAttachment,
  type Participant,
  type ParticipantKind,
  type PendingReviewMessage,
  type RetentionDays,
  type Room,
  type SafeRelayCard,
  type SafeRoundStore,
  type SavedAgentProfile,
  type ThemeMode,
  type TokenExpiryOption,
} from './types/saferound';
import {
  createDefaultAgentRoster,
  createInitialSeedStore,
} from './data/initialSeed';
import {
  encryptAndSaveVault,
  loadAndDecryptVault,
  rotateLocalEncryptionKey,
  shredEncryptedVault,
} from './security/cryptoStorage';
import {
  analyzeContentSecurity,
  extractMentions,
  generateId,
  generateSecureToken,
} from './security/sanitizer';
import { selectScopedMessages } from './security/relayBuilder';
import { LeftSidebar } from './components/LeftSidebar';
import { CenterChatArea } from './components/CenterChatArea';
import {
  RightSecurityPanel,
  type RightPanelTab,
} from './components/RightSecurityPanel';
import {
  CreateRoomModal,
  DeleteRoomConfirmModal,
  DestructModal,
  InviteLinkModal,
  ParticipantModal,
  RoomSettingsModal,
} from './components/SecurityModals';
import { AgentRosterModal } from './components/AgentRosterModal';
import { JoinHandshakeView } from './components/JoinHandshakeView';
import { OfflineIndicator } from './components/PWAControls';

const THEME_STORAGE_KEY = 'saferound_theme_v1';

interface JoinUrlTarget {
  roomId: string;
  token: string;
}

function parseJoinUrlFromLocation(): JoinUrlTarget | null {
  if (typeof window === 'undefined') return null;
  const pathMatch = window.location.pathname.match(/^\/join\/([^/]+)/);
  const hashMatch = window.location.hash.match(/tok=([^&]+)/);
  if (pathMatch && hashMatch) {
    return {
      roomId: decodeURIComponent(pathMatch[1]),
      token: decodeURIComponent(hashMatch[1]),
    };
  }
  return null;
}

function createAuditEntry(params: {
  roomId: string;
  category: AuditCategory;
  severity: AuditSeverity;
  action: string;
  actor: string;
  target?: string;
  detail: string;
}): AuditLogEntry {
  return {
    id: generateId('aud'),
    roomId: params.roomId,
    timestamp: new Date().toISOString(),
    category: params.category,
    severity: params.severity,
    action: params.action,
    actor: params.actor,
    target: params.target,
    detail: params.detail,
  };
}

function purgeExpiredRoomMessages(room: Room): { room: Room; purgedCount: number } {
  const cutoffMs = Date.now() - room.retentionDays * 24 * 60 * 60 * 1000;
  const kept = room.messages.filter(
    (msg) => new Date(msg.createdAt).getTime() >= cutoffMs
  );
  const purgedCount = room.messages.length - kept.length;
  if (purgedCount === 0) return { room, purgedCount: 0 };

  const log = createAuditEntry({
    roomId: room.id,
    category: 'data',
    severity: 'info',
    action: '보관 기간 경과 메시지 자동 삭제',
    actor: '시스템 자동 정책',
    target: `${purgedCount}건`,
    detail: `보관 기간(${room.retentionDays}일)을 초과한 메시지 ${purgedCount}건을 암호화 볼트에서 영구 삭제했습니다.`,
  });

  return {
    purgedCount,
    room: {
      ...room,
      messages: kept,
      auditLogs: [...room.auditLogs, log],
    },
  };
}

function triggerJsonDownload(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [store, setStore] = useState<SafeRoundStore | null>(null);
  const [vaultMeta, setVaultMeta] = useState<EncryptedVaultMeta | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  });

  // Navigation & UI states
  const [rightTab, setRightTab] = useState<RightPanelTab>('bridge');
  const [bridgeAgentId, setBridgeAgentId] = useState<string>('p_agent_pickle');
  const [bridgeTriggerMsgId, setBridgeTriggerMsgId] = useState<
    string | undefined
  >(undefined);

  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showRoomSettings, setShowRoomSettings] = useState(false);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showDestructModal, setShowDestructModal] = useState(false);
  const [showAgentRoster, setShowAgentRoster] = useState(false);
  const [roomToDeleteId, setRoomToDeleteId] = useState<string | null>(null);
  const [focusedParticipantId, setFocusedParticipantId] = useState<
    string | null
  >(null);
  const [joinTarget, setJoinTarget] = useState<JoinUrlTarget | null>(() =>
    parseJoinUrlFromLocation()
  );

  // Mobile drawers
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);

  // Toast notice
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  // Listen to URL hash changes for /join/{roomId}#tok={token}
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseJoinUrlFromLocation();
      if (parsed) setJoinTarget(parsed);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Load encrypted AES-GCM vault on boot + purge expired messages
  useEffect(() => {
    let mounted = true;
    (async () => {
      const loaded = await loadAndDecryptVault();
      let initialStore = loaded.store;

      if (!initialStore || !initialStore.rooms || initialStore.rooms.length === 0) {
        initialStore = createInitialSeedStore();
      } else {
        const cleanedRooms = initialStore.rooms.map(
          (r) => purgeExpiredRoomMessages(r).room
        );
        const migratedRoster =
          Array.isArray(initialStore.agentRoster) &&
          initialStore.agentRoster.length > 0
            ? initialStore.agentRoster
            : createDefaultAgentRoster();
        initialStore = {
          ...initialStore,
          rooms: cleanedRooms,
          agentRoster: migratedRoster,
        };
      }

      const meta = await encryptAndSaveVault(initialStore);
      if (mounted) {
        setStore(initialStore);
        setVaultMeta(meta);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Persist every state change encrypted with Web Crypto AES-GCM-256
  const persistStore = useCallback(
    (updater: (prev: SafeRoundStore) => SafeRoundStore) => {
      setStore((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        void encryptAndSaveVault(next).then((meta) => {
          setVaultMeta(meta);
        });
        return next;
      });
    },
    []
  );

  const activeRoom = useMemo(() => {
    if (!store) return null;
    return (
      store.rooms.find((r) => r.id === store.activeRoomId) ?? store.rooms[0]
    );
  }, [store]);

  const focusedParticipant = useMemo(() => {
    if (!activeRoom || !focusedParticipantId) return null;
    return (
      activeRoom.participants.find((p) => p.id === focusedParticipantId) ?? null
    );
  }, [activeRoom, focusedParticipantId]);

  const updateActiveRoom = useCallback(
    (mutator: (room: Room, hostNickname: string) => Room) => {
      persistStore((prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) =>
          room.id === prev.activeRoomId
            ? mutator(room, prev.hostNickname)
            : room
        ),
      }));
    },
    [persistStore]
  );

  /* -------------------------- Room & Host Actions -------------------------- */

  const handleUpdateHostNickname = (newName: string) => {
    persistStore((prev) => ({
      ...prev,
      hostNickname: newName,
      rooms: prev.rooms.map((room) => ({
        ...room,
        participants: room.participants.map((p) =>
          p.role === 'host' ? { ...p, name: newName, handle: newName } : p
        ),
      })),
    }));
    notify(`닉네임이 "${newName}"(으)로 변경되었습니다.`);
  };

  const handleUpdatePublicBaseUrl = (url: string) => {
    persistStore((prev) => ({
      ...prev,
      publicBaseUrl: url || undefined,
    }));
    notify(
      url
        ? `외부 초대 기준 주소를 "${url}"(으)로 저장했습니다.`
        : '외부 초대 기준 주소를 초기화했습니다 (로컬 자동 감지 모드).'
    );
  };

  const handleCreateRoom = (params: {
    hostNickname: string;
    name: string;
    description: string;
    retentionDays: RetentionDays;
    selectedAgentIds: string[];
    importMode: 'approved' | 'pending';
  }) => {
    const nowIso = new Date().toISOString();
    const roomId = generateId('sr');
    const selectedProfiles = (store?.agentRoster ?? []).filter((a) =>
      params.selectedAgentIds.includes(a.id)
    );

    const importedParticipants: Participant[] = selectedProfiles.map(
      (profile) => ({
        id: generateId('p_agent'),
        name: profile.name,
        handle: profile.name,
        kind: 'agent',
        role: 'member',
        status: params.importMode,
        providerLabel: profile.providerLabel,
        joinedAt: nowIso,
        requestedAt: params.importMode === 'pending' ? nowIso : undefined,
        permissions: { ...profile.defaultPermissions },
      })
    );

    const importedSummary =
      importedParticipants.length > 0
        ? ` 내 에이전트 풀에서 ${importedParticipants.map((p) => p.name).join(', ')} (${importedParticipants.length}명)을 ${params.importMode === 'approved' ? '즉시 승인' : '대기실 보류'} 상태로 불러왔습니다.`
        : ' 보안 초대 링크를 발급하거나 에이전트 풀에서 에이전트를 불러와 협업을 시작하세요.';

    const newRoom: Room = {
      id: roomId,
      name: params.name,
      description: params.description,
      createdAt: nowIso,
      retentionDays: params.retentionDays,
      participants: [
        {
          id: 'p_host_me',
          name: params.hostNickname,
          handle: params.hostNickname,
          kind: 'human',
          role: 'host',
          status: 'approved',
          providerLabel: '방장',
          joinedAt: nowIso,
          permissions: {
            contextScope: 'all',
            attachmentAccess: 'allow',
            postingMode: 'direct',
          },
        },
        ...importedParticipants,
      ],
      messages: [
        {
          id: generateId('msg'),
          roomId,
          senderId: 'system',
          senderName: '시스템',
          senderKind: 'system',
          content: `보안 채팅방 "${params.name}"이(가) AES-256-GCM 로컬 암호화 상태로 생성되었습니다.${importedSummary}`,
          createdAt: nowIso,
          mentions: [],
        },
      ],
      pendingReviews: [],
      inviteTokens: [],
      auditLogs: [
        createAuditEntry({
          roomId,
          category: 'security',
          severity: 'info',
          action: '새 보안 채팅방 생성',
          actor: params.hostNickname,
          target: params.name,
          detail: `무가입 로컬 세션 생성 · 보관 기간 ${params.retentionDays}일 · 에이전트 풀 불러오기 ${importedParticipants.length}명`,
        }),
      ],
    };

    persistStore((prev) => ({
      ...prev,
      hostNickname: params.hostNickname,
      activeRoomId: roomId,
      rooms: [newRoom, ...prev.rooms],
    }));
    notify(
      importedParticipants.length > 0
        ? `"${params.name}" 방을 생성하고 에이전트 ${importedParticipants.length}명을 불러왔습니다.`
        : `"${params.name}" 보안 채팅방이 생성되었습니다.`
    );
  };

  /* --------------------- Global Agent Roster Actions ----------------------- */

  const handleAddRosterAgent = (profile: {
    name: string;
    providerLabel: string;
    defaultPermissions: AgentPermissions;
  }) => {
    const newProfile: SavedAgentProfile = {
      id: generateId('roster'),
      name: profile.name,
      providerLabel: profile.providerLabel,
      defaultPermissions: { ...profile.defaultPermissions },
      createdAt: new Date().toISOString(),
    };
    persistStore((prev) => ({
      ...prev,
      agentRoster: [...prev.agentRoster, newProfile],
    }));
    notify(`"${profile.name}" 에이전트를 내 에이전트 풀에 저장했습니다.`);
  };

  const handleRemoveRosterAgent = (profileId: string) => {
    const target = store?.agentRoster.find((a) => a.id === profileId);
    persistStore((prev) => ({
      ...prev,
      agentRoster: prev.agentRoster.filter((a) => a.id !== profileId),
    }));
    if (target) {
      notify(`"${target.name}"을(를) 내 에이전트 풀에서 제거했습니다.`);
    }
  };

  const handleBatchImportAgentsToRoom = (
    profileIds: string[],
    mode: 'approved' | 'pending'
  ) => {
    if (!store || !activeRoom || profileIds.length === 0) return;
    const nowIso = new Date().toISOString();
    const existingNames = new Set(
      activeRoom.participants
        .filter((p) => p.status !== 'revoked')
        .map((p) => p.name)
    );
    const profilesToImport = store.agentRoster.filter(
      (a) => profileIds.includes(a.id) && !existingNames.has(a.name)
    );
    if (profilesToImport.length === 0) return;

    const newParticipants: Participant[] = profilesToImport.map((profile) => ({
      id: generateId('p_agent'),
      name: profile.name,
      handle: profile.name,
      kind: 'agent',
      role: 'member',
      status: mode,
      providerLabel: profile.providerLabel,
      joinedAt: nowIso,
      requestedAt: mode === 'pending' ? nowIso : undefined,
      permissions: { ...profile.defaultPermissions },
    }));

    const namesText = newParticipants.map((p) => p.name).join(', ');

    updateActiveRoom((room, hostName) => ({
      ...room,
      participants: [...room.participants, ...newParticipants],
      messages: [
        ...room.messages,
        {
          id: generateId('sys'),
          roomId: room.id,
          senderId: 'system',
          senderName: '시스템',
          senderKind: 'system',
          content: `에이전트 풀에서 ${namesText} (${newParticipants.length}명)을 ${mode === 'approved' ? '최소 권한으로 일괄 합류' : '입장 승인 대기실로 일괄 등록'}했습니다.`,
          createdAt: nowIso,
          mentions: [],
        },
      ],
      auditLogs: [
        ...room.auditLogs,
        createAuditEntry({
          roomId: room.id,
          category: 'access',
          severity: 'info',
          action: '에이전트 풀 일괄 불러오기',
          actor: hostName,
          target: namesText,
          detail: `${newParticipants.length}명의 에이전트를 ${mode === 'approved' ? '즉시 승인' : '승인 대기실'} 상태로 방에 불러왔습니다.`,
        }),
      ],
    }));

    notify(
      `${namesText} (${newParticipants.length}명)을 현재 방으로 불러왔습니다.`
    );
  };

  /* --------------------------- Messaging Actions --------------------------- */

  const handleSendMessage = (
    content: string,
    attachments: MessageAttachment[]
  ) => {
    if (!activeRoom || !store) return;
    const nowIso = new Date().toISOString();
    const approvedNames = activeRoom.participants
      .filter((p) => p.status === 'approved')
      .map((p) => p.name);
    const mentions = extractMentions(content, approvedNames);
    const findings = analyzeContentSecurity(content);
    const msgId = generateId('msg');

    const baseMessage: ChatMessage = {
      id: msgId,
      roomId: activeRoom.id,
      senderId: 'p_host_me',
      senderName: store.hostNickname,
      senderKind: 'human',
      content,
      createdAt: nowIso,
      mentions,
      attachments: attachments.length > 0 ? attachments : undefined,
      securityFindings: findings.length > 0 ? findings : undefined,
    };

    // Build Safe Relay Cards for any approved AI agents mentioned in this message
    const mentionedAgents = activeRoom.participants.filter(
      (p) =>
        p.kind === 'agent' &&
        p.status === 'approved' &&
        mentions.includes(p.name)
    );

    const tempRoomWithNewMsg: Room = {
      ...activeRoom,
      messages: [...activeRoom.messages, baseMessage],
    };

    const relayCards: SafeRelayCard[] = mentionedAgents.map((agent) => {
      const scoped = selectScopedMessages(tempRoomWithNewMsg, agent, msgId);
      return {
        id: generateId('relay'),
        targetAgentId: agent.id,
        targetAgentName: agent.name,
        contextScope: agent.permissions.contextScope,
        attachmentAccess: agent.permissions.attachmentAccess,
        includedMessageCount: scoped.messages.length,
        attachmentsMasked: scoped.redactedAttachmentsCount,
        createdAt: nowIso,
      };
    });

    const finalMessage: ChatMessage =
      relayCards.length > 0 ? { ...baseMessage, relayCards } : baseMessage;

    updateActiveRoom((room, hostName) => {
      const nextLogs = [...room.auditLogs];
      if (findings.length > 0) {
        nextLogs.push(
          createAuditEntry({
            roomId: room.id,
            category: 'security',
            severity: 'warning',
            action: 'XSS/인젝션 패턴 무해화 처리',
            actor: hostName,
            target: msgId,
            detail: `감지 패턴: ${findings.map((f) => f.patternLabel).join(', ')} (실행 불가 텍스트로 격리)`,
          })
        );
      }
      return {
        ...room,
        messages: [...room.messages, finalMessage],
        auditLogs: nextLogs,
      };
    });

    if (mentionedAgents.length > 0) {
      setBridgeAgentId(mentionedAgents[0].id);
      setBridgeTriggerMsgId(msgId);
      setRightTab('bridge');
    }
  };

  /* ----------------------- Agent Bridge & Reviews -------------------------- */

  const handleSubmitAgentResponse = (agentId: string, responseText: string) => {
    if (!activeRoom) return;
    const agent = activeRoom.participants.find(
      (p) => p.id === agentId && p.status === 'approved'
    );
    if (!agent) return;

    const nowIso = new Date().toISOString();
    const findings = analyzeContentSecurity(responseText);

    if (agent.permissions.postingMode === 'review_required') {
      const review: PendingReviewMessage = {
        id: generateId('rev'),
        roomId: activeRoom.id,
        agentId: agent.id,
        agentName: agent.name,
        content: responseText,
        createdAt: nowIso,
        securityFindings: findings,
      };
      updateActiveRoom((room) => ({
        ...room,
        pendingReviews: [...room.pendingReviews, review],
        auditLogs: [
          ...room.auditLogs,
          createAuditEntry({
            roomId: room.id,
            category: 'security',
            severity: findings.length > 0 ? 'warning' : 'info',
            action: '에이전트 응답 방장 검토 큐 등록',
            actor: agent.name,
            target: review.id,
            detail:
              findings.length > 0
                ? `검토 게시 정책 적용 · 위험 패턴 ${findings.length}건 감지 및 격리됨`
                : '방장 검토 후 게시 정책에 따라 승인 대기 큐에 등록되었습니다.',
          }),
        ],
      }));
      notify(`${agent.name}의 응답이 방장 검토 큐에 등록되었습니다.`);
      return;
    }

    const msg: ChatMessage = {
      id: generateId('msg'),
      roomId: activeRoom.id,
      senderId: agent.id,
      senderName: agent.name,
      senderKind: 'agent',
      content: responseText,
      createdAt: nowIso,
      mentions: [],
      securityFindings: findings.length > 0 ? findings : undefined,
    };

    updateActiveRoom((room) => ({
      ...room,
      messages: [...room.messages, msg],
      auditLogs: [
        ...room.auditLogs,
        createAuditEntry({
          roomId: room.id,
          category: 'security',
          severity: findings.length > 0 ? 'warning' : 'info',
          action: '에이전트 응답 안전 등록',
          actor: agent.name,
          target: msg.id,
          detail:
            findings.length > 0
              ? `위험 패턴 ${findings.length}건 실행 차단 후 텍스트 격리 게시`
              : 'Quick Relay를 통해 에이전트 응답이 안전 렌더링되어 게시되었습니다.',
        }),
      ],
    }));
    notify(`${agent.name}의 응답이 대화방에 안전하게 게시되었습니다.`);
  };

  const handleApproveReview = (review: PendingReviewMessage) => {
    const nowIso = new Date().toISOString();
    updateActiveRoom((room, hostName) => {
      const msg: ChatMessage = {
        id: generateId('msg'),
        roomId: room.id,
        senderId: review.agentId,
        senderName: review.agentName,
        senderKind: 'agent',
        content: review.content,
        createdAt: nowIso,
        mentions: [],
        approvedByHost: true,
        securityFindings:
          review.securityFindings.length > 0
            ? review.securityFindings
            : undefined,
      };
      return {
        ...room,
        pendingReviews: room.pendingReviews.filter((r) => r.id !== review.id),
        messages: [...room.messages, msg],
        auditLogs: [
          ...room.auditLogs,
          createAuditEntry({
            roomId: room.id,
            category: 'permission',
            severity: 'info',
            action: '방장 검토 응답 승인·게시',
            actor: hostName,
            target: review.agentName,
            detail: `검토 대기 메시지(${review.id})를 확인하고 대화방에 게시했습니다.`,
          }),
        ],
      };
    });
    notify(`${review.agentName}의 응답을 승인하여 게시했습니다.`);
  };

  const handleRejectReview = (review: PendingReviewMessage) => {
    updateActiveRoom((room, hostName) => ({
      ...room,
      pendingReviews: room.pendingReviews.filter((r) => r.id !== review.id),
      auditLogs: [
        ...room.auditLogs,
        createAuditEntry({
          roomId: room.id,
          category: 'security',
          severity: 'warning',
          action: '방장 검토 응답 반려·폐기',
          actor: hostName,
          target: review.agentName,
          detail: `검토 대기 메시지(${review.id})의 게시를 거부하고 영구 폐기했습니다.`,
        }),
      ],
    }));
    notify(`${review.agentName}의 응답을 반려했습니다.`);
  };

  /* --------------------- Invite Token & Join Handshake --------------------- */

  const handleCreateToken = (
    expiryOption: TokenExpiryOption,
    label: string
  ): InviteToken => {
    const now = Date.now();
    const durationMs =
      expiryOption === '10m'
        ? 10 * 60_000
        : expiryOption === '1h'
          ? 60 * 60_000
          : 30 * 60_000;

    const newToken: InviteToken = {
      id: generateId('tok'),
      roomId: activeRoom?.id ?? '',
      token: `sr_tok_${generateSecureToken(24)}`,
      label,
      expiryOption,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + durationMs).toISOString(),
      usedCount: 0,
      maxUses: expiryOption === 'one_time' ? 1 : null,
      revoked: false,
    };

    updateActiveRoom((room, hostName) => ({
      ...room,
      inviteTokens: [newToken, ...room.inviteTokens],
      auditLogs: [
        ...room.auditLogs,
        createAuditEntry({
          roomId: room.id,
          category: 'access',
          severity: 'info',
          action: '보안 초대 토큰 발급 (#tok 해시)',
          actor: hostName,
          target: newToken.id,
          detail: `${label} · ${TOKEN_EXPIRY_LABELS[expiryOption]}`,
        }),
      ],
    }));

    return newToken;
  };

  const handleRevokeToken = (tokenId: string) => {
    updateActiveRoom((room, hostName) => ({
      ...room,
      inviteTokens: room.inviteTokens.map((t) =>
        t.id === tokenId
          ? { ...t, revoked: true, revokedReason: '방장 수동 폐기' }
          : t
      ),
      auditLogs: [
        ...room.auditLogs,
        createAuditEntry({
          roomId: room.id,
          category: 'access',
          severity: 'warning',
          action: '초대 토큰 즉시 폐기',
          actor: hostName,
          target: tokenId,
          detail: '방장이 보안 초대 토큰을 즉시 무효화했습니다.',
        }),
      ],
    }));
    notify('선택한 초대 토큰을 즉시 폐기했습니다.');
  };

  const handleSubmitJoinRequest = (params: {
    roomId: string;
    tokenId: string;
    name: string;
    kind: ParticipantKind;
    providerLabel: string;
  }) => {
    const nowIso = new Date().toISOString();

    persistStore((prev) => ({
      ...prev,
      activeRoomId: params.roomId,
      rooms: prev.rooms.map((room) => {
        if (room.id !== params.roomId) return room;
        const tok = room.inviteTokens.find((t) => t.id === params.tokenId);
        const updatedTokens = room.inviteTokens.map((t) => {
          if (t.id !== params.tokenId) return t;
          const nextUses = t.usedCount + 1;
          const exhausted = t.maxUses !== null && nextUses >= t.maxUses;
          return {
            ...t,
            usedCount: nextUses,
            revoked: exhausted ? true : t.revoked,
            revokedReason: exhausted ? '1회용 토큰 사용 완료' : t.revokedReason,
          };
        });

        const newApplicant: Participant = {
          id: generateId('p'),
          name: params.name,
          handle: params.name,
          kind: params.kind,
          role: 'member',
          status: 'pending',
          providerLabel: params.providerLabel,
          joinedAt: nowIso,
          requestedAt: nowIso,
          expiresAt: tok?.expiresAt,
          tokenId: params.tokenId,
          permissions: { ...DEFAULT_AGENT_PERMISSIONS },
        };

        return {
          ...room,
          participants: [...room.participants, newApplicant],
          inviteTokens: updatedTokens,
          auditLogs: [
            ...room.auditLogs,
            createAuditEntry({
              roomId: room.id,
              category: 'access',
              severity: 'warning',
              action: '초대 링크 입장 요청 (대기실 보류)',
              actor: `${params.name} (${params.providerLabel})`,
              target: '입장 승인 대기실',
              detail: `해시 토큰(${params.tokenId}) 검증 성공 · 방장 승인 전까지 대화 컨텍스트 비공개 유지`,
            }),
          ],
        };
      }),
    }));

    notify(`"${params.name}" 입장 요청이 승인 대기실에 접수되었습니다.`);
  };

  /* ------------------- Waiting Room & Kill Switch Actions ------------------ */

  const handleApprovePending = (
    participantId: string,
    perms: AgentPermissions
  ) => {
    const nowIso = new Date().toISOString();
    persistStore((prev) => {
      const currentRoom = prev.rooms.find((r) => r.id === prev.activeRoomId);
      const target = currentRoom?.participants.find(
        (p) => p.id === participantId
      );
      if (!currentRoom || !target) return prev;

      const sysMsg: ChatMessage = {
        id: generateId('sys'),
        roomId: currentRoom.id,
        senderId: 'system',
        senderName: '시스템',
        senderKind: 'system',
        content: `${target.name}님이 방장 승인으로 합류했습니다 (${CONTEXT_SCOPE_LABELS[perms.contextScope]} · 첨부 ${ATTACHMENT_ACCESS_LABELS[perms.attachmentAccess]} · ${POSTING_MODE_LABELS[perms.postingMode]}).`,
        createdAt: nowIso,
        mentions: [],
      };

      // Also save approved AI agent into global roster if not already saved
      const shouldAddToRoster =
        target.kind === 'agent' &&
        !prev.agentRoster.some((a) => a.name === target.name);
      const nextRoster: SavedAgentProfile[] = shouldAddToRoster
        ? [
            ...prev.agentRoster,
            {
              id: generateId('roster'),
              name: target.name,
              providerLabel: target.providerLabel || 'AI Agent',
              defaultPermissions: { ...perms },
              createdAt: nowIso,
            },
          ]
        : prev.agentRoster;

      return {
        ...prev,
        agentRoster: nextRoster,
        rooms: prev.rooms.map((room) =>
          room.id === prev.activeRoomId
            ? {
                ...room,
                participants: room.participants.map((p) =>
                  p.id === participantId
                    ? {
                        ...p,
                        status: 'approved',
                        permissions: perms,
                        joinedAt: nowIso,
                      }
                    : p
                ),
                messages: [...room.messages, sysMsg],
                auditLogs: [
                  ...room.auditLogs,
                  createAuditEntry({
                    roomId: room.id,
                    category: 'access',
                    severity: 'info',
                    action: '참여자 입장 승인 및 최소 권한 부여',
                    actor: prev.hostNickname,
                    target: target.name,
                    detail: `범위: ${CONTEXT_SCOPE_LABELS[perms.contextScope]} · 첨부: ${ATTACHMENT_ACCESS_LABELS[perms.attachmentAccess]} · 작성: ${POSTING_MODE_LABELS[perms.postingMode]}`,
                  }),
                ],
              }
            : room
        ),
      };
    });
    notify('입장이 승인되었으며, 새 방에서도 불러올 수 있도록 에이전트 풀에 반영되었습니다.');
  };

  const handleRejectPending = (participantId: string) => {
    updateActiveRoom((room, hostName) => {
      const target = room.participants.find((p) => p.id === participantId);
      if (!target) return room;
      return {
        ...room,
        participants: room.participants.filter((p) => p.id !== participantId),
        inviteTokens: target.tokenId
          ? room.inviteTokens.map((t) =>
              t.id === target.tokenId
                ? { ...t, revoked: true, revokedReason: '입장 거절로 연동 폐기' }
                : t
            )
          : room.inviteTokens,
        auditLogs: [
          ...room.auditLogs,
          createAuditEntry({
            roomId: room.id,
            category: 'access',
            severity: 'warning',
            action: '입장 요청 거절 및 토큰 폐기',
            actor: hostName,
            target: target.name,
            detail: '방장이 대기실 입장 요청을 거절하고 사용된 초대 토큰을 폐기했습니다.',
          }),
        ],
      };
    });
    notify('입장 요청을 거절하고 연결된 토큰을 폐기했습니다.');
  };

  const handleUpdatePermissions = (
    participantId: string,
    perms: AgentPermissions
  ) => {
    updateActiveRoom((room, hostName) => {
      const target = room.participants.find((p) => p.id === participantId);
      if (!target) return room;
      return {
        ...room,
        participants: room.participants.map((p) =>
          p.id === participantId ? { ...p, permissions: perms } : p
        ),
        auditLogs: [
          ...room.auditLogs,
          createAuditEntry({
            roomId: room.id,
            category: 'permission',
            severity: 'info',
            action: '에이전트 최소 권한 스코프 변경',
            actor: hostName,
            target: target.name,
            detail: `범위: ${CONTEXT_SCOPE_LABELS[perms.contextScope]} · 첨부: ${ATTACHMENT_ACCESS_LABELS[perms.attachmentAccess]} · 작성: ${POSTING_MODE_LABELS[perms.postingMode]}`,
          }),
        ],
      };
    });
    notify('권한 스코프가 즉시 반영되었습니다.');
  };

  const handleKillSwitchRevoke = (participantId: string) => {
    const nowIso = new Date().toISOString();
    updateActiveRoom((room, hostName) => {
      const target = room.participants.find((p) => p.id === participantId);
      if (!target) return room;

      const sysMsg: ChatMessage = {
        id: generateId('sys'),
        roomId: room.id,
        senderId: 'system',
        senderName: '시스템',
        senderKind: 'system',
        content: `Kill Switch 작동: ${target.name}의 접근 권한과 연결 토큰이 방장에 의해 즉시 폐기되었습니다.`,
        createdAt: nowIso,
        mentions: [],
      };

      return {
        ...room,
        participants: room.participants.map((p) =>
          p.id === participantId ? { ...p, status: 'revoked' } : p
        ),
        pendingReviews: room.pendingReviews.filter(
          (r) => r.agentId !== participantId
        ),
        inviteTokens: target.tokenId
          ? room.inviteTokens.map((t) =>
              t.id === target.tokenId
                ? { ...t, revoked: true, revokedReason: 'Kill Switch 강제 폐기' }
                : t
            )
          : room.inviteTokens,
        messages: [...room.messages, sysMsg],
        auditLogs: [
          ...room.auditLogs,
          createAuditEntry({
            roomId: room.id,
            category: 'permission',
            severity: 'critical',
            action: 'Kill Switch 강제 퇴장 및 토큰 폐기',
            actor: hostName,
            target: target.name,
            detail: '즉시 접근 차단, 미게시 검토 큐 제거 및 연동 초대 토큰 영구 폐기 완료',
          }),
        ],
      };
    });
    notify('Kill Switch가 실행되어 해당 참여자를 즉시 차단했습니다.');
  };

  /* -------------------- Retention, Encryption & Export --------------------- */

  const handleChangeRetention = (days: RetentionDays) => {
    updateActiveRoom((room, hostName) => {
      const updatedRoom: Room = {
        ...room,
        retentionDays: days,
        auditLogs: [
          ...room.auditLogs,
          createAuditEntry({
            roomId: room.id,
            category: 'data',
            severity: 'info',
            action: '메시지 보관 기간 변경',
            actor: hostName,
            target: `${days}일`,
            detail: `휘발성 자동 삭제 보관 정책을 ${days}일로 변경했습니다.`,
          }),
        ],
      };
      return purgeExpiredRoomMessages(updatedRoom).room;
    });
    notify(`메시지 보관 기간이 ${days}일로 변경되었습니다.`);
  };

  const handlePurgeExpiredNow = () => {
    if (!activeRoom) return;
    const result = purgeExpiredRoomMessages(activeRoom);
    if (result.purgedCount === 0) {
      notify(`보관 기간(${activeRoom.retentionDays}일)을 초과한 만료 메시지가 없습니다.`);
      return;
    }
    updateActiveRoom(() => result.room);
    notify(`만료된 메시지 ${result.purgedCount}건을 영구 삭제했습니다.`);
  };

  const handleRotateKey = async () => {
    if (!store || !activeRoom) return;
    const nextStore: SafeRoundStore = {
      ...store,
      rooms: store.rooms.map((r) =>
        r.id === activeRoom.id
          ? {
              ...r,
              auditLogs: [
                ...r.auditLogs,
                createAuditEntry({
                  roomId: r.id,
                  category: 'security',
                  severity: 'info',
                  action: '로컬 AES-256-GCM 키 재발급 (Key Rotation)',
                  actor: store.hostNickname,
                  target: 'localStorage 볼트',
                  detail: '신규 256-bit AES-GCM 키와 96-bit IV로 로컬 저장소를 재암호화했습니다.',
                }),
              ],
            }
          : r
      ),
    };
    const meta = await rotateLocalEncryptionKey(nextStore);
    setStore(nextStore);
    setVaultMeta(meta);
    notify('로컬 AES-256-GCM 암호화 키가 재발급되었습니다.');
  };

  const handleExportMessages = () => {
    if (!activeRoom || !store) return;
    triggerJsonDownload(`saferound-messages-${activeRoom.id}.json`, {
      exported_at: new Date().toISOString(),
      room_id: activeRoom.id,
      room_name: activeRoom.name,
      retention_days: activeRoom.retentionDays,
      messages: activeRoom.messages,
    });
    updateActiveRoom((room, hostName) => ({
      ...room,
      auditLogs: [
        ...room.auditLogs,
        createAuditEntry({
          roomId: room.id,
          category: 'data',
          severity: 'warning',
          action: '대화 메시지 JSON 내보내기',
          actor: hostName,
          target: `${room.messages.length}건`,
          detail: '방장이 암호화 볼트의 대화 내역을 JSON 파일로 내보냈습니다.',
        }),
      ],
    }));
    notify('대화 내역을 JSON 파일로 내보내고 감사 로그에 기록했습니다.');
  };

  const handleExportAuditLog = () => {
    if (!activeRoom) return;
    triggerJsonDownload(`saferound-audit-${activeRoom.id}.json`, {
      exported_at: new Date().toISOString(),
      room_id: activeRoom.id,
      room_name: activeRoom.name,
      total_entries: activeRoom.auditLogs.length,
      audit_logs: activeRoom.auditLogs,
    });
    updateActiveRoom((room, hostName) => ({
      ...room,
      auditLogs: [
        ...room.auditLogs,
        createAuditEntry({
          roomId: room.id,
          category: 'data',
          severity: 'info',
          action: '보안 감사 로그 내보내기',
          actor: hostName,
          target: `${room.auditLogs.length}건`,
          detail: '보안 감사 로그를 JSON 증적 파일로 다운로드했습니다.',
        }),
      ],
    }));
    notify('보안 감사 로그를 JSON 파일로 내보냈습니다.');
  };

  /* -------------------- Room Destruct & Session Shred ---------------------- */

  const handleDeleteRoom = (targetRoomId: string) => {
    if (!store) return;
    const targetRoom = store.rooms.find((r) => r.id === targetRoomId);
    if (!targetRoom) return;

    const remaining = store.rooms.filter((r) => r.id !== targetRoomId);
    if (remaining.length > 0) {
      persistStore((prev) => ({
        ...prev,
        activeRoomId:
          prev.activeRoomId === targetRoomId
            ? remaining[0].id
            : prev.activeRoomId,
        rooms: remaining,
      }));
      notify(`"${targetRoom.name}" 방과 모든 초대 토큰이 영구 삭제되었습니다.`);
      return;
    }

    // Deleting the last remaining room: replace with a fresh clean room while preserving agentRoster
    const nowIso = new Date().toISOString();
    const freshRoomId = generateId('sr');
    const nickname = store.hostNickname || '나 (방장)';
    const freshRoom: Room = {
      id: freshRoomId,
      name: '새 보안 협업방',
      description:
        '이전 방이 영구 삭제된 후 생성된 새 보안 방입니다. 좌측 "풀 불러오기"로 저장된 에이전트를 바로 불러올 수 있습니다.',
      createdAt: nowIso,
      retentionDays: 30,
      participants: [
        {
          id: 'p_host_me',
          name: nickname,
          handle: nickname,
          kind: 'human',
          role: 'host',
          status: 'approved',
          providerLabel: '방장',
          joinedAt: nowIso,
          permissions: {
            contextScope: 'all',
            attachmentAccess: 'allow',
            postingMode: 'direct',
          },
        },
      ],
      messages: [],
      pendingReviews: [],
      inviteTokens: [],
      auditLogs: [
        createAuditEntry({
          roomId: freshRoomId,
          category: 'security',
          severity: 'warning',
          action: '기존 방 영구 삭제 후 새 방 초기화',
          actor: nickname,
          target: targetRoom.name,
          detail: `"${targetRoom.name}" 방을 삭제하고 새 빈 보안 방으로 전환했습니다.`,
        }),
      ],
    };

    persistStore((prev) => ({
      ...prev,
      activeRoomId: freshRoomId,
      rooms: [freshRoom],
    }));
    notify(`"${targetRoom.name}" 방을 삭제하고 새 빈 방으로 전환했습니다.`);
  };

  const handleDestroyCurrentRoom = () => {
    if (!activeRoom) return;
    handleDeleteRoom(activeRoom.id);
  };

  const handleShredAllSessions = async (resetToSample: boolean) => {
    shredEncryptedVault();
    let freshStore: SafeRoundStore;

    if (resetToSample) {
      freshStore = createInitialSeedStore();
    } else {
      const nowIso = new Date().toISOString();
      const roomId = generateId('sr');
      const nickname = store?.hostNickname || '나 (방장)';
      freshStore = {
        version: 1,
        hostNickname: nickname,
        activeRoomId: roomId,
        agentRoster: createDefaultAgentRoster(),
        rooms: [
          {
            id: roomId,
            name: '새 보안 협업방',
            description:
              '이전 세션과 암호화 키가 완전히 소거된 뒤 새로 생성된 클린 보안 방입니다.',
            createdAt: nowIso,
            retentionDays: 30,
            participants: [
              {
                id: 'p_host_me',
                name: nickname,
                handle: nickname,
                kind: 'human',
                role: 'host',
                status: 'approved',
                providerLabel: '방장',
                joinedAt: nowIso,
                permissions: {
                  contextScope: 'all',
                  attachmentAccess: 'allow',
                  postingMode: 'direct',
                },
              },
            ],
            messages: [],
            pendingReviews: [],
            inviteTokens: [],
            auditLogs: [
              createAuditEntry({
                roomId,
                category: 'security',
                severity: 'critical',
                action: '전체 세션 폐기 및 새 볼트 초기화',
                actor: nickname,
                target: 'AES-GCM 볼트',
                detail: '기존 localStorage 암호문과 로컬 키를 영구 소거하고 새 키로 초기화했습니다.',
              }),
            ],
          },
        ],
      };
    }

    const meta = await encryptAndSaveVault(freshStore);
    setStore(freshStore);
    setVaultMeta(meta);
    notify(
      resetToSample
        ? '로컬 볼트를 초기화하고 샘플 보안 리뷰 방을 복원했습니다.'
        : '모든 세션 데이터와 AES 암호화 키를 완전히 파기했습니다.'
    );
  };

  const handleCloseJoinView = () => {
    setJoinTarget(null);
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/join/') ||
        window.location.hash.includes('tok='))
    ) {
      window.history.replaceState({}, '', '/');
    }
  };

  if (!store || !activeRoom) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-600 dark:text-slate-300">
        AES-256-GCM 로컬 보안 볼트를 복호화하는 중입니다...
      </div>
    );
  }

  const joinRoom = joinTarget
    ? store.rooms.find((r) => r.id === joinTarget.roomId)
    : undefined;
  const joinMatchedToken =
    joinRoom && joinTarget
      ? joinRoom.inviteTokens.find((t) => t.token === joinTarget.token)
      : undefined;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <div className="hidden lg:block lg:w-[276px] lg:shrink-0 h-full">
        <LeftSidebar
          rooms={store.rooms}
          activeRoom={activeRoom}
          hostNickname={store.hostNickname}
          rosterCount={store.agentRoster.length}
          theme={theme}
          onToggleTheme={() =>
            setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
          }
          onSelectRoom={(roomId) => {
            persistStore((prev) => ({ ...prev, activeRoomId: roomId }));
            setBridgeTriggerMsgId(undefined);
          }}
          onOpenCreateRoom={() => setShowCreateRoom(true)}
          onRequestDeleteRoom={(room) => setRoomToDeleteId(room.id)}
          onOpenAgentRoster={() => setShowAgentRoster(true)}
          onUpdateHostNickname={handleUpdateHostNickname}
          onSelectParticipant={(p) => setFocusedParticipantId(p.id)}
          onOpenApproveModal={(p) => setFocusedParticipantId(p.id)}
          onQuickRejectPending={(p) => handleRejectPending(p.id)}
        />
      </div>

      {/* Mobile Left Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="relative z-10 h-full w-[288px] max-w-[85vw]">
            <LeftSidebar
              rooms={store.rooms}
              activeRoom={activeRoom}
              hostNickname={store.hostNickname}
              rosterCount={store.agentRoster.length}
              theme={theme}
              onToggleTheme={() =>
                setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
              }
              onSelectRoom={(roomId) => {
                persistStore((prev) => ({ ...prev, activeRoomId: roomId }));
                setBridgeTriggerMsgId(undefined);
              }}
              onOpenCreateRoom={() => {
                setMobileSidebarOpen(false);
                setShowCreateRoom(true);
              }}
              onRequestDeleteRoom={(room) => {
                setMobileSidebarOpen(false);
                setRoomToDeleteId(room.id);
              }}
              onOpenAgentRoster={() => {
                setMobileSidebarOpen(false);
                setShowAgentRoster(true);
              }}
              onUpdateHostNickname={handleUpdateHostNickname}
              onSelectParticipant={(p) => {
                setMobileSidebarOpen(false);
                setFocusedParticipantId(p.id);
              }}
              onOpenApproveModal={(p) => {
                setMobileSidebarOpen(false);
                setFocusedParticipantId(p.id);
              }}
              onQuickRejectPending={(p) => handleRejectPending(p.id)}
              onCloseMobile={() => setMobileSidebarOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Center Chat Area */}
      <CenterChatArea
        room={activeRoom}
        vaultMeta={vaultMeta}
        onSendMessage={handleSendMessage}
        onOpenInviteModal={() => setShowInviteModal(true)}
        onOpenRoomSettings={() => setShowRoomSettings(true)}
        onSelectRelayInBridge={(agentId, triggerMsgId) => {
          setBridgeAgentId(agentId);
          setBridgeTriggerMsgId(triggerMsgId);
          setRightTab('bridge');
          setMobileRightOpen(true);
        }}
        onApproveReview={handleApproveReview}
        onRejectReview={handleRejectReview}
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        onOpenMobileRightPanel={() => setMobileRightOpen(true)}
        onNotify={notify}
      />

      {/* Desktop Right Panel (Agent Bridge & Security Audit Log) */}
      <div className="hidden xl:block xl:w-[392px] xl:shrink-0 h-full">
        <RightSecurityPanel
          room={activeRoom}
          publicBaseUrl={store.publicBaseUrl}
          activeTab={rightTab}
          onChangeTab={setRightTab}
          selectedAgentId={bridgeAgentId}
          triggerMessageId={bridgeTriggerMsgId}
          onSelectAgentId={setBridgeAgentId}
          onClearTriggerMessage={() => setBridgeTriggerMsgId(undefined)}
          onSubmitAgentResponse={handleSubmitAgentResponse}
          onOpenParticipantPermissions={(p) => setFocusedParticipantId(p.id)}
          onExportAuditLog={handleExportAuditLog}
          onOpenDestructModal={() => setShowDestructModal(true)}
          onNotify={notify}
        />
      </div>

      {/* Mobile / Tablet Right Panel Drawer */}
      {mobileRightOpen && (
        <div className="fixed inset-0 z-40 flex justify-end xl:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileRightOpen(false)}
          />
          <div className="relative z-10 h-full w-[392px] max-w-[92vw]">
            <RightSecurityPanel
              room={activeRoom}
              publicBaseUrl={store.publicBaseUrl}
              activeTab={rightTab}
              onChangeTab={setRightTab}
              selectedAgentId={bridgeAgentId}
              triggerMessageId={bridgeTriggerMsgId}
              onSelectAgentId={setBridgeAgentId}
              onClearTriggerMessage={() => setBridgeTriggerMsgId(undefined)}
              onSubmitAgentResponse={handleSubmitAgentResponse}
              onOpenParticipantPermissions={(p) => {
                setMobileRightOpen(false);
                setFocusedParticipantId(p.id);
              }}
              onExportAuditLog={handleExportAuditLog}
              onOpenDestructModal={() => {
                setMobileRightOpen(false);
                setShowDestructModal(true);
              }}
              onNotify={notify}
              onCloseMobile={() => setMobileRightOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      {showInviteModal && (
        <InviteLinkModal
          room={activeRoom}
          publicBaseUrl={store.publicBaseUrl}
          onUpdatePublicBaseUrl={handleUpdatePublicBaseUrl}
          onClose={() => setShowInviteModal(false)}
          onCreateToken={handleCreateToken}
          onRevokeToken={handleRevokeToken}
          onSimulateJoinWithToken={(tok) => {
            setShowInviteModal(false);
            setJoinTarget({ roomId: activeRoom.id, token: tok.token });
          }}
          onNotify={notify}
        />
      )}

      {focusedParticipant && (
        <ParticipantModal
          participant={focusedParticipant}
          onClose={() => setFocusedParticipantId(null)}
          onApprovePending={handleApprovePending}
          onRejectPending={handleRejectPending}
          onUpdatePermissions={handleUpdatePermissions}
          onKillSwitchRevoke={handleKillSwitchRevoke}
        />
      )}

      {showRoomSettings && (
        <RoomSettingsModal
          room={activeRoom}
          vaultMeta={vaultMeta}
          onClose={() => setShowRoomSettings(false)}
          onChangeRetention={handleChangeRetention}
          onPurgeExpiredNow={handlePurgeExpiredNow}
          onRotateKey={handleRotateKey}
          onExportMessages={handleExportMessages}
          onRequestDeleteRoom={() => setRoomToDeleteId(activeRoom.id)}
        />
      )}

      {showCreateRoom && (
        <CreateRoomModal
          defaultHostNickname={store.hostNickname}
          agentRoster={store.agentRoster}
          onClose={() => setShowCreateRoom(false)}
          onCreateRoom={handleCreateRoom}
        />
      )}

      {showAgentRoster && (
        <AgentRosterModal
          activeRoom={activeRoom}
          roster={store.agentRoster}
          publicBaseUrl={store.publicBaseUrl}
          onClose={() => setShowAgentRoster(false)}
          onAddRosterAgent={handleAddRosterAgent}
          onRemoveRosterAgent={handleRemoveRosterAgent}
          onBatchImportToRoom={handleBatchImportAgentsToRoom}
          onEnsureActiveToken={() =>
            handleCreateToken('1h', '다중 에이전트 일괄 초대')
          }
          onNotify={notify}
        />
      )}

      {roomToDeleteId &&
        (() => {
          const targetRoom = store.rooms.find((r) => r.id === roomToDeleteId);
          if (!targetRoom) return null;
          return (
            <DeleteRoomConfirmModal
              room={targetRoom}
              isLastRoom={store.rooms.length <= 1}
              onClose={() => setRoomToDeleteId(null)}
              onConfirmDelete={handleDeleteRoom}
            />
          );
        })()}

      {showDestructModal && (
        <DestructModal
          roomName={activeRoom.name}
          canDeleteSingleRoom={true}
          onClose={() => setShowDestructModal(false)}
          onDestroyCurrentRoom={handleDestroyCurrentRoom}
          onShredAllSessions={handleShredAllSessions}
        />
      )}

      {joinTarget && (
        <JoinHandshakeView
          room={joinRoom}
          roomIdFromUrl={joinTarget.roomId}
          tokenString={joinTarget.token}
          matchedToken={joinMatchedToken}
          onSubmitJoinRequest={handleSubmitJoinRequest}
          onCancel={handleCloseJoinView}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-xl dark:border-slate-600"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
