import crypto from 'node:crypto';
import { env } from '../config/env';

// ----------------------------------------------------------------------------
// Field-level encryption (AES-256-GCM) for sensitive guest PII — ID document
// numbers, dates of birth — stored encrypted at rest in Postgres (defense in
// depth on top of disk/volume encryption). OWASP A02: Cryptographic Failures.
// ----------------------------------------------------------------------------

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // recommended for GCM
const key = Buffer.from(env.FIELD_ENCRYPTION_KEY, 'hex'); // 32 bytes

export function encryptField(plaintext: string): string {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // Store iv + authTag + ciphertext together, base64url-encoded, so it's a single opaque column value.
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptField(payload: string): string {
  const raw = Buffer.from(payload, 'base64url');
  const iv = raw.subarray(0, IV_LENGTH);
  const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + 16);
  const encrypted = raw.subarray(IV_LENGTH + 16);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

// ----------------------------------------------------------------------------
// One-way hashing for tokens we need to look up but never reveal (refresh
// tokens, QR token hashes for revocation lookups without storing raw values).
// ----------------------------------------------------------------------------

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

// Constant-time comparison to avoid timing side-channels on token checks.
export function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function randomNonce(bytes = 16): string {
  return crypto.randomBytes(bytes).toString('base64url');
}
