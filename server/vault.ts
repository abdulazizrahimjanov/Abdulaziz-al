import fs from 'node:fs';
import path from 'node:path';
import type { AIProviderId } from '../src/types/domain';
import { decryptApiKey, encryptApiKey, type EncryptedEnvelope } from './crypto';

interface VaultEntry {
  uid: string;
  connectionId: string;
  provider: AIProviderId;
  envelope: EncryptedEnvelope;
  updatedAt: string;
}

type VaultFile = Record<string, VaultEntry>;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const VAULT_PATH = path.join(DATA_DIR, 'vault.enc.json');

function keyFor(uid: string, connectionId: string): string {
  return `${uid}::${connectionId}`;
}

function readVault(): VaultFile {
  try {
    if (!fs.existsSync(VAULT_PATH)) return {};
    const raw = fs.readFileSync(VAULT_PATH, 'utf8');
    return JSON.parse(raw) as VaultFile;
  } catch {
    return {};
  }
}

function writeVault(vault: VaultFile): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(VAULT_PATH, JSON.stringify(vault, null, 2), { mode: 0o600 });
}

export function saveEncryptedCredential(params: {
  uid: string;
  connectionId: string;
  provider: AIProviderId;
  rawApiKey: string;
}): void {
  const vault = readVault();
  const envelope = encryptApiKey(
    params.rawApiKey.trim(),
    params.uid,
    params.connectionId,
    params.provider
  );
  vault[keyFor(params.uid, params.connectionId)] = {
    uid: params.uid,
    connectionId: params.connectionId,
    provider: params.provider,
    envelope,
    updatedAt: new Date().toISOString(),
  };
  writeVault(vault);
}

export function getDecryptedCredential(params: {
  uid: string;
  connectionId: string;
  provider: AIProviderId;
}): string | null {
  const vault = readVault();
  const entry = vault[keyFor(params.uid, params.connectionId)];
  if (!entry || entry.uid !== params.uid || entry.provider !== params.provider) {
    return null;
  }
  return decryptApiKey(entry.envelope, params.uid, params.connectionId, params.provider);
}

export function hasStoredCredential(uid: string, connectionId: string): boolean {
  const vault = readVault();
  return Boolean(vault[keyFor(uid, connectionId)]);
}

export function deleteEncryptedCredential(uid: string, connectionId: string): boolean {
  const vault = readVault();
  const k = keyFor(uid, connectionId);
  if (!vault[k]) return false;
  delete vault[k];
  writeVault(vault);
  return true;
}

export function findUserConnectionByProvider(
  uid: string,
  provider: AIProviderId
): { connectionId: string; apiKey: string } | null {
  const vault = readVault();
  for (const entry of Object.values(vault)) {
    if (entry.uid === uid && entry.provider === provider) {
      const apiKey = decryptApiKey(entry.envelope, uid, entry.connectionId, provider);
      return { connectionId: entry.connectionId, apiKey };
    }
  }
  return null;
}
