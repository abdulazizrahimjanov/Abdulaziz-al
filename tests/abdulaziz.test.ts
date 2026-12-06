import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_PROVIDERS, findModelSpec } from '../src/ai/catalog';
import { evaluateSafeArithmetic } from '../src/capabilities/tools';
import { containsSensitiveSecret } from '../src/memory/memoryEngine';
import { classifyRequestCategory, selectAIRoute } from '../src/router/autoRouter';
import type { AIConnectionMetadata } from '../src/types/domain';
import { validateUploadFile } from '../src/utils/fileParser';
import os from 'node:os';
import { decryptApiKey, encryptApiKey, maskApiKey } from '../server/crypto';
import {
  changeOwnerCredentials,
  verifyOwnerLogin,
  verifyOwnerSessionToken,
} from '../server/ownerAuth';
import { SlidingWindowRateLimiter } from '../server/rateLimiter';
import {
  addMessageAndTouchConversationStore,
  createConversationStore,
  listConversationsStore,
  listMessagesStore,
} from '../server/store';

const mockGeminiConn: AIConnectionMetadata = {
  id: 'conn_gemini_1',
  uid: 'user_abc',
  provider: 'gemini',
  label: 'Google Gemini',
  enabled: true,
  status: 'connected',
  defaultModel: 'gemini-4-hydrogen',
  selectedModels: ['gemini-4-hydrogen', 'gemini-4-neon'],
  maskedKeyHint: 'AIza...9999',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const mockDeepSeekConn: AIConnectionMetadata = {
  id: 'conn_ds_1',
  uid: 'user_abc',
  provider: 'deepseek',
  label: 'DeepSeek',
  enabled: true,
  status: 'connected',
  defaultModel: 'deepseek-reasoner',
  selectedModels: ['deepseek-chat', 'deepseek-reasoner'],
  maskedKeyHint: 'sk-d...1234',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('ABDULAZIZ AI — Core Security, Routing & Platform Tests', () => {
  it('encrypts and decrypts API credentials with AES-256-GCM unique nonces and AAD binding', () => {
    const raw = 'sk-test-super-secret-token-123456';
    const e1 = encryptApiKey(raw, 'user_1', 'conn_1', 'openai');
    const e2 = encryptApiKey(raw, 'user_1', 'conn_1', 'openai');

    expect(e1.iv).not.toBe(e2.iv);
    expect(e1.ciphertext).not.toBe(raw);
    expect(decryptApiKey(e1, 'user_1', 'conn_1', 'openai')).toBe(raw);

    // Cross-user AAD tampering must fail decryption
    expect(() => decryptApiKey(e1, 'attacker_uid', 'conn_1', 'openai')).toThrow();
    expect(maskApiKey(raw)).toBe('sk-t...3456');
  });

  it('routes AUTO mode requests by category and builds fallback chains', () => {
    expect(classifyRequestCategory({ prompt: 'TypeScript bug fix', hasImage: false, hasDocument: false })).toBe('coding');
    expect(classifyRequestCategory({ prompt: 'Analyze image', hasImage: true, hasDocument: false })).toBe('image_analysis');

    const route = selectAIRoute({
      prompt: 'Please write a TypeScript function to parse JSON safely',
      mode: 'AUTO',
      hasImage: false,
      hasDocument: false,
      connections: [mockGeminiConn, mockDeepSeekConn],
    });

    expect(route.ok).toBe(true);
    expect(route.primary).toBeDefined();
    expect(route.fallbacks.length).toBeGreaterThan(0);
  });

  it('blocks image requests from selecting text-only models and rejects empty connections', () => {
    const imageRoute = selectAIRoute({
      prompt: 'Describe this screenshot',
      mode: 'AUTO',
      hasImage: true,
      hasDocument: false,
      connections: [mockDeepSeekConn],
    });
    expect(imageRoute.ok).toBe(false);
    expect(imageRoute.errorUz).toContain('vision');

    const noProviderRoute = selectAIRoute({
      prompt: 'Salom',
      mode: 'AUTO',
      hasImage: false,
      hasDocument: false,
      connections: [],
    });
    expect(noProviderRoute.ok).toBe(false);
    expect(noProviderRoute.errorUz).toContain('AI ulash');
  });

  it('supports manual model selection and fallback model discovery', () => {
    const manual = selectAIRoute({
      prompt: 'Salom',
      mode: 'MANUAL',
      manualProvider: 'gemini',
      manualModelId: 'gemini-4-neon',
      hasImage: false,
      hasDocument: false,
      connections: [mockGeminiConn, mockDeepSeekConn],
    });
    expect(manual.ok).toBe(true);
    expect(manual.primary?.model.id).toBe('gemini-4-neon');
    expect(manual.fallbacks.length).toBeGreaterThan(0);

    const spec = findModelSpec('openrouter', 'custom/my-model');
    expect(spec.id).toBe('custom/my-model');
    expect(Object.keys(AI_PROVIDERS)).toHaveLength(6);
  });

  it('prevents storing sensitive API keys or passwords in personal memory', () => {
    expect(containsSensitiveSecret('Mening kalitim sk-1234567890abcdef')).toBe(true);
    expect(containsSensitiveSecret('AIzaSyDummyKey12345678901234567890')).toBe(true);
    expect(containsSensitiveSecret("Men TypeScript va Python dasturlashni yaxshi ko'raman")).toBe(false);
  });

  it('validates uploaded file size and MIME/extension allowlist', () => {
    const okFile = new File(['hello world'], 'notes.txt', { type: 'text/plain' });
    expect(validateUploadFile(okFile).ok).toBe(true);

    const exeFile = new File(['MZ...'], 'payload.exe', { type: 'application/x-msdownload' });
    expect(validateUploadFile(exeFile).ok).toBe(false);
  });

  it('enforces API rate limiting per user bucket', () => {
    const limiter = new SlidingWindowRateLimiter();
    expect(limiter.check('u1', 2, 60_000).allowed).toBe(true);
    expect(limiter.check('u1', 2, 60_000).allowed).toBe(true);
    const third = limiter.check('u1', 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it('evaluates safe arithmetic without eval', () => {
    expect(evaluateSafeArithmetic('(12 + 8) * 3 / 2')).toBe(30);
    expect(evaluateSafeArithmetic('process.exit(1)')).toBeNull();
  });

  it('enforces hardened Firestore & Storage rules invariants', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const storageRulesPath = path.resolve(process.cwd(), 'firebase/storage.rules');
    const rules = fs.readFileSync(rulesPath, 'utf8');
    const storageRules = fs.readFileSync(storageRulesPath, 'utf8');

    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain('match /{document=**} {\n      allow read, write: if false;\n    }');
    expect(rules).toContain('match /aiCredentials/{connectionId} {\n        allow read, write: if false;\n      }');
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toContain('incoming().role == existing().role');
    expect(rules).toContain('request.time');

    expect(storageRules).toContain('allow read, write: if false;');
    expect(storageRules).toContain('20 * 1024 * 1024');
  });

  it('authenticates single owner with default abdulaziz / 123321 and supports credential updates', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abdulaziz-auth-'));
    const authPath = path.join(tmpDir, 'owner-auth.json');

    const bad = verifyOwnerLogin('abdulaziz', 'wrongpass', authPath);
    expect(bad.ok).toBe(false);

    const ok = verifyOwnerLogin('abdulaziz', '123321', authPath);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.owner.username).toBe('abdulaziz');
    expect(verifyOwnerSessionToken(ok.token, authPath)?.uid).toBe(ok.owner.uid);

    const changed = changeOwnerCredentials(
      { currentPassword: '123321', newUsername: 'aziz_admin', newPassword: 'newpass99' },
      authPath
    );
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    expect(changed.owner.username).toBe('aziz_admin');

    // Old token invalidated after credential rotation; new login succeeds
    expect(verifyOwnerSessionToken(ok.token, authPath)).toBeNull();
    expect(verifyOwnerSessionToken(changed.token, authPath)?.username).toBe('aziz_admin');
    expect(verifyOwnerLogin('abdulaziz', '123321', authPath).ok).toBe(false);
    expect(verifyOwnerLogin('aziz_admin', 'newpass99', authPath).ok).toBe(true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('persists conversations and messages in isolated owner store', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abdulaziz-store-'));
    const storePath = path.join(tmpDir, 'app-store.json');

    const conv = createConversationStore('owner_abdulaziz', 'Birinchi suhbat', 'AUTO', undefined, storePath);
    addMessageAndTouchConversationStore(
      {
        uid: 'owner_abdulaziz',
        conversationId: conv.id,
        message: { role: 'user', content: 'Salom ABDULAZIZ AI' },
        nextMessageCount: 1,
      },
      storePath
    );

    const convs = listConversationsStore('owner_abdulaziz', 20, undefined, storePath);
    const msgs = listMessagesStore('owner_abdulaziz', conv.id, 50, storePath);
    expect(convs.items).toHaveLength(1);
    expect(convs.items[0].messageCount).toBe(1);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].content).toBe('Salom ABDULAZIZ AI');

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
