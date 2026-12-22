import React, { useState } from 'react';
import {
  Bot,
  Check,
  Edit3,
  MessageSquare,
  Moon,
  Plus,
  Shield,
  ShieldAlert,
  ShieldBan,
  SlidersHorizontal,
  Sun,
  Trash2,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { Participant, Room, ThemeMode } from '../types/saferound';
import {
  ATTACHMENT_ACCESS_LABELS,
  CONTEXT_SCOPE_LABELS,
} from '../types/saferound';
import { formatRemainingTime } from '../utils/formatters';
import { PWAInstallButton } from './PWAControls';

interface LeftSidebarProps {
  rooms: Room[];
  activeRoom: Room;
  hostNickname: string;
  rosterCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSelectRoom: (roomId: string) => void;
  onOpenCreateRoom: () => void;
  onRequestDeleteRoom: (room: Room) => void;
  onOpenAgentRoster: () => void;
  onUpdateHostNickname: (newName: string) => void;
  onSelectParticipant: (participant: Participant) => void;
  onOpenApproveModal: (participant: Participant) => void;
  onQuickRejectPending: (participant: Participant) => void;
  onCloseMobile?: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  rooms,
  activeRoom,
  hostNickname,
  rosterCount,
  theme,
  onToggleTheme,
  onSelectRoom,
  onOpenCreateRoom,
  onRequestDeleteRoom,
  onOpenAgentRoster,
  onUpdateHostNickname,
  onSelectParticipant,
  onOpenApproveModal,
  onQuickRejectPending,
  onCloseMobile,
}) => {
  const [editingNickname, setEditingNickname] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState(hostNickname);

  const pendingParticipants = activeRoom.participants.filter(
    (p) => p.status === 'pending'
  );
  const approvedParticipants = activeRoom.participants.filter(
    (p) => p.status === 'approved'
  );
  const revokedParticipants = activeRoom.participants.filter(
    (p) => p.status === 'revoked'
  );

  const handleSaveNickname = () => {
    const trimmed = nicknameDraft.trim();
    if (trimmed.length >= 1) {
      onUpdateHostNickname(trimmed);
    } else {
      setNicknameDraft(hostNickname);
    }
    setEditingNickname(false);
  };

  return (
    <aside className="flex h-full w-full flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 dark:bg-blue-600 text-white">
            <Shield className="h-4 w-4" />
          </div>
          <span className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
            SafeRound
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
            aria-label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden cursor-pointer"
              aria-label="사이드바 닫기"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable workspace content */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Rooms list */}
        <section>
          <div className="mb-2 flex items-center justify-between px-1.5">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              내 보안 단톡방
            </h2>
            <button
              type="button"
              onClick={onOpenCreateRoom}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>새 방</span>
            </button>
          </div>

          <div className="space-y-1">
            {rooms.map((room) => {
              const isSelected = room.id === activeRoom.id;
              const pendingCount = room.participants.filter(
                (p) => p.status === 'pending'
              ).length;
              return (
                <div
                  key={room.id}
                  className={`group flex items-center gap-1 rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRoom(room.id);
                      onCloseMobile?.();
                    }}
                    className="flex-1 min-w-0 px-2.5 py-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                        <span className="truncate text-sm font-medium">
                          {room.name}
                        </span>
                      </div>
                      {pendingCount > 0 && (
                        <span
                          className="shrink-0 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400 tabular-nums"
                          title={`입장 대기 ${pendingCount}명`}
                        >
                          대기 {pendingCount}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 pl-5.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      참여 {room.participants.filter((p) => p.status === 'approved').length}명 · 보관 {room.retentionDays}일
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestDeleteRoom(room);
                    }}
                    className="mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                    title={`"${room.name}" 방 삭제`}
                    aria-label={`"${room.name}" 방 삭제`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <div className="border-t border-slate-200 dark:border-slate-800" />

        {/* Waiting Room (Human-in-the-Loop Admission Gate) */}
        <section>
          <div className="mb-2.5 flex items-center justify-between px-1.5">
            <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              입장 승인 대기실
            </h2>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                pendingParticipants.length > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {pendingParticipants.length}건 대기
            </span>
          </div>

          {pendingParticipants.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
              현재 승인 대기 중인 외부 참가자나 AI 에이전트가 없습니다.
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingParticipants.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {p.kind === 'agent' ? (
                          <Bot className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                        ) : (
                          <User className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                        )}
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {p.name}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {p.kind === 'agent' ? 'AI 에이전트' : '외부 참가자'}
                        {p.providerLabel ? ` · ${p.providerLabel}` : ''}
                      </div>
                      {p.expiresAt && (
                        <div className="mt-0.5 font-mono text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                          토큰 {formatRemainingTime(p.expiresAt)}
                        </div>
                      )}
                    </div>
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  </div>

                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenApproveModal(p)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-slate-900 dark:bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>권한 설정·승인</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickRejectPending(p)}
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      거절
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="border-t border-slate-200 dark:border-slate-800" />

        {/* Approved & Revoked Participants */}
        <section>
          <div className="mb-2 flex items-center justify-between gap-2 px-1.5">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
              참여자 ({approvedParticipants.length})
            </h2>
            <button
              type="button"
              onClick={onOpenAgentRoster}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="내 에이전트 풀 관리 및 현재 방에 일괄 불러오기"
            >
              <Users className="h-3.5 w-3.5" />
              <span>풀 불러오기 ({rosterCount})</span>
            </button>
          </div>

          <div className="space-y-1">
            {approvedParticipants.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectParticipant(p)}
                className="group w-full rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${
                        p.kind === 'agent'
                          ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {p.kind === 'agent' ? (
                        <Bot className="h-3.5 w-3.5" />
                      ) : (
                        <User className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {p.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      {p.role === 'host' ? '방장' : '승인됨'}
                    </span>
                    {p.role !== 'host' && (
                      <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400 opacity-70 group-hover:opacity-100" />
                    )}
                  </div>
                </div>

                {p.role !== 'host' && (
                  <div className="mt-1 pl-8 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {CONTEXT_SCOPE_LABELS[p.permissions.contextScope]} · 첨부{' '}
                    {ATTACHMENT_ACCESS_LABELS[p.permissions.attachmentAccess]}
                    {p.permissions.postingMode === 'review_required'
                      ? ' · 검토 게시'
                      : ''}
                  </div>
                )}
              </button>
            ))}

            {revokedParticipants.length > 0 && (
              <div className="pt-2">
                <div className="px-2 pb-1 text-[11px] font-medium text-red-700 dark:text-red-400">
                  차단 및 토큰 폐기됨 ({revokedParticipants.length})
                </div>
                {revokedParticipants.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectParticipant(p)}
                    className="w-full rounded-lg px-2.5 py-1.5 text-left opacity-70 hover:opacity-100 hover:bg-slate-100 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ShieldBan className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                        <span className="truncate text-xs line-through text-slate-600 dark:text-slate-400">
                          {p.name}
                        </span>
                      </div>
                      <span className="text-[11px] text-red-700 dark:text-red-400 shrink-0">
                        차단됨
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Host quick identity footer (no signup required) */}
      <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-3">
        {editingNickname ? (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={nicknameDraft}
              onChange={(e) => setNicknameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveNickname();
                if (e.key === 'Escape') {
                  setNicknameDraft(hostNickname);
                  setEditingNickname(false);
                }
              }}
              maxLength={24}
              autoFocus
              className="min-w-0 flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              placeholder="닉네임 입력"
            />
            <button
              type="button"
              onClick={handleSaveNickname}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-900 dark:bg-blue-600 text-white cursor-pointer"
              aria-label="닉네임 저장"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {hostNickname}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                무가입 로컬 세션 · 방장 권한
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setNicknameDraft(hostNickname);
                setEditingNickname(true);
              }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="닉네임 변경"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>변경</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
