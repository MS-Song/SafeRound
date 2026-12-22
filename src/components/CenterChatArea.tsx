import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  KeyRound,
  Link2,
  Menu,
  PanelRight,
  Paperclip,
  Send,
  Settings,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type {
  EncryptedVaultMeta,
  MessageAttachment,
  Participant,
  PendingReviewMessage,
  Room,
  SafeRelayCard,
} from '../types/saferound';
import {
  ATTACHMENT_ACCESS_LABELS,
  CONTEXT_SCOPE_LABELS,
} from '../types/saferound';
import { analyzeContentSecurity, generateId } from '../security/sanitizer';
import {
  buildAgentBriefingPayload,
  formatRelayPromptForCopy,
} from '../security/relayBuilder';
import {
  formatBytes,
  formatTimeShort,
  isTokenActive,
} from '../utils/formatters';
import { SafeMarkdownText } from './SafeMarkdownText';

interface CenterChatAreaProps {
  room: Room;
  vaultMeta: EncryptedVaultMeta | null;
  onSendMessage: (content: string, attachments: MessageAttachment[]) => void;
  onOpenInviteModal: () => void;
  onOpenRoomSettings: () => void;
  onSelectRelayInBridge: (agentId: string, triggerMessageId?: string) => void;
  onApproveReview: (review: PendingReviewMessage) => void;
  onRejectReview: (review: PendingReviewMessage) => void;
  onOpenMobileSidebar: () => void;
  onOpenMobileRightPanel: () => void;
  onNotify: (message: string) => void;
}

