import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Download,
  Flame,
  KeyRound,
  Link2,
  Lock,
  RefreshCw,
  ShieldBan,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AgentPermissions,
  AttachmentAccess,
  ContextScope,
  EncryptedVaultMeta,
  InviteToken,
  Participant,
  PostingMode,
  RetentionDays,
  Room,
  SavedAgentProfile,
  TokenExpiryOption,
} from '../types/saferound';
import {
  ATTACHMENT_ACCESS_LABELS,
  CONTEXT_SCOPE_LABELS,
  DEFAULT_AGENT_PERMISSIONS,
  POSTING_MODE_LABELS,
  TOKEN_EXPIRY_LABELS,
} from '../types/saferound';
import {
  AGENT_PRESET_META,
  buildAgentInviteBundle,
  buildInviteUrl,
  normalizePublicBaseUrl,
  resolveInviteOrigin,
  type AgentInvitePreset,
} from '../security/relayBuilder';
import { getRawEncryptedPreview } from '../security/cryptoStorage';
import {
  formatBytes,
  formatRemainingTime,
  isTokenActive,
} from '../utils/formatters';

/* -------------------------------------------------------------------------- */
/* 1. Secure Invite Link Modal                                                */
/* -------------------------------------------------------------------------- */

interface InviteLinkModalProps {
  room: Room;
  publicBaseUrl?: string;
  onUpdatePublicBaseUrl: (url: string) => void;
  onClose: () => void;
  onCreateToken: (expiry: TokenExpiryOption, label: string) => InviteToken;
  onRevokeToken: (tokenId: string) => void;
  onSimulateJoinWithToken: (token: InviteToken) => void;
  onNotify: (msg: string) => void;
}

