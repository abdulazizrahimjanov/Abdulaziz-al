import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveMasterKey } from './crypto';

export interface OwnerAuthRecord {
  uid: string;
  username: string;
  displayName: string;
  salt: string;
  passwordHash: string;
  tokenVersion: number;
  updatedAt: string;
}

export interface OwnerSessionPayload {
  uid: string;
  username: string;
  tokenVersion: number;
  iat: number;
  exp: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const AUTH_PATH = path.join(DATA_DIR, 'owner-auth.json');

const DEFAULT_UID = 'owner_abdulaziz';
const DEFAULT_USERNAME = 'abdulaziz';
const DEFAULT_PASSWORD = process.env.DEFAULT_OWNER_PASSWORD?.trim() || '123321';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function writeOwnerRecord(record: OwnerAuthRecord): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(AUTH_PATH, JSON.stringify(record, null, 2), { mode: 0o600 });
}

export function getOrInitOwnerRecord(authPath = AUTH_PATH): OwnerAuthRecord {
  try {
    if (fs.existsSync(authPath)) {
      const parsed = JSON.parse(fs.readFileSync(authPath, 'utf8')) as OwnerAuthRecord;
      if (parsed.uid && parsed.username && parsed.salt && parsed.passwordHash) {
        return parsed;
      }
    }
  } catch {
    // Re-create default record if file is corrupted
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const initial: OwnerAuthRecord = {
    uid: DEFAULT_UID,
    username: DEFAULT_USERNAME,
    displayName: 'Abdulaziz',
    salt,
    passwordHash: hashPassword(DEFAULT_PASSWORD, salt),
    tokenVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  if (authPath === AUTH_PATH) {
    writeOwnerRecord(initial);
  } else {
    fs.mkdirSync(path.dirname(authPath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(authPath, JSON.stringify(initial, null, 2), { mode: 0o600 });
  }
  return initial;
}

export function signOwnerSessionToken(record: OwnerAuthRecord): string {
  const now = Date.now();
  const payload: OwnerSessionPayload = {
    uid: record.uid,
    username: record.username,
    tokenVersion: record.tokenVersion,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const hmac = crypto
    .createHmac('sha256', resolveMasterKey())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${hmac}`;
}

export function verifyOwnerSessionToken(
  token: string,
  authPath = AUTH_PATH
): OwnerSessionPayload | null {
  try {
    const parts = token.trim().split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, signature] = parts;
    if (!encodedPayload || !signature) return null;

    const expectedSig = crypto
      .createHmac('sha256', resolveMasterKey())
      .update(encodedPayload)
      .digest('base64url');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as OwnerSessionPayload;

    if (!payload.uid || !payload.username || !payload.exp || Date.now() > payload.exp) {
      return null;
    }

    const record = getOrInitOwnerRecord(authPath);
    if (payload.uid !== record.uid || payload.tokenVersion !== record.tokenVersion) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export function verifyOwnerLogin(
  username: string,
  password: string,
  authPath = AUTH_PATH
): { ok: true; token: string; owner: { uid: string; username: string; displayName: string } } | { ok: false; error: string } {
  const record = getOrInitOwnerRecord(authPath);
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser || cleanUser !== record.username.toLowerCase()) {
    return { ok: false, error: "Login yoki parol noto'g'ri." };
  }

  const candidateHash = hashPassword(password, record.salt);
  if (!timingSafeHexEqual(candidateHash, record.passwordHash)) {
    return { ok: false, error: "Login yoki parol noto'g'ri." };
  }

  return {
    ok: true,
    token: signOwnerSessionToken(record),
    owner: {
      uid: record.uid,
      username: record.username,
      displayName: record.displayName,
    },
  };
}

export function changeOwnerCredentials(
  params: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  },
  authPath = AUTH_PATH
): { ok: true; token: string; owner: { uid: string; username: string; displayName: string } } | { ok: false; error: string } {
  const record = getOrInitOwnerRecord(authPath);
  const currentHash = hashPassword(params.currentPassword, record.salt);
  if (!timingSafeHexEqual(currentHash, record.passwordHash)) {
    return { ok: false, error: "Joriy parol noto'g'ri." };
  }

  let nextUsername = record.username;
  if (params.newUsername !== undefined && params.newUsername.trim() !== '') {
    const clean = params.newUsername.trim();
    if (!/^[a-zA-Z0-9._-]{2,50}$/.test(clean)) {
      return {
        ok: false,
        error: "Login 2–50 ta harf, raqam yoki . _ - belgilaridan iborat bo'lishi kerak.",
      };
    }
    nextUsername = clean;
  }

  let nextSalt = record.salt;
  let nextPasswordHash = record.passwordHash;
  if (params.newPassword !== undefined && params.newPassword !== '') {
    if (params.newPassword.length < 4 || params.newPassword.length > 128) {
      return {
        ok: false,
        error: "Yangi parol kamida 4 ta belgidan iborat bo'lishi kerak.",
      };
    }
    nextSalt = crypto.randomBytes(16).toString('hex');
    nextPasswordHash = hashPassword(params.newPassword, nextSalt);
  }

  const updated: OwnerAuthRecord = {
    ...record,
    username: nextUsername,
    salt: nextSalt,
    passwordHash: nextPasswordHash,
    tokenVersion: record.tokenVersion + 1,
    updatedAt: new Date().toISOString(),
  };

  if (authPath === AUTH_PATH) {
    writeOwnerRecord(updated);
  } else {
    fs.mkdirSync(path.dirname(authPath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(authPath, JSON.stringify(updated, null, 2), { mode: 0o600 });
  }

  return {
    ok: true,
    token: signOwnerSessionToken(updated),
    owner: {
      uid: updated.uid,
      username: updated.username,
      displayName: updated.displayName,
    },
  };
}
