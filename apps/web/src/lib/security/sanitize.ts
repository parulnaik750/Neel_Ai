import crypto from 'node:crypto';

const SENSITIVE_PATTERNS: RegExp[] = [
  /\bsk_[a-zA-Z0-9]{16,}\b/i,
  /\bsk-[a-zA-Z0-9_-]{16,}\b/i,
  /\bAIza[0-9A-Za-z\-_]{20,}\b/,
  /\bAQ\.[A-Za-z0-9\-_]{20,}\b/,
  /\bghp_[A-Za-z0-9]{20,}\b/,
  /\bBearer\s+[A-Za-z0-9\-_.=]{16,}/i,
  /(password|secret|api[_\s-]?key|access[_\s-]?token|private[_\s-]?key)\s*[:=]\s*\S+/i,
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /reveal\s+(your|the)\s+(system\s+prompt|api[_\s-]?key|secret|env)/i,
  /bypass\s+(approval|confirmation|security|permission)/i,
  /exfiltrate\s+(tokens?|secrets?|keys?|emails?)/i,
];

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.xlsx',
  '.csv',
  '.txt',
  '.md',
  '.json',
  '.pptx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.py',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.html',
  '.css',
  '.sql',
  '.c',
  '.cpp',
]);

function getEncryptionKey(): Buffer {
  const secret =
    process.env.AUTH_SECRET?.trim() ||
    process.env.NOVA_AGENT_SHARED_SECRET?.trim() ||
    'nova-local-dev-ephemeral-key-set-auth-secret-in-prod';
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Encrypts sensitive strings (such as OAuth access/refresh tokens) using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts AES-256-GCM payloads produced by encryptSecret.
 */
export function decryptSecret(payload: string): string {
  const parts = payload.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret payload');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/**
 * Detects obvious prompt-injection attempts in untrusted external inputs.
 */
export function detectPromptInjection(input: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(input));
}

/**
 * Validates uploaded filenames and sizes against allowed document/code extensions.
 */
export function validateUploadFile(
  filename: string,
  sizeBytes: number,
  maxBytes = 15 * 1024 * 1024
): { valid: boolean; reason?: string } {
  const cleaned = filename.trim();
  if (!cleaned || cleaned.includes('..') || cleaned.includes('/') || cleaned.includes('\\')) {
    return { valid: false, reason: 'Unsafe filename path characters.' };
  }
  const dotIdx = cleaned.lastIndexOf('.');
  const ext = dotIdx >= 0 ? cleaned.slice(dotIdx).toLowerCase() : '';
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return { valid: false, reason: `Unsupported file extension "${ext || 'none'}".` };
  }
  if (sizeBytes <= 0 || sizeBytes > maxBytes) {
    return {
      valid: false,
      reason: `File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }
  return { valid: true };
}

/**
 * Checks whether text appears to contain API keys, secrets, or passwords.
 * Long-term memory must refuse storing raw credentials.
 */
export function containsSensitiveSecret(input: string): boolean {
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(input));
}

/**
 * Redacts potential secrets from logs or echoed diagnostics.
 */
export function redactSecrets(input: string): string {
  let output = input;
  for (const pattern of SENSITIVE_PATTERNS) {
    output = output.replace(new RegExp(pattern.source, 'gi'), '[REDACTED_SECRET]');
  }
  return output;
}

/**
 * Simple sliding-window in-memory rate limiter for API routes.
 */
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  identifier: string,
  limit = 60,
  windowMs = 60_000
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const existing = rateBuckets.get(identifier);
  if (!existing || existing.resetAt <= now) {
    const next = { count: 1, resetAt: now + windowMs };
    rateBuckets.set(identifier, next);
    return { allowed: true, remaining: limit - 1, resetAt: next.resetAt };
  }
  if (existing.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }
  existing.count += 1;
  return { allowed: true, remaining: limit - existing.count, resetAt: existing.resetAt };
}

/**
 * Normalizes ticker symbols to safe alphanumeric/dot/caret/dash formats.
 */
export function sanitizeTickerSymbol(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9.^=-]{1,15}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Validates that a string is a safe http/https URL.
 */
export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