export const InviteLinkModal: React.FC<InviteLinkModalProps> = ({
  room,
  publicBaseUrl,
  onUpdatePublicBaseUrl,
  onClose,
  onCreateToken,
  onRevokeToken,
  onSimulateJoinWithToken,
  onNotify,
}) => {
  const [expiry, setExpiry] = useState<TokenExpiryOption>('10m');
  const [label, setLabel] = useState('');
  const [agentPreset, setAgentPreset] = useState<AgentInvitePreset>('gemini');
  const [urlDraft, setUrlDraft] = useState(publicBaseUrl ?? '');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(() => {
    const firstActive = room.inviteTokens.find((t) => isTokenActive(t));
    return firstActive?.id ?? null;
  });

  const resolvedOrigin = resolveInviteOrigin(publicBaseUrl);

  const activeSelectedToken =
    room.inviteTokens.find((t) => t.id === selectedTokenId && isTokenActive(t)) ??
    room.inviteTokens.find((t) => isTokenActive(t)) ??
    null;

  const handleSavePublicUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      onUpdatePublicBaseUrl('');
      setUrlDraft('');
      return;
    }
    const normalized = normalizePublicBaseUrl(trimmed);
    if (!normalized) {
      onNotify('올바른 도메인 주소를 입력해 주세요. (예: https://chat.mydomain.com)');
      return;
    }
    onUpdatePublicBaseUrl(normalized);
    setUrlDraft(normalized);
  };

  const handleGenerate = () => {
    const created = onCreateToken(
      expiry,
      label.trim() || `${AGENT_PRESET_META[agentPreset].label} 초대`
    );
    setSelectedTokenId(created.id);
    setLabel('');
  };

  const handleCopyUrl = async (tok: InviteToken) => {
    const url = buildInviteUrl(room.id, tok.token, publicBaseUrl);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(`url_${tok.id}`);
      onNotify('보안 해시(#tok) 초대 링크만 복사했습니다.');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onNotify('복사에 실패했습니다. 링크를 직접 선택해 복사해 주세요.');
    }
  };

  const handleCopyBundle = async (tok: InviteToken) => {
    const bundle = buildAgentInviteBundle(room, tok, agentPreset, {
      publicBaseUrl,
    });
    try {
      await navigator.clipboard.writeText(bundle);
      setCopiedId(`bundle_${tok.id}`);
      onNotify(
        resolvedOrigin.isLocal
          ? `${AGENT_PRESET_META[agentPreset].label}용 로컬 JSON 브리핑 전용 합류 지침을 복사했습니다.`
          : `${AGENT_PRESET_META[agentPreset].label}용 초대 링크 + 합류 지침을 함께 복사했습니다.`
      );
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onNotify('복사에 실패했습니다. 지침 박스에서 직접 복사해 주세요.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              보안 초대 링크 &amp; 에이전트 합류 지침 생성 (API 키 불필요)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-2.5">
            {resolvedOrigin.isLocal ? (
              <div className="space-y-1">
                <div className="font-semibold text-amber-800 dark:text-amber-300">
                  로컬 / Android 앱 환경 감지 (localhost) — JSON 브리핑 전용 모드 자동 적용
                </div>
                <p className="leading-relaxed">
                  현재 앱 주소가 <code className="font-mono">{resolvedOrigin.origin}</code>이므로 외부 AI(피클·제미나이 등)가 링크에 직접 접속할 수 없습니다. 아래 지침은 <strong>localhost 링크를 생략한 로컬 JSON 브리핑 전용 합류 지침</strong>으로 자동 생성됩니다. 외부 서버에 배포한 주소가 있다면 아래에 입력해 링크 주소를 바꿀 수 있습니다.
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  셋톡 방식 링크+지침 전달 · URL 해시(<code className="font-mono">#tok=</code>) 격리
                </div>
                <p className="leading-relaxed">
                  발급된 토큰은 URL 해시(<code className="font-mono">#tok=...</code>)로만 전달되어 서버 로그와 Referer에 남지 않습니다. 현재 기준 주소: <code className="font-mono">{resolvedOrigin.origin}</code>
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
              <input
                type="url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="외부 배포 주소 (선택, 예: https://saferound.mydomain.com)"
                className="flex-1 min-w-[200px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSavePublicUrl}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                주소 저장
              </button>
              {publicBaseUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setUrlDraft('');
                    onUpdatePublicBaseUrl('');
                  }}
                  className="rounded-md px-2 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap cursor-pointer"
                >
                  초기화
                </button>
              )}
            </div>
          </div>

          {/* Token generator form */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                초대 대상 프리셋 (맞춤 합류 지침 생성)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  ['gemini', 'pickle', 'muse', 'general'] as AgentInvitePreset[]
                ).map((presetKey) => (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => setAgentPreset(presetKey)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      agentPreset === presetKey
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {AGENT_PRESET_META[presetKey].label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                토큰 만료 정책
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['10m', '1h', 'one_time'] as TokenExpiryOption[]).map(
                  (opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setExpiry(opt)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        expiry === opt
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt === '10m'
                        ? '10분 만료'
                        : opt === '1h'
                          ? '1시간 만료'
                          : '1회용 토큰'}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="초대 용도 메모 (예: 제미나이 보안 아키텍처 검토용)"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleGenerate}
                className="rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                새 보안 링크 발급
              </button>
            </div>
          </div>

          {activeSelectedToken && (
            <div className="rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-blue-900 dark:text-blue-200">
                <span>
                  초대 링크 + {AGENT_PRESET_META[agentPreset].label} 합류 지침
                </span>
                <span className="font-mono tabular-nums">
                  {TOKEN_EXPIRY_LABELS[activeSelectedToken.expiryOption]} ·{' '}
                  {formatRemainingTime(activeSelectedToken.expiresAt)}
                </span>
              </div>

              <pre className="max-h-48 overflow-auto rounded-md border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap select-all">
                {buildAgentInviteBundle(room, activeSelectedToken, agentPreset, {
                  publicBaseUrl,
                })}
              </pre>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyBundle(activeSelectedToken)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  {copiedId === `bundle_${activeSelectedToken.id}` ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedId === `bundle_${activeSelectedToken.id}`
                      ? '합류 지침 복사됨'
                      : resolvedOrigin.isLocal
                        ? '로컬 JSON 합류 지침 복사'
                        : '링크 + 에이전트 지침 함께 복사'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyUrl(activeSelectedToken)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {copiedId === `url_${activeSelectedToken.id}` ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  <span>링크만 복사</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSimulateJoinWithToken(activeSelectedToken)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-blue-800 dark:text-blue-200 hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer"
                >
                  <span>이 링크로 에이전트 합류 테스트</span>
                </button>
              </div>
            </div>
          )}

          {/* Issued tokens list */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              발급된 초대 토큰 현황 ({room.inviteTokens.length})
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {room.inviteTokens.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  발급된 토큰이 없습니다.
                </div>
              ) : (
                room.inviteTokens.map((tok) => {
                  const active = isTokenActive(tok);
                  return (
                    <div
                      key={tok.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {tok.label}
                          </span>
                          <span
                            className={`font-semibold ${
                              active
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {tok.revoked
                              ? '폐기됨'
                              : !active
                                ? '만료/소진'
                                : '유효'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          /join/{room.id}#tok={tok.token.slice(0, 12)}... ·{' '}
                          {TOKEN_EXPIRY_LABELS[tok.expiryOption]} ·{' '}
                          {active
                            ? formatRemainingTime(tok.expiresAt)
                            : tok.revokedReason || '비활성'}
                        </div>
                      </div>

                      {active && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTokenId(tok.id);
                              handleCopyBundle(tok);
                            }}
                            className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {copiedId === `bundle_${tok.id}`
                              ? '복사됨'
                              : '링크+지침 복사'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSimulateJoinWithToken(tok)}
                            className="rounded-md border border-blue-300 dark:border-blue-700 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                          >
                            입장 테스트
                          </button>
                          <button
                            type="button"
                            onClick={() => onRevokeToken(tok.id)}
                            className="rounded-md border border-red-200 dark:border-red-900 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            폐기
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Participant Permission & Approval / Kill Switch Modal                   */
/* -------------------------------------------------------------------------- */

interface ParticipantModalProps {
  participant: Participant;
  onClose: () => void;
  onApprovePending: (participantId: string, perms: AgentPermissions) => void;
  onRejectPending: (participantId: string) => void;
  onUpdatePermissions: (participantId: string, perms: AgentPermissions) => void;
  onKillSwitchRevoke: (participantId: string) => void;
}

export const ParticipantModal: React.FC<ParticipantModalProps> = ({
  participant,
  onClose,
  onApprovePending,
  onRejectPending,
  onUpdatePermissions,
  onKillSwitchRevoke,
}) => {
  const [perms, setPerms] = useState<AgentPermissions>({
    ...participant.permissions,
  });

  const isHost = participant.role === 'host';
  const isPending = participant.status === 'pending';
  const isRevoked = participant.status === 'revoked';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            {participant.kind === 'agent' ? (
              <Bot className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            ) : (
              <User className="h-4 w-4 text-slate-600 dark:text-slate-300" />
            )}
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {isPending
                ? '입장 승인 대기실 — 권한 심사'
                : `${participant.name} 최소 권한 관리`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {/* Identity summary */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                {participant.name}
              </span>
              <span
                className={`font-semibold ${
                  isPending
                    ? 'text-amber-700 dark:text-amber-400'
                    : isRevoked
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {isPending ? '입장 승인 대기 중' : isRevoked ? '차단됨' : '승인됨'}
              </span>
            </div>
            <div className="text-slate-500 dark:text-slate-400 tabular-nums">
              유형: {participant.kind === 'agent' ? 'AI 에이전트' : '사람'}
              {participant.providerLabel ? ` · ${participant.providerLabel}` : ''}
              {participant.expiresAt && isPending
                ? ` · 토큰 ${formatRemainingTime(participant.expiresAt)}`
                : ''}
            </div>
          </div>

          {isHost ? (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              방장은 전체 대화 열람, 초대 링크 발급, 입장 승인, 권한 변경 및 Kill Switch 차단 권한을 보유합니다.
            </p>
          ) : (
            <div className="space-y-4">
              {/* 1. Context Scope */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  컨텍스트 열람 범위 (기본: 최근 5개 메시지만)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    ['recent_5', 'mentions_only', 'all'] as ContextScope[]
                  ).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setPerms((p) => ({ ...p, contextScope: scope }))}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        perms.contextScope === scope
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {CONTEXT_SCOPE_LABELS[scope]}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Attachment Access */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  첨부 파일 접근 권한 (기본: 차단)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['block', 'allow'] as AttachmentAccess[]).map((access) => (
                    <button
                      key={access}
                      type="button"
                      onClick={() =>
                        setPerms((p) => ({ ...p, attachmentAccess: access }))
                      }
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        perms.attachmentAccess === access
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      첨부 파일 {ATTACHMENT_ACCESS_LABELS[access]}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Posting Mode */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  메시지 작성 방식
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['direct', 'review_required'] as PostingMode[]).map(
                    (mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          setPerms((p) => ({ ...p, postingMode: mode }))
                        }
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          perms.postingMode === mode
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {POSTING_MODE_LABELS[mode]}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Action buttons */}
          {!isHost && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
              {isPending ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onApprovePending(participant.id, perms);
                      onClose();
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                  >
                    <UserCheck className="h-4 w-4" />
                    <span>이 권한으로 입장 승인</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRejectPending(participant.id);
                      onClose();
                    }}
                    className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/70 cursor-pointer"
                  >
                    거절 및 토큰 폐기
                  </button>
                </div>
              ) : isRevoked ? (
                <button
                  type="button"
                  onClick={() => {
                    onApprovePending(participant.id, DEFAULT_AGENT_PERMISSIONS);
                    onClose();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>최소 권한 기본값으로 재승인</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdatePermissions(participant.id, perms);
                      onClose();
                    }}
                    className="w-full rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                  >
                    권한 스코프 저장
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onKillSwitchRevoke(participant.id);
                      onClose();
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/70 cursor-pointer"
                  >
                    <ShieldBan className="h-4 w-4" />
                    <span>즉시 차단 및 토큰 폐기 (Kill Switch)</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Room Settings & AES-GCM Vault Inspection Modal                          */
/* -------------------------------------------------------------------------- */

interface RoomSettingsModalProps {
  room: Room;
  vaultMeta: EncryptedVaultMeta | null;
  onClose: () => void;
  onChangeRetention: (days: RetentionDays) => void;
  onPurgeExpiredNow: () => void;
  onRotateKey: () => void;
  onExportMessages: () => void;
  onRequestDeleteRoom: () => void;
}

export const RoomSettingsModal: React.FC<RoomSettingsModalProps> = ({
  room,
  vaultMeta,
  onClose,
  onChangeRetention,
  onPurgeExpiredNow,
  onRotateKey,
  onExportMessages,
  onRequestDeleteRoom,
}) => {
  const [showCipherPreview, setShowCipherPreview] = useState(false);
  const rawPreview = showCipherPreview ? getRawEncryptedPreview() : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              방 보안 정책 · 클라이언트 암호화 볼트
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Retention Policy */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                휘발성 메시지 자동 삭제 보관 기간
              </span>
              <button
                type="button"
                onClick={onPurgeExpiredNow}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                만료 메시지 지금 정리
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {([1, 7, 30, 90] as RetentionDays[]).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => onChangeRetention(days)}
                  className={`rounded-lg border py-2 text-xs font-medium transition-colors tabular-nums cursor-pointer ${
                    room.retentionDays === days
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {days === 30 ? '30일 (기본)' : `${days}일`}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800" />

          {/* Web Crypto AES-GCM Vault Info */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Web Crypto API (`AES-GCM-256`) 로컬 암호화 상태
              </span>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {vaultMeta?.webCryptoActive ? '하드웨어/브라우저 암호화 활성' : '세션 인코딩'}
              </span>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 font-mono text-xs space-y-1.5 text-slate-700 dark:text-slate-300 tabular-nums">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">알고리즘</span>
                <span>{vaultMeta?.algorithm ?? 'AES-GCM-256'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">로컬 키 지문</span>
                <span>{vaultMeta?.keyFingerprint ?? '생성 중...'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">최신 96-bit IV</span>
                <span>{vaultMeta?.ivPreview ?? '-'}...</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">암호문 크기</span>
                <span>
                  {vaultMeta ? formatBytes(vaultMeta.ciphertextBytes) : '-'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRotateKey}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>로컬 AES 키 재발급</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCipherPreview((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>
                  {showCipherPreview
                    ? '암호문 숨기기'
                    : 'localStorage 암호문 검증'}
                </span>
              </button>
            </div>

            {showCipherPreview && rawPreview && (
              <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                {rawPreview}
              </pre>
            )}
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
            <button
              type="button"
              onClick={onExportMessages}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>이 방 대화 내역 JSON 내보내기 (감사 로그 기록)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestDeleteRoom();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800/80 bg-red-50 dark:bg-red-950/40 px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/70 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>이 채팅방 영구 삭제</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. Create New Room Modal (Zero-Signup Instant Room Creation)               */
/* -------------------------------------------------------------------------- */

interface CreateRoomModalProps {
  defaultHostNickname: string;
  agentRoster: SavedAgentProfile[];
  onClose: () => void;
  onCreateRoom: (params: {
    hostNickname: string;
    name: string;
    description: string;
    retentionDays: RetentionDays;
    selectedAgentIds: string[];
    importMode: 'approved' | 'pending';
  }) => void;
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  defaultHostNickname,
  agentRoster,
  onClose,
  onCreateRoom,
}) => {
  const [hostNickname, setHostNickname] = useState(defaultHostNickname);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [retentionDays, setRetentionDays] = useState<RetentionDays>(30);
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>(() =>
    agentRoster.map((a) => a.id)
  );
  const [importMode, setImportMode] = useState<'approved' | 'pending'>(
    'approved'
  );

  const toggleAgent = (id: string) => {
    setSelectedAgentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !hostNickname.trim()) return;
    onCreateRoom({
      hostNickname: hostNickname.trim(),
      name: name.trim(),
      description:
        description.trim() ||
        '초대 링크와 최소 권한 스코프로 보호되는 SafeRound 보안 협업방입니다.',
      retentionDays,
      selectedAgentIds,
      importMode,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            무가입 새 보안 단톡방 만들기
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                내 닉네임 (회원가입 불필요)
              </label>
              <input
                type="text"
                required
                maxLength={24}
                value={hostNickname}
                onChange={(e) => setHostNickname(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                placeholder="예: 김보안 (방장)"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                채팅방 이름
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                placeholder="예: 2026 금융 API 보안 감사 TF"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              방 목적 (선택)
            </label>
            <input
              type="text"
              maxLength={120}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              placeholder="협업 범위 및 민감 데이터 주의사항"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              자동 삭제 보관 기간
            </label>
            <div className="grid grid-cols-4 gap-2">
              {([1, 7, 30, 90] as RetentionDays[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setRetentionDays(d)}
                  className={`rounded-lg border py-1.5 text-xs font-medium cursor-pointer ${
                    retentionDays === d
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {d}일
                </button>
              ))}
            </div>
          </div>

          {/* Batch Import from Global Agent Roster */}
          {agentRoster.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  내 에이전트 풀에서 자동 불러오기 ({selectedAgentIds.length}/{agentRoster.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedAgentIds(
                      selectedAgentIds.length === agentRoster.length
                        ? []
                        : agentRoster.map((a) => a.id)
                    )
                  }
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {selectedAgentIds.length === agentRoster.length
                    ? '전체 해제'
                    : '전체 선택'}
                </button>
              </div>

              <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {agentRoster.map((agent) => (
                  <label
                    key={agent.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedAgentIds.includes(agent.id)}
                        onChange={() => toggleAgent(agent.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {agent.name}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {agent.providerLabel}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                      {CONTEXT_SCOPE_LABELS[agent.defaultPermissions.contextScope]}
                    </span>
                  </label>
                ))}
              </div>

              {selectedAgentIds.length > 0 && (
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                  <span>불러온 에이전트 합류 상태:</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setImportMode('approved')}
                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                        importMode === 'approved'
                          ? 'bg-slate-900 dark:bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      즉시 승인 합류
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportMode('pending')}
                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                        importMode === 'pending'
                          ? 'bg-slate-900 dark:bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      대기실 보류
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
            >
              {selectedAgentIds.length > 0
                ? `에이전트 ${selectedAgentIds.length}명과 방 생성`
                : '암호화 방 즉시 생성'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4.5. Dedicated Single Room Delete Confirmation Modal                       */
/* -------------------------------------------------------------------------- */

interface DeleteRoomConfirmModalProps {
  room: Room;
  isLastRoom: boolean;
  onClose: () => void;
  onConfirmDelete: (roomId: string) => void;
}

export const DeleteRoomConfirmModal: React.FC<DeleteRoomConfirmModalProps> = ({
  room,
  isLastRoom,
  onClose,
  onConfirmDelete,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-red-300 dark:border-red-900 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
            <Trash2 className="h-4 w-4" />
            <h2 className="text-base font-semibold">채팅방 영구 삭제</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            &ldquo;{room.name}&rdquo; 방을 삭제하시겠습니까?
          </p>
          <div className="rounded-lg border border-red-200 dark:border-red-900/80 bg-red-50 dark:bg-red-950/40 p-3 text-red-900 dark:text-red-200 leading-relaxed">
            이 방의 메시지 <strong>{room.messages.length}건</strong>, 발급된 초대 토큰{' '}
            <strong>{room.inviteTokens.length}개</strong>, 감사 로그가 암호화 볼트에서 즉시 영구 삭제됩니다.
            {isLastRoom && (
              <span>
                {' '}마지막 남은 방이므로 삭제 후 새 빈 보안 방이 자동 생성됩니다(내 에이전트 풀은 유지됩니다).
              </span>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirmDelete(room.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>영구 삭제</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. Room Destruction / Full Session Shred Confirmation Modal                */
/* -------------------------------------------------------------------------- */

interface DestructModalProps {
  roomName: string;
  canDeleteSingleRoom: boolean;
  onClose: () => void;
  onDestroyCurrentRoom: () => void;
  onShredAllSessions: (resetToSample: boolean) => void;
}

export const DestructModal: React.FC<DestructModalProps> = ({
  roomName,
  canDeleteSingleRoom,
  onClose,
  onDestroyCurrentRoom,
  onShredAllSessions,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-red-300 dark:border-red-900 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
            <Flame className="h-4 w-4" />
            <h2 className="text-base font-semibold">방 폭파 및 세션 폐기</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/80 bg-red-50 dark:bg-red-950/40 p-3 text-red-900 dark:text-red-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-relaxed">
              파기된 대화 내역, 발급 토큰, 로컬 AES-256-GCM 암호화 키는 복구할 수 없습니다. 긴급 유출 대응이나 회의 종료 시 사용하세요.
            </p>
          </div>

          <div className="space-y-2">
            {canDeleteSingleRoom && (
              <button
                type="button"
                onClick={() => {
                  onDestroyCurrentRoom();
                  onClose();
                }}
                className="w-full flex items-center justify-between rounded-lg border border-red-300 dark:border-red-800 px-4 py-3 text-left hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-red-700 dark:text-red-400">
                    현재 방만 영구 폭파 ({roomName})
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    이 방의 메시지와 모든 초대 토큰을 즉시 삭제합니다.
                  </div>
                </div>
                <Trash2 className="h-4 w-4 shrink-0 text-red-600" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onShredAllSessions(false);
                onClose();
              }}
              className="w-full flex items-center justify-between rounded-lg bg-red-700 px-4 py-3 text-left text-white hover:bg-red-800 transition-colors cursor-pointer"
            >
              <div>
                <div className="font-semibold">
                  세션 전체 폐기 & AES 암호화 키 완전 소거
                </div>
                <div className="mt-0.5 text-[11px] text-red-100">
                  localStorage 볼트와 로컬 암호화 키를 즉시 삭제하고 빈 보안 방으로 초기화합니다.
                </div>
              </div>
              <Flame className="h-4 w-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                onShredAllSessions(true);
                onClose();
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-center font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              로컬 데이터 초기화 후 초기 샘플 방 복원
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
