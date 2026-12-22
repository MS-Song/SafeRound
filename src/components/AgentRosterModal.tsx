import React, { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AgentPermissions,
  AttachmentAccess,
  ContextScope,
  InviteToken,
  PostingMode,
  Room,
  SavedAgentProfile,
} from '../types/saferound';
import {
  ATTACHMENT_ACCESS_LABELS,
  CONTEXT_SCOPE_LABELS,
  DEFAULT_AGENT_PERMISSIONS,
  POSTING_MODE_LABELS,
} from '../types/saferound';
import { buildBatchAgentInviteBundle } from '../security/relayBuilder';
import { isTokenActive } from '../utils/formatters';

const QUICK_AGENT_PRESETS: Array<{
  name: string;
  providerLabel: string;
  defaultPermissions: AgentPermissions;
}> = [
  {
    name: '클로드',
    providerLabel: 'Claude Security Reviewer',
    defaultPermissions: {
      contextScope: 'recent_5',
      attachmentAccess: 'block',
      postingMode: 'review_required',
    },
  },
  {
    name: '챗GPT',
    providerLabel: 'ChatGPT Assistant',
    defaultPermissions: {
      contextScope: 'recent_5',
      attachmentAccess: 'block',
      postingMode: 'direct',
    },
  },
  {
    name: '퍼플렉시티',
    providerLabel: 'Perplexity Research AI',
    defaultPermissions: {
      contextScope: 'mentions_only',
      attachmentAccess: 'block',
      postingMode: 'review_required',
    },
  },
  {
    name: '코파일럿',
    providerLabel: 'GitHub Copilot Agent',
    defaultPermissions: {
      contextScope: 'recent_5',
      attachmentAccess: 'block',
      postingMode: 'direct',
    },
  },
];

interface AgentRosterModalProps {
  activeRoom: Room;
  roster: SavedAgentProfile[];
  publicBaseUrl?: string;
  onClose: () => void;
  onAddRosterAgent: (profile: {
    name: string;
    providerLabel: string;
    defaultPermissions: AgentPermissions;
  }) => void;
  onRemoveRosterAgent: (profileId: string) => void;
  onBatchImportToRoom: (
    profileIds: string[],
    mode: 'approved' | 'pending'
  ) => void;
  onEnsureActiveToken: () => InviteToken;
  onNotify: (msg: string) => void;
}

