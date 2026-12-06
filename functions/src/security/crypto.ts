import * as crypto from 'node:crypto';
import { defineSecret } from 'firebase-functions/params';

export const ENCRYPTION_MASTER_KEY = defineSecret('ENCRYPTION_MASTER_KEY');

export interface EncryptedEnvelope {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

function deriveKey(secretValue: string): Buffer {
  const trimmed = secretValue.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const b64 = Buffer.from(trimmed, 'base64');
  if (b64.length === 32) return b64;
  return crypto.createHash('sha256').update(trimmed).digest();
}

export function encryptCredential(
  rawKey: string,
  uid: string,
  connectionId: string,
  provider: string
): EncryptedEnvelope {
  const masterKey = deriveKey(ENCRYPTION_MASTER_KEY.value());
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  cipher.setAAD(Buffer.from(`${uid}:${connectionId}:${provider}`, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(rawKey, 'utf8'), cipher.final()]);
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    keyVersion: 1,
  };
}

export function decryptCredential(
  envelope: EncryptedEnvelope,
  uid: string,
  connectionId: string,
  provider: string
): string {
  const masterKey = deriveKey(ENCRYPTION_MASTER_KEY.value());
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    masterKey,
    Buffer.from(envelope.iv, 'base64')
  );
  decipher.setAAD(Buffer.from(`${uid}:${connectionId}:${provider}`, 'utf8'));
  decipher.setAuthTag(Buffer.from(envelope.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskSecret(raw: string): string {
  const t = raw.trim();
  if (t.length <= 8) return '****';
  return `${t.slice(0, 4)}...${t.slice(-4)}`;
}
