import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface EncryptedEnvelope {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

let cachedMasterKey: Buffer | null = null;

export function resolveMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const envKey = process.env.CREDENTIAL_ENCRYPTION_KEY?.trim();
  if (envKey && envKey !== 'REPLACE_WITH_64_HEX_CHARACTERS_MASTER_KEY') {
    if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
      cachedMasterKey = Buffer.from(envKey, 'hex');
      return cachedMasterKey;
    }
    const b64 = Buffer.from(envKey, 'base64');
    if (b64.length === 32) {
      cachedMasterKey = b64;
      return cachedMasterKey;
    }
    cachedMasterKey = crypto.createHash('sha256').update(envKey).digest();
    return cachedMasterKey;
  }

  // Persistent local master key for dev/preview when env var is not configured
  const dataDir = path.resolve(process.cwd(), '.data');
  const keyPath = path.join(dataDir, 'master.key');
  try {
    if (fs.existsSync(keyPath)) {
      const hex = fs.readFileSync(keyPath, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        cachedMasterKey = Buffer.from(hex, 'hex');
        return cachedMasterKey;
      }
    }
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(keyPath, generated.toString('hex'), { mode: 0o600 });
    cachedMasterKey = generated;
    return cachedMasterKey;
  } catch {
    cachedMasterKey = crypto.randomBytes(32);
    return cachedMasterKey;
  }
}

export function buildCredentialAad(uid: string, connectionId: string, provider: string): Buffer {
  return Buffer.from(`${uid}:${connectionId}:${provider}`, 'utf8');
}

export function encryptApiKey(
  plaintextKey: string,
  uid: string,
  connectionId: string,
  provider: string,
  keyVersion = 1
): EncryptedEnvelope {
  const key = resolveMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(buildCredentialAad(uid, connectionId, provider));

  const encrypted = Buffer.concat([cipher.update(plaintextKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion,
  };
}

export function decryptApiKey(
  envelope: EncryptedEnvelope,
  uid: string,
  connectionId: string,
  provider: string
): string {
  const key = resolveMasterKey();
  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.authTag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(buildCredentialAad(uid, connectionId, provider));
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}