export const CenterChatArea: React.FC<CenterChatAreaProps> = ({
  room,
  vaultMeta,
  onSendMessage,
  onOpenInviteModal,
  onOpenRoomSettings,
  onSelectRelayInBridge,
  onApproveReview,
  onRejectReview,
  onOpenMobileSidebar,
  onOpenMobileRightPanel,
  onNotify,
}) => {
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIdx, setMentionStartIdx] = useState<number>(-1);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [copiedRelayId, setCopiedRelayId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const approvedParticipants = useMemo(
    () => room.participants.filter((p) => p.status === 'approved'),
    [room.participants]
  );

  const activeTokenCount = useMemo(
    () => room.inviteTokens.filter((t) => isTokenActive(t)).length,
    [room.inviteTokens]
  );

  const pendingWaitingCount = useMemo(
    () => room.participants.filter((p) => p.status === 'pending').length,
    [room.participants]
  );

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return approvedParticipants.filter(
      (p) =>
        p.role !== 'host' &&
        (p.name.toLowerCase().includes(q) ||
          (p.providerLabel ?? '').toLowerCase().includes(q))
    );
  }, [approvedParticipants, mentionQuery]);

  const draftFindings = useMemo(
    () => (draft.trim().length > 0 ? analyzeContentSecurity(draft) : []),
    [draft]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room.id, room.messages.length, room.pendingReviews.length]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [mentionQuery]);

  const detectMention = (value: string, cursorPos: number) => {
    const beforeCursor = value.slice(0, cursorPos);
    const match = beforeCursor.match(/(?:^|\s)@([가-힣A-Za-z0-9_-]*)$/);
    if (match) {
      setMentionQuery(match[1]);
      setMentionStartIdx(cursorPos - match[1].length - 1);
    } else {
      setMentionQuery(null);
      setMentionStartIdx(-1);
    }
  };

  const handleDraftChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    setDraft(nextVal);
    detectMention(nextVal, e.target.selectionStart ?? nextVal.length);
  };

  const insertMention = (participant: Participant) => {
    const textarea = textareaRef.current;
    const cursorPos = textarea?.selectionStart ?? draft.length;
    if (mentionStartIdx < 0) return;

    const before = draft.slice(0, mentionStartIdx);
    const after = draft.slice(cursorPos);
    const inserted = `@${participant.name} `;
    const nextValue = `${before}${inserted}${after}`;

    setDraft(nextValue);
    setMentionQuery(null);
    setMentionStartIdx(-1);

    requestAnimationFrame(() => {
      if (textarea) {
        const nextPos = before.length + inserted.length;
        textarea.focus();
        textarea.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed && attachments.length === 0) return;
    onSendMessage(trimmed || '(첨부파일 공유)', attachments);
    setDraft('');
    setAttachments([]);
    setMentionQuery(null);
    setMentionStartIdx(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery !== null && mentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIdx((prev) => (prev + 1) % mentionCandidates.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIdx(
          (prev) =>
            (prev - 1 + mentionCandidates.length) % mentionCandidates.length
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(mentionCandidates[highlightedIdx]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionQuery(null);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const nextItems: MessageAttachment[] = Array.from(files).map((file) => ({
      id: generateId('att'),
      name: file.name,
      sizeLabel: formatBytes(file.size),
      mimeType: file.type || 'application/octet-stream',
    }));
    setAttachments((prev) => [...prev, ...nextItems]);
    e.target.value = '';
  };

  const handleCopyRelayBriefing = async (
    card: SafeRelayCard,
    messageId: string
  ) => {
    const agent = room.participants.find((p) => p.id === card.targetAgentId);
    if (!agent) return;
    const payload = buildAgentBriefingPayload(room, agent, messageId);
    const formatted = formatRelayPromptForCopy(payload);
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedRelayId(card.id);
      onNotify(`${agent.name}용 인젝션 방어 브리핑을 복사했습니다.`);
      setTimeout(() => setCopiedRelayId(null), 2000);
    } catch {
      onNotify('클립보드 복사에 실패했습니다. 우측 에이전트 브릿지에서 복사해 주세요.');
    }
  };

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col bg-slate-50 dark:bg-slate-950">
      {/* Room header */}
      <header className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden cursor-pointer"
            aria-label="방 및 참여자 메뉴 열기"
          >
            <Menu className="h-4 w-4" />
            {pendingWaitingCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold text-white">
                {pendingWaitingCount}
              </span>
            )}
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold text-slate-900 dark:text-white">
              {room.name}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                {vaultMeta?.webCryptoActive ? 'AES-256-GCM 암호화' : '로컬 볼트 암호화'}
              </span>
              <span aria-hidden="true">·</span>
              <span>보관 {room.retentionDays}일</span>
              <span aria-hidden="true">·</span>
              <span>활성 토큰 {activeTokenCount}개</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenRoomSettings}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="보관 기간 및 암호화 볼트 설정"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">보안 설정</span>
          </button>

          <button
            type="button"
            onClick={onOpenInviteModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 text-xs font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>보안 초대 링크 생성</span>
          </button>

          <button
            type="button"
            onClick={onOpenMobileRightPanel}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 xl:hidden cursor-pointer"
            aria-label="에이전트 브릿지 및 감사 로그 열기"
            title="에이전트 브릿지 · 감사 로그"
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Pending Host Review Queue (Human-in-the-Loop for review_required agents) */}
      {room.pendingReviews.length > 0 && (
        <div className="border-b border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="text-xs font-semibold text-amber-900 dark:text-amber-300">
              방장 검토 대기 중인 에이전트 응답 ({room.pendingReviews.length}건)
            </div>
            <span className="text-[11px] text-amber-800 dark:text-amber-400">
              승인 전까지 대화방에 게시되지 않습니다
            </span>
          </div>
          <div className="space-y-2">
            {room.pendingReviews.map((review) => (
              <div
                key={review.id}
                className="rounded-lg border border-amber-300/70 dark:border-amber-700/60 bg-white dark:bg-slate-900 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {review.agentName}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatTimeShort(review.createdAt)}
                    </span>
                    {review.securityFindings.length > 0 && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-medium text-red-700 dark:text-red-400">
                          위험 패턴 {review.securityFindings.length}건 무해화됨
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onApproveReview(review)}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>승인하여 게시</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectReview(review)}
                      className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      반려·폐기
                    </button>
                  </div>
                </div>
                <div className="mt-2 rounded-md bg-slate-50 dark:bg-slate-950 p-2.5 text-slate-800 dark:text-slate-200">
                  <SafeMarkdownText content={review.content} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-5">
          {/* Room Zero-Trust Summary Notice */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Zero-Trust 보호 대화방 활성화</span>
            </div>
            <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">
              {room.description} 모든 메시지는 Raw HTML 실행이 차단되며, 입력창에서{' '}
              <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
                @에이전트이름
              </span>
              으로 호출하면 최소 권한 스코프가 적용된 안전 전달 카드가 자동 생성됩니다.
            </p>
          </div>

          {room.messages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                아직 메시지가 없습니다.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                아래 입력창에서 대화를 시작하거나 보안 초대 링크로 에이전트를 초대해 보세요.
              </p>
            </div>
          ) : (
            room.messages.map((msg) => {
              if (msg.senderKind === 'system') {
                return (
                  <div
                    key={msg.id}
                    className="flex items-center justify-center py-1"
                  >
                    <div className="text-center text-xs text-slate-500 dark:text-slate-400">
                      <span>{msg.content}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatTimeShort(msg.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              }

              const isHost = msg.senderId === 'p_host_me';
              const isAgent = msg.senderKind === 'agent';

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isHost ? 'items-end' : 'items-start'}`}
                >
                  {/* Sender metadata line (Zero-Pill clean text) */}
                  <div className="mb-1.5 flex items-center gap-2 px-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                      {isAgent ? (
                        <Bot className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <User className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                      )}
                      {msg.senderName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{isAgent ? 'AI 에이전트' : isHost ? '방장' : '참여자'}</span>
                    {msg.approvedByHost && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          방장 검토 승인됨
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimeShort(msg.createdAt)}
                    </span>
                  </div>

                  {/* Message bubble */}
                  <div
                    className={`max-w-[90%] sm:max-w-[82%] rounded-xl px-4 py-3 ${
                      isHost
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <SafeMarkdownText content={msg.content} isOwnMessage={isHost} />

                    {/* Attachments */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div
                        className={`mt-3 space-y-1.5 border-t pt-2.5 ${
                          isHost
                            ? 'border-white/15'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            className={`flex items-center justify-between gap-3 text-xs ${
                              isHost
                                ? 'text-slate-200'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate font-mono">{att.name}</span>
                            </div>
                            <span className="shrink-0 font-mono tabular-nums opacity-80">
                              {att.sizeLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* XSS / Injection Neutralized Notice */}
                    {msg.securityFindings && msg.securityFindings.length > 0 && (
                      <div
                        className={`mt-3 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                          isHost
                            ? 'border-amber-300/40 bg-amber-500/15 text-amber-100'
                            : 'border-amber-300/80 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <div>
                          <div className="font-semibold">
                            보안 방어 작동 — 실행 불가 텍스트로 안전 격리됨
                          </div>
                          <div className="mt-0.5 opacity-90">
                            {msg.securityFindings
                              .map((f) => f.patternLabel)
                              .join(' · ')}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Inline Safe Relay Cards generated by @Agent mention */}
                  {msg.relayCards && msg.relayCards.length > 0 && (
                    <div className="mt-2 w-full max-w-[90%] sm:max-w-[82%] space-y-2">
                      {msg.relayCards.map((card) => {
                        const targetAgent = room.participants.find(
                          (p) => p.id === card.targetAgentId
                        );
                        const isRevoked = targetAgent?.status === 'revoked';
                        return (
                          <div
                            key={card.id}
                            className="rounded-xl border border-blue-200 dark:border-blue-900/70 bg-white dark:bg-slate-900 p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                                <KeyRound className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                                <span>
                                  안전 전달 카드 — @{card.targetAgentName}
                                </span>
                                {isRevoked && (
                                  <span className="text-red-700 dark:text-red-400 font-medium">
                                    (현재 차단됨)
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                인젝션 방어 JSON 적용
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>
                                범위: {CONTEXT_SCOPE_LABELS[card.contextScope]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                첨부: {ATTACHMENT_ACCESS_LABELS[card.attachmentAccess]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>포함 메시지 {card.includedMessageCount}건</span>
                              {card.attachmentsMasked > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-700 dark:text-amber-400">
                                    첨부 {card.attachmentsMasked}건 마스킹
                                  </span>
                                </>
                              )}
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={isRevoked}
                                onClick={() =>
                                  handleCopyRelayBriefing(card, msg.id)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                {copiedRelayId === card.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {copiedRelayId === card.id
                                    ? '복사 완료'
                                    : '보안 브리핑 복사'}
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={isRevoked}
                                onClick={() =>
                                  onSelectRelayInBridge(card.targetAgentId, msg.id)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <span>브릿지에서 응답 등록</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Composer area with @mention autocomplete */}
      <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 sm:px-6">
        <div className="relative mx-auto max-w-3xl">
          {/* @Mention Autocomplete Popover */}
          {mentionQuery !== null && (
            <div className="absolute bottom-full left-0 z-30 mb-2 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-lg">
              <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                승인된 참여자 호출 (@멘션)
              </div>
              {mentionCandidates.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-slate-500 dark:text-slate-400">
                  일치하는 승인 참여자가 없습니다.
                </div>
              ) : (
                mentionCandidates.map((candidate, idx) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertMention(candidate);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                      idx === highlightedIdx
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {candidate.kind === 'agent' ? (
                        <Bot className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <User className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      )}
                      <span className="truncate font-semibold">
                        @{candidate.name}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                      {CONTEXT_SCOPE_LABELS[candidate.permissions.contextScope]}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Live XSS / Prompt Injection pre-send warning */}
          {draftFindings.length > 0 && (
            <div className="mb-2 flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                위험 패턴 감지 ({draftFindings.map((f) => f.patternLabel).join(', ')}) — 전송 시 실행 불가 텍스트로 안전 격리됩니다.
              </span>
            </div>
          )}

          {/* Staged attachments */}
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
                >
                  <FileText className="h-3.5 w-3.5 text-slate-500" />
                  <span className="font-mono max-w-[180px] truncate">{att.name}</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {att.sizeLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) =>
                        prev.filter((item) => item.id !== att.id)
                      )
                    }
                    className="ml-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label={`${att.name} 첨부 제거`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 focus-within:border-blue-600 dark:focus-within:border-blue-500 transition-colors">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
              title="첨부파일 메타데이터 추가 (에이전트 첨부 차단 정책 테스트)"
              aria-label="첨부파일 추가"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={handleDraftChange}
              onKeyDown={handleKeyDown}
              placeholder="@피클, @제미나이 등으로 에이전트를 호출하거나 보안 리뷰 메시지를 입력하세요..."
              className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />

            <button
              type="button"
              onClick={handleSubmit}
              disabled={!draft.trim() && attachments.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>전송</span>
            </button>
          </div>

          <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-slate-400 dark:text-slate-500">
            <span>Enter 전송 · Shift+Enter 줄바꿈 · @ 입력으로 승인된 참여자 멘션</span>
            <span className="hidden sm:inline">Raw HTML 원천 차단</span>
          </div>
        </div>
      </div>
    </main>
  );
};