export const AgentRosterModal: React.FC<AgentRosterModalProps> = ({
  activeRoom,
  roster,
  publicBaseUrl,
  onClose,
  onAddRosterAgent,
  onRemoveRosterAgent,
  onBatchImportToRoom,
  onEnsureActiveToken,
  onNotify,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const existingNames = new Set(
      activeRoom.participants
        .filter((p) => p.status !== 'revoked')
        .map((p) => p.name)
    );
    return roster.filter((a) => !existingNames.has(a.name)).map((a) => a.id);
  });
  const [importMode, setImportMode] = useState<'approved' | 'pending'>(
    'approved'
  );
  const [copiedBatch, setCopiedBatch] = useState(false);

  // New agent creation form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newProvider, setNewProvider] = useState('');
  const [newPerms, setNewPerms] = useState<AgentPermissions>({
    ...DEFAULT_AGENT_PERMISSIONS,
  });

  const existingActiveNames = useMemo(
    () =>
      new Set(
        activeRoom.participants
          .filter((p) => p.status !== 'revoked')
          .map((p) => p.name)
      ),
    [activeRoom.participants]
  );

  const importableAgents = useMemo(
    () => roster.filter((a) => !existingActiveNames.has(a.name)),
    [roster, existingActiveNames]
  );

  const validSelectedIds = useMemo(
    () => selectedIds.filter((id) => importableAgents.some((a) => a.id === id)),
    [selectedIds, importableAgents]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllImportable = () => {
    if (validSelectedIds.length === importableAgents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(importableAgents.map((a) => a.id));
    }
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (roster.some((a) => a.name === trimmed)) {
      onNotify(`"${trimmed}" 에이전트는 이미 풀에 등록되어 있습니다.`);
      return;
    }
    onAddRosterAgent({
      name: trimmed,
      providerLabel: newProvider.trim() || 'Custom AI Agent',
      defaultPermissions: { ...newPerms },
    });
    setNewName('');
    setNewProvider('');
    setNewPerms({ ...DEFAULT_AGENT_PERMISSIONS });
    setShowAddForm(false);
  };

  const handleCopyBatchBundle = async () => {
    const targets =
      validSelectedIds.length > 0
        ? roster.filter((a) => validSelectedIds.includes(a.id))
        : roster;
    if (targets.length === 0) {
      onNotify('먼저 에이전트 풀에 에이전트를 1명 이상 등록해 주세요.');
      return;
    }
    const existingActive = activeRoom.inviteTokens.find((t) => isTokenActive(t));
    const token = existingActive ?? onEnsureActiveToken();
    const text = buildBatchAgentInviteBundle(activeRoom, token, targets, {
      publicBaseUrl,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBatch(true);
      onNotify(
        `에이전트 ${targets.length}명용 일괄 보안 초대 링크+지침을 복사했습니다.`
      );
      setTimeout(() => setCopiedBatch(false), 2000);
    } catch {
      onNotify('클립보드 복사에 실패했습니다.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              내 에이전트 풀 · 일괄 초대 및 불러오기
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
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            자주 쓰는 AI 에이전트(피클·제미나이·뮤즈·클로드 등)를 <strong>내 에이전트 풀</strong>에 한 번만 등록해 두면, 새 방을 만들거나 기존 방에서 체크만으로 <strong>일괄 불러오기</strong> 및 <strong>통합 초대 지침 복사</strong>가 가능합니다.
          </div>

          {/* Quick Add Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                빠른 프리셋 풀 추가
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showAddForm ? '직접 입력 닫기' : '직접 에이전트 등록'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {QUICK_AGENT_PRESETS.map((preset) => {
                const exists = roster.some((a) => a.name === preset.name);
                return (
                  <button
                    key={preset.name}
                    type="button"
                    disabled={exists}
                    onClick={() => onAddRosterAgent(preset)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{preset.name}</span>
                    {exists && <span className="text-[11px]">(등록됨)</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Agent Add Form */}
          {showAddForm && (
            <form
              onSubmit={handleAddCustom}
              className="rounded-lg border border-blue-200 dark:border-blue-900/70 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                새 AI 에이전트 풀 등록 (기본 최소 권한 지정)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="에이전트 이름 (예: 보안봇)"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={newProvider}
                  onChange={(e) => setNewProvider(e.target.value)}
                  placeholder="모델/설명 (예: Local Ollama Llama)"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <select
                  value={newPerms.contextScope}
                  onChange={(e) =>
                    setNewPerms((p) => ({
                      ...p,
                      contextScope: e.target.value as ContextScope,
                    }))
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
                >
                  <option value="recent_5">범위: 최근 5개 (기본)</option>
                  <option value="mentions_only">범위: @멘션만</option>
                  <option value="all">범위: 전체 대화</option>
                </select>
                <select
                  value={newPerms.attachmentAccess}
                  onChange={(e) =>
                    setNewPerms((p) => ({
                      ...p,
                      attachmentAccess: e.target.value as AttachmentAccess,
                    }))
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
                >
                  <option value="block">첨부: 차단 (기본)</option>
                  <option value="allow">첨부: 허용</option>
                </select>
                <select
                  value={newPerms.postingMode}
                  onChange={(e) =>
                    setNewPerms((p) => ({
                      ...p,
                      postingMode: e.target.value as PostingMode,
                    }))
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
                >
                  <option value="direct">작성: 직접 작성</option>
                  <option value="review_required">작성: 방장 검토 후 게시</option>
                </select>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  풀에 저장
                </button>
              </div>
            </form>
          )}

          {/* Roster List with Batch Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                등록된 에이전트 풀 ({roster.length}명) — 현재 방: {activeRoom.name}
              </span>
              {importableAgents.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllImportable}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {validSelectedIds.length === importableAgents.length
                    ? '선택 해제'
                    : `미참여 ${importableAgents.length}명 전체 선택`}
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {roster.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">
                  등록된 에이전트가 없습니다. 위 프리셋이나 직접 등록으로 추가하세요.
                </div>
              ) : (
                roster.map((agent) => {
                  const alreadyInRoom = existingActiveNames.has(agent.name);
                  const isChecked = validSelectedIds.includes(agent.id);
                  return (
                    <div
                      key={agent.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <label
                        className={`flex flex-1 items-center gap-3 min-w-0 ${
                          alreadyInRoom ? 'opacity-65' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={alreadyInRoom}
                          checked={alreadyInRoom || isChecked}
                          onChange={() => toggleSelect(agent.id)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Bot className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {agent.name}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-500 dark:text-slate-400 truncate">
                              {agent.providerLabel}
                            </span>
                            {alreadyInRoom && (
                              <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
                                이미 방에 있음
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            기본 권한: {CONTEXT_SCOPE_LABELS[agent.defaultPermissions.contextScope]} · 첨부{' '}
                            {ATTACHMENT_ACCESS_LABELS[agent.defaultPermissions.attachmentAccess]} ·{' '}
                            {POSTING_MODE_LABELS[agent.defaultPermissions.postingMode]}
                          </div>
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={() => onRemoveRosterAgent(agent.id)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors shrink-0 cursor-pointer"
                        title={`${agent.name} 풀에서 제거`}
                        aria-label={`${agent.name} 풀에서 제거`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Import mode choice */}
          {importableAgents.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                현재 방 불러오기 방식
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setImportMode('approved')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    importMode === 'approved'
                      ? 'bg-slate-900 dark:bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  즉시 승인 합류
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('pending')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    importMode === 'pending'
                      ? 'bg-slate-900 dark:bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  승인 대기실로 보내기
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={handleCopyBatchBundle}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {copiedBatch ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>
              {copiedBatch
                ? '일괄 초대 지침 복사됨'
                : '일괄 초대 링크+지침 복사'}
            </span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={validSelectedIds.length === 0}
              onClick={() => {
                onBatchImportToRoom(validSelectedIds, importMode);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>
                선택한 {validSelectedIds.length}명 현재 방에 불러오기
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
