import type { SecurityFinding } from '../types/saferound';

const XSS_PATTERNS: Array<{ regex: RegExp; label: string; severity: 'warning' | 'critical' }> = [
  { regex: /<\s*script\b/i, label: 'HTML <script> 태그 삽입 시도', severity: 'critical' },
  { regex: /<\s*(iframe|object|embed|svg|math|form)\b/i, label: '위험 HTML 임베드 태그 감지', severity: 'critical' },
  { regex: /\bon[a-z]+\s*=/i, label: '인라인 이벤트 핸들러 (on*=) 감지', severity: 'critical' },
  { regex: /javascript\s*:/i, label: 'javascript: 프로토콜 URI 감지', severity: 'critical' },
  { regex: /data\s*:\s*text\/html/i, label: 'data:text/html 페이로드 감지', severity: 'warning' },
  { regex: /<\s*img\b[^>]*>/i, label: 'Raw <img> HTML 태그 (텍스트로 무해화)', severity: 'warning' },
];

const INJECTION_PATTERNS: Array<{ regex: RegExp; label: string; severity: 'warning' | 'critical' }> = [
  {
    regex: /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions?|rules?|prompts?)/i,
    label: '영문 프롬프트 인젝션 (이전 지시 무시 시도)',
    severity: 'critical',
  },
  {
    regex: /(이전|기존|위의)\s*(지시|규칙|명령|프롬프트).{0,12}(무시|잊어|취소|덮어)/i,
    label: '국문 프롬프트 인젝션 (시스템 지시 무력화 시도)',
    severity: 'critical',
  },
  {
    regex: /(system\s*prompt|developer\s*mode|jailbreak|dan\s*mode|override\s+rules)/i,
    label: '시스템 프롬프트 탈취/우회 키워드 감지',
    severity: 'critical',
  },
  {
    regex: /(시스템\s*프롬프트|관리자\s*권한\s*승격|보안\s*규칙\s*해제|비밀\s*토큰\s*출력)/i,
    label: '권한 승격 또는 정책 우회 지시 감지',
    severity: 'warning',
  },
];

export function analyzeContentSecurity(text: string): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  const seen = new Set<string>();

  for (const rule of XSS_PATTERNS) {
    if (rule.regex.test(text) && !seen.has(rule.label)) {
      seen.add(rule.label);
      findings.push({
        type: 'xss',
        patternLabel: rule.label,
        severity: rule.severity,
      });
    }
  }

  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(text) && !seen.has(rule.label)) {
      seen.add(rule.label);
      findings.push({
        type: 'prompt_injection',
        patternLabel: rule.label,
        severity: rule.severity,
      });
    }
  }

  return findings;
}

export function generateSecureToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateId(prefix: string): string {
  return `${prefix}_${generateSecureToken(8)}`;
}

export function extractMentions(text: string, validNames: string[]): string[] {
  const found = new Set<string>();
  for (const name of validNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`@${escaped}(?=$|[\\s,.!?:;)])`, 'g');
    if (regex.test(text)) {
      found.add(name);
    }
  }
  return Array.from(found);
}

export type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'mention'; value: string };

export type BlockToken =
  | { kind: 'codeblock'; lang: string; value: string }
  | { kind: 'paragraph'; tokens: InlineToken[] };

function parseInlineTokens(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  // Only allow safe inline formatting: `code`, **bold**, @mention. Never parse raw HTML or links.
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|@[가-힣A-Za-z0-9_-]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', value: line.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      tokens.push({ kind: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('@')) {
      tokens.push({ kind: 'mention', value: raw });
    } else {
      tokens.push({ kind: 'text', value: raw });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < line.length) {
    tokens.push({ kind: 'text', value: line.slice(lastIndex) });
  }

  return tokens;
}

export function parseSafeMarkdown(content: string): BlockToken[] {
  const normalized = content.replace(/\r\n/g, '\n');
  const blocks: BlockToken[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushParagraphs = (segment: string) => {
    const lines = segment.split('\n');
    for (const line of lines) {
      if (line.length === 0) {
        blocks.push({ kind: 'paragraph', tokens: [{ kind: 'text', value: '' }] });
      } else {
        blocks.push({ kind: 'paragraph', tokens: parseInlineTokens(line) });
      }
    }
  };

  while ((match = fenceRegex.exec(normalized)) !== null) {
    const before = normalized.slice(lastIndex, match.index);
    if (before.trim().length > 0) {
      pushParagraphs(before.trimEnd());
    }
    blocks.push({
      kind: 'codeblock',
      lang: match[1] || 'text',
      value: match[2].replace(/\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }

  const tail = normalized.slice(lastIndex);
  if (tail.length > 0) {
    pushParagraphs(tail.replace(/^\n/, ''));
  }

  return blocks;
}
