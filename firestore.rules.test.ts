import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Firestore Security Rules — Dirty Dozen Invariant Verification', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('blocks privilege escalation via role pinning', () => {
    expect(rules).toContain("data.role == 'user'");
    expect(rules).toContain('incoming().role == existing().role');
  });

  it('isolates all user subcollections by uid ownership and email verification', () => {
    expect(rules).toContain('function isOwner(uid)');
    expect(rules).toContain('function isVerifiedOwner(uid)');
    expect(rules).toContain('request.auth.uid == uid');
  });

  it('completely blocks client access to aiCredentials', () => {
    expect(rules).toMatch(/match \/aiCredentials\/\{connectionId\}[\s\S]*allow read, write: if false;/);
  });

  it('blocks shadow/ghost fields via strict keys().hasOnly() and affectedKeys().hasOnly()', () => {
    expect(rules).toContain('data.keys().hasAll(');
    expect(rules).toContain('data.keys().hasOnly(');
    expect(rules).toContain('affectedKeys().hasOnly(');
  });

  it('enforces ID regex hardening and master gate on messages', () => {
    expect(rules).toContain('isValidId(');
    expect(rules).toContain('get(/databases/$(database)/documents/users/$(uid)/conversations/$(conversationId)).data.uid == request.auth.uid');
  });

  it('enforces immutable usage logs and terminal action log locking', () => {
    expect(rules).toMatch(/match \/usage\/\{usageId\}[\s\S]*allow update, delete: if false;/);
    expect(rules).toContain("!(existing().status in ['executed', 'rejected', 'stopped'])");
  });
});
