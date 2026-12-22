export type ParticipantKind = 'human' | 'agent';
export type ParticipantRole = 'host' | 'member';
export type ParticipantStatus = 'approved' | 'pending' | 'revoked';

export type ContextScope = 'all' | 'recent_5' | 'mentions_only';
export type AttachmentAccess = 'allow' | 'block';
export type PostingMode = 'direct' | 'review_required';

export interface AgentPermissions {
  contextScope: ContextScope;
  attachmentAccess: AttachmentAccess;
  postingMode: PostingMode;
}

export interface Participant {
  id: string;
  name: string;
  handle: string;
  kind: ParticipantKind;
  role: ParticipantRole;
  status: ParticipantStatus;
  providerLabel?: string;
  joinedAt: string;
  requestedAt?: string;
  expiresAt?: string;
  tokenId?: string;
  permissions: AgentPermissions;
}

export interface MessageAttachment {
  id: string;
  name: string;
  sizeLabel: string;
  mimeType: string;
}

export interface SecurityFinding {
  type: 'xss' | 'prompt_injection';
  patternLabel: string;
  severity: 'warning' | 'critical';
}

export interface SafeRelayCard {
  id: string;
  targetAgentId: string;
  targetAgentName: string;
  contextScope: ContextScope;
  attachmentAccess: AttachmentAccess;
  includedMessageCount: number;
  attachmentsMasked: number;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderKind: ParticipantKind | 'system';
  content: string;
  createdAt: string;
  mentions: string[];
  attachments?: MessageAttachment[];
  relayCards?: SafeRelayCard[];
  securityFindings?: SecurityFinding[];
  approvedByHost?: boolean;
}

export interface PendingReviewMessage {
  id: string;
  roomId: string;
  agentId: string;
  agentName: string;
  content: string;
  createdAt: string;
  securityFindings: SecurityFinding[];
}

export type TokenExpiryOption = '10m' | '1h' | 'one_time';

export interface InviteToken {
  id: string;
  roomId: string;
  token: string;
  label: string;
  expiryOption: TokenExpiryOption;
  createdAt: string;
  expiresAt: string;
  usedCount: number;
  maxUses: number | null;
  revoked: boolean;
  revokedReason?: string;
}

export type RetentionDays = 1 | 7 | 30 | 90;

export type AuditCategory = 'access' | 'permission' | 'data' | 'security';
export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditLogEntry {
  id: string;
  roomId: string;
  timestamp: string;
  category: AuditCategory;
  severity: AuditSeverity;
  action: string;
  actor: string;
  target?: string;
  detail: string;
}

export interface Room {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  retentionDays: RetentionDays;
  participants: Participant[];
  messages: ChatMessage[];
  pendingReviews: PendingReviewMessage[];
  inviteTokens: InviteToken[];
  auditLogs: AuditLogEntry[];
}

export type ThemeMode = 'light' | 'dark';

export interface EncryptedVaultMeta {
  algorithm: 'AES-GCM-256';
  keyFingerprint: string;
  lastEncryptedAt: string;
  ivPreview: string;
  ciphertextBytes: number;
  webCryptoActive: boolean;
}

export interface SavedAgentProfile {
  id: string;
  name: string;
  providerLabel: string;
  defaultPermissions: AgentPermissions;
  createdAt: string;
}

export interface SafeRoundStore {
  version: number;
  hostNickname: string;
  activeRoomId: string;
  rooms: Room[];
  agentRoster: SavedAgentProfile[];
  publicBaseUrl?: string;
}

export const DEFAULT_AGENT_PERMISSIONS: AgentPermissions = {
  contextScope: 'recent_5',
  attachmentAccess: 'block',
  postingMode: 'direct',
};

export const CONTEXT_SCOPE_LABELS: Record<ContextScope, string> = {
  all: '전체 대화',
  recent_5: '최근 5개 메시지만',
  mentions_only: '@멘션된 메시지만',
};

export const ATTACHMENT_ACCESS_LABELS: Record<AttachmentAccess, string> = {
  allow: '허용',
  block: '차단',
};

export const POSTING_MODE_LABELS: Record<PostingMode, string> = {
  direct: '직접 작성',
  review_required: '방장 검토 후 게시',
};

export const TOKEN_EXPIRY_LABELS: Record<TokenExpiryOption, string> = {
  '10m': '10분 후 만료',
  '1h': '1시간 후 만료',
  one_time: '1회용 (사용 즉시 폐기)',
};
