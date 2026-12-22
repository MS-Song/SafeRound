import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Lock,
  Shield,
  User,
  X,
} from 'lucide-react';
import type { InviteToken, ParticipantKind, Room } from '../types/saferound';
import { formatRemainingTime, isTokenActive } from '../utils/formatters';

interface JoinHandshakeViewProps {
  room: Room | undefined;
  roomIdFromUrl: string;
  tokenString: string;
  matchedToken: InviteToken | undefined;
  onSubmitJoinRequest: (params: {
    roomId: string;
    tokenId: string;
    name: string;
    kind: ParticipantKind;
    providerLabel: string;
  }) => void;
  onCancel: () => void;
}

export const JoinHandshakeView: React.FC<JoinHandshakeViewProps> = ({
  room,
  roomIdFromUrl,
  tokenString,
  matchedToken,
  onSubmitJoinRequest,
  onCancel,
}) => {
  const [name, setName] = useState('클로드');
  const [kind, setKind] = useState<ParticipantKind>('agent');
  const [providerLabel, setProviderLabel] = useState('Claude Security Reviewer');
  const [submitted, setSubmitted] = useState(false);

  const tokenValid = Boolean(room && matchedToken && isTokenActive(matchedToken));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || !matchedToken || !tokenValid || !name.trim()) return;
    onSubmitJoinRequest({
      roomId: room.id,
      tokenId: matchedToken.id,
      name: name.trim(),
      kind,
      providerLabel:
        providerLabel.trim() ||
        (kind === 'agent' ? 'External AI Agent' : '외부 협업 참가자'),
    });
    setSubmitted(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              SafeRound 링크 참여 핸드셰이크
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {/* Hash token transport verification */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-[11px] space-y-1 text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-1.5 font-sans text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>URL 해시(#tok) 검증 결과</span>
            </div>
            <div>대상 방 ID: {roomIdFromUrl}</div>
            <div>토큰 조각: #{tokenString.slice(0, 14)}... (HTTP Referer 비노출)</div>
            {matchedToken && (
              <div>
                유효 상태:{' '}
                {tokenValid
                  ? `유효 (${formatRemainingTime(matchedToken.expiresAt)})`
                  : matchedToken.revoked
                    ? '방장에 의해 폐기됨'
                    : '만료 또는 1회 사용 완료'}
              </div>
            )}
          </div>

          {!tokenValid ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-900 dark:text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">유효하지 않거나 폐기된 초대 토큰</div>
                  <p className="mt-1 leading-relaxed">
                    Zero-Trust 정책에 따라 만료·폐기·미일치 토큰으로는 입장 대기실에 등록할 수 없습니다. 방장에게 새 보안 초대 링크를 요청하세요.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="w-full rounded-lg bg-slate-900 dark:bg-slate-100 py-2.5 text-xs font-semibold text-white dark:text-slate-900 cursor-pointer"
              >
                워크스페이스로 돌아가기
              </button>
            </div>
          ) : submitted ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="font-semibold">
                    입장 승인 대기실 등록 완료 ({name})
                  </div>
                  <p className="mt-1 leading-relaxed">
                    방장이 좌측 사이드바의 <strong>입장 승인 대기실</strong>에서 권한 스코프를 확인하고 승인할 때까지 기존 대화 내용은 일절 공개되지 않습니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="w-full rounded-lg bg-slate-900 dark:bg-blue-600 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                방장 화면에서 승인 진행하기
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                대상 방: <strong className="text-slate-900 dark:text-white">{room?.name}</strong>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  참가자 유형
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setKind('agent')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium cursor-pointer ${
                      kind === 'agent'
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Bot className="h-3.5 w-3.5" />
                    <span>AI 에이전트</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setKind('human')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium cursor-pointer ${
                      kind === 'human'
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <User className="h-3.5 w-3.5" />
                    <span>외부 사람 참가자</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  표시 이름 (멘션에 사용됨)
                </label>
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  placeholder="예: 클로드, GPT-보안팀, 김개발"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  소속 또는 모델 설명
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={providerLabel}
                  onChange={(e) => setProviderLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  placeholder="예: Claude Agent / 외부 보안감사자"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 dark:bg-blue-600 py-2.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
              >
                입장 승인 대기실에 합류 요청 보내기
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
