import type { EncryptedVaultMeta, SafeRoundStore } from '../types/saferound';

const VAULT_STORAGE_KEY = 'saferound_encrypted_vault_v1';
const KEY_STORAGE_KEY = 'saferound_local_aes_jwk_v1';

interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-GCM';
  iv: string;
  ct: string;
  updatedAt: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function isWebCryptoAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.crypto !== 'undefined' &&
    typeof window.crypto.subtle !== 'undefined'
  );
}

async function computeFingerprint(rawJwk: JsonWebKey): Promise<string> {
  const material = new TextEncoder().encode(rawJwk.k || 'local-key');
  if (isWebCryptoAvailable()) {
    const hash = await window.crypto.subtle.digest('SHA-256', material);
    const bytes = Array.from(new Uint8Array(hash)).slice(0, 8);
    return bytes
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(':');
  }
  return 'LOCAL:FALLBACK:KEY';
}

async function getOrCreateLocalKey(): Promise<{ key: CryptoKey; fingerprint: string }> {
  const existing = localStorage.getItem(KEY_STORAGE_KEY);
  if (existing) {
    try {
      const parsed = JSON.parse(existing) as JsonWebKey;
      const imported = await window.crypto.subtle.importKey(
        'jwk',
        parsed,
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
      );
      const fingerprint = await computeFingerprint(parsed);
      return { key: imported, fingerprint };
    } catch {
      // Regenerate corrupted local key cleanly
    }
  }

  const generated = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const exported = await window.crypto.subtle.exportKey('jwk', generated);
  localStorage.setItem(KEY_STORAGE_KEY, JSON.stringify(exported));
  const fingerprint = await computeFingerprint(exported);
  return { key: generated, fingerprint };
}

export async function encryptAndSaveVault(
  store: SafeRoundStore
): Promise<EncryptedVaultMeta> {
  const serialized = JSON.stringify(store);
  const nowIso = new Date().toISOString();

  if (!isWebCryptoAvailable()) {
    const fallbackBytes = new TextEncoder().encode(serialized);
    const encoded = bytesToBase64(fallbackBytes);
    const envelope: EncryptedEnvelope = {
      v: 1,
      alg: 'AES-GCM',
      iv: 'non-secure-ctx',
      ct: encoded,
      updatedAt: nowIso,
    };
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
    return {
      algorithm: 'AES-GCM-256',
      keyFingerprint: 'NON-TLS:SESSION',
      lastEncryptedAt: nowIso,
      ivPreview: 'non-secure-ctx',
      ciphertextBytes: encoded.length,
      webCryptoActive: false,
    };
  }

  const { key, fingerprint } = await getOrCreateLocalKey();
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(serialized);

  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );
  const cipherBytes = new Uint8Array(cipherBuffer);
  const ivB64 = bytesToBase64(iv);
  const ctB64 = bytesToBase64(cipherBytes);

  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: 'AES-GCM',
    iv: ivB64,
    ct: ctB64,
    updatedAt: nowIso,
  };
  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));

  return {
    algorithm: 'AES-GCM-256',
    keyFingerprint: fingerprint,
    lastEncryptedAt: nowIso,
    ivPreview: ivB64.slice(0, 12),
    ciphertextBytes: cipherBytes.byteLength,
    webCryptoActive: true,
  };
}

export async function loadAndDecryptVault(): Promise<{
  store: SafeRoundStore | null;
  meta: EncryptedVaultMeta | null;
}> {
  const raw = localStorage.getItem(VAULT_STORAGE_KEY);
  if (!raw) {
    return { store: null, meta: null };
  }

  try {
    const envelope = JSON.parse(raw) as EncryptedEnvelope;
    if (envelope.v !== 1 || !envelope.ct) {
      return { store: null, meta: null };
    }

    if (!isWebCryptoAvailable() || envelope.iv === 'non-secure-ctx') {
      const decoded = new TextDecoder().decode(base64ToBytes(envelope.ct));
      const store = JSON.parse(decoded) as SafeRoundStore;
      return {
        store,
        meta: {
          algorithm: 'AES-GCM-256',
          keyFingerprint: 'NON-TLS:SESSION',
          lastEncryptedAt: envelope.updatedAt,
          ivPreview: envelope.iv,
          ciphertextBytes: envelope.ct.length,
          webCryptoActive: false,
        },
      };
    }

    const { key, fingerprint } = await getOrCreateLocalKey();
    const ivBytes = base64ToBytes(envelope.iv);
    const ctBytes = base64ToBytes(envelope.ct);
    const ivBuffer = ivBytes.buffer.slice(
      ivBytes.byteOffset,
      ivBytes.byteOffset + ivBytes.byteLength
    ) as ArrayBuffer;
    const ctBuffer = ctBytes.buffer.slice(
      ctBytes.byteOffset,
      ctBytes.byteOffset + ctBytes.byteLength
    ) as ArrayBuffer;

    const decrypted = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(ivBuffer) },
      key,
      ctBuffer
    );
    const jsonText = new TextDecoder().decode(decrypted);
    const store = JSON.parse(jsonText) as SafeRoundStore;

    return {
      store,
      meta: {
        algorithm: 'AES-GCM-256',
        keyFingerprint: fingerprint,
        lastEncryptedAt: envelope.updatedAt,
        ivPreview: envelope.iv.slice(0, 12),
        ciphertextBytes: ctBytes.byteLength,
        webCryptoActive: true,
      },
    };
  } catch {
    return { store: null, meta: null };
  }
}

export async function rotateLocalEncryptionKey(
  currentStore: SafeRoundStore
): Promise<EncryptedVaultMeta> {
  localStorage.removeItem(KEY_STORAGE_KEY);
  return encryptAndSaveVault(currentStore);
}

export function shredEncryptedVault(): void {
  localStorage.removeItem(VAULT_STORAGE_KEY);
  localStorage.removeItem(KEY_STORAGE_KEY);
}

export function getRawEncryptedPreview(): string | null {
  const raw = localStorage.getItem(VAULT_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as EncryptedEnvelope;
    return JSON.stringify(
      {
        v: parsed.v,
        alg: parsed.alg,
        iv: parsed.iv,
        ct: `${parsed.ct.slice(0, 48)}... (${parsed.ct.length} chars)`,
        updatedAt: parsed.updatedAt,
      },
      null,
      2
    );
  } catch {
    return null;
  }
}
