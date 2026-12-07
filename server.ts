import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { z } from 'zod';
import { AI_PROVIDERS } from './src/ai/catalog';
import { selectAIRoute } from './src/router/autoRouter';
import type { AIConnectionMetadata, AIProviderId, ChatAttachment } from './src/types/domain';
import { requireFirebaseAuth, type AuthenticatedRequest } from './server/authMiddleware';
import { maskApiKey } from './server/crypto';
import {
  embedTextsWithProvider,
  streamProviderChat,
  synthesizeSpeechWithProvider,
  testProviderConnection,
  transcribeAudioWithProvider,
} from './server/providers';
import { rateLimiter } from './server/rateLimiter';
import { registerOwnerAndDataRoutes } from './server/dataRoutes';
import {
  deleteEncryptedCredential,
  findUserConnectionByProvider,
  getDecryptedCredential,
  hasStoredCredential,
  saveEncryptedCredential,
} from './server/vault';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '12mb' }));
registerOwnerAndDataRoutes(app);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const providerIdEnum = z.enum([
  'openai',
  'gemini',
  'anthropic',
  'deepseek',
  'mistral',
  'openrouter',
]);

// Health endpoint (non-sensitive)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'ABDULAZIZ AI Backend' });
});

// Connect & encrypt user-supplied AI provider token
app.post('/api/providers/connect', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    connectionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
    provider: providerIdEnum,
    apiKey: z.string().min(8).max(512),
    testNow: z.boolean().optional().default(true),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Noto'g'ri provayder ma'lumotlari kiritildi." });
    return;
  }

  const uid = req.uid!;
  const { connectionId, provider, apiKey, testNow } = parsed.data;

  try {
    let testResult: { ok: boolean; models: string[]; latencyMs: number; error?: string } = {
      ok: true,
      models: AI_PROVIDERS[provider].defaultModels.map((m) => m.id),
      latencyMs: 0,
    };
    if (testNow) {
      testResult = await testProviderConnection(provider, apiKey.trim());
    }

    if (!testResult.ok) {
      res.status(422).json({
        ok: false,
        error: testResult.error || 'API token tekshiruvdan o‘tmadi.',
      });
      return;
    }

    saveEncryptedCredential({ uid, connectionId, provider, rawApiKey: apiKey.trim() });

    res.json({
      ok: true,
      connectionId,
      provider,
      maskedKeyHint: maskApiKey(apiKey),
      models: testResult.models,
      latencyMs: testResult.latencyMs,
      testedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Tokenni shifrlashda xatolik yuz berdi.',
    });
  }
});

// Test an existing stored encrypted provider token (or supplied new token)
app.post('/api/providers/test', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    connectionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
    provider: providerIdEnum,
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "So'rov parametrlari noto'g'ri." });
    return;
  }

  const uid = req.uid!;
  const { connectionId, provider } = parsed.data;
  const apiKey = getDecryptedCredential({ uid, connectionId, provider });

  if (!apiKey) {
    res.status(404).json({
      ok: false,
      error: "Bu server sessiyasida shifrlangan token topilmadi. Tokenni qayta kiriting.",
    });
    return;
  }

  const result = await testProviderConnection(provider, apiKey);
  if (!result.ok) {
    res.status(422).json(result);
    return;
  }

  res.json({
    ok: true,
    models: result.models,
    latencyMs: result.latencyMs,
    testedAt: new Date().toISOString(),
  });
});

// Check whether encrypted token exists on server vault
app.post('/api/providers/status', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    connectionIds: z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/)).max(20),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Noto'g'ri so'rov." });
    return;
  }
  const uid = req.uid!;
  const statuses: Record<string, boolean> = {};
  for (const id of parsed.data.connectionIds) {
    statuses[id] = hasStoredCredential(uid, id);
  }
  res.json({ statuses });
});

// Remove encrypted provider token
app.delete('/api/providers/:connectionId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const connectionId = String(req.params.connectionId || '');
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(connectionId)) {
    res.status(400).json({ error: "Noto'g'ri connectionId." });
    return;
  }
  deleteEncryptedCredential(req.uid!, connectionId);
  res.json({ ok: true });
});

// Stream chat with AUTO AI Router & fallback recovery
app.post('/api/chat/stream', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.uid!;
  const chatRate = rateLimiter.check(`chat:${uid}`, 25, 60_000);
  if (!chatRate.allowed) {
    res.status(429).json({
      error: `AI so'rovlar limiti oshdi. ${chatRate.retryAfterSec} soniyadan so'ng qayta urining.`,
    });
    return;
  }

  const schema = z.object({
    mode: z.enum(['AUTO', 'MANUAL']).default('AUTO'),
    manualProvider: providerIdEnum.optional(),
    manualModelId: z.string().max(128).optional(),
    connections: z
      .array(
        z.object({
          id: z.string().max(128),
          uid: z.string().max(128),
          provider: providerIdEnum,
          label: z.string().max(80),
          enabled: z.boolean(),
          status: z.enum(['connected', 'error', 'disabled', 'untested']),
          defaultModel: z.string().max(128),
          selectedModels: z.array(z.string().max(128)).max(20),
          maskedKeyHint: z.string().max(24),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .max(20),
    messages: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant', 'system']),
          content: z.string().min(1).max(32000),
        })
      )
      .min(1)
      .max(40),
    attachments: z
      .array(
        z.object({
          name: z.string().max(180),
          mimeType: z.string().max(120),
          sizeBytes: z.number().int().nonnegative().max(20 * 1024 * 1024),
          base64Data: z.string().max(15_000_000).optional(),
          textContent: z.string().max(50_000).optional(),
        })
      )
      .max(5)
      .optional()
      .default([]),
    memories: z
      .array(
        z.object({
          title: z.string().max(120),
          content: z.string().max(2000),
        })
      )
      .max(20)
      .optional()
      .default([]),
    preferLowCost: z.boolean().optional().default(false),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Suhbat so'rovi formati noto'g'ri." });
    return;
  }

  const { mode, manualProvider, manualModelId, connections, messages, attachments, memories, preferLowCost } =
    parsed.data;

  // Filter connections to only those that actually have an encrypted token in server vault
  const verifiedConnections: AIConnectionMetadata[] = connections.filter(
    (c) => c.uid === uid && hasStoredCredential(uid, c.id)
  );

  const lastPrompt = messages[messages.length - 1]?.content ?? '';
  const hasImage = attachments.some((a) => a.mimeType.startsWith('image/'));
  const hasDocument = attachments.some((a) => !a.mimeType.startsWith('image/'));

  const decision = selectAIRoute({
    prompt: lastPrompt,
    mode,
    manualProvider,
    manualModelId,
    hasImage,
    hasDocument,
    preferLowCost,
    connections: verifiedConnections,
  });

  if (!decision.ok || !decision.primary) {
    res.status(422).json({
      error:
        decision.errorUz ||
        "Faol ulangan AI provayderi topilmadi. Iltimos, 'AI ulash' bo'limidan token ulang.",
    });
    return;
  }

  const memoryBlock =
    memories.length > 0
      ? `\n\nFoydalanuvchi tasdiqlagan shaxsiy xotiralar:\n${memories
          .map((m) => `- ${m.title}: ${m.content}`)
          .join('\n')}`
      : '';

  const systemPrompt =
    "Siz ABDULAZIZ AI — foydalanuvchining aqlli, ishonchli va aniq shaxsiy sun'iy intellekt yordamchisisiz. " +
    "Asosiy muloqot tili o'zbek tili (agar foydalanuvchi boshqa tilda so'rasa, o'sha tilda javob bering). " +
    "Javoblar aniq, faktlarga asoslangan, kod misollari toza va tushunarli bo'lsin. Hech qachon mavjud bo'lmagan ma'lumotni o'ylab topmang." +
    memoryBlock;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  req.on('close', () => abortController.abort());

  const candidateChain = [decision.primary, ...decision.fallbacks.slice(0, 2)];
  const startedAt = Date.now();
  let lastErrMessage = '';

  for (let i = 0; i < candidateChain.length; i++) {
    const candidate = candidateChain[i];
    const apiKey = getDecryptedCredential({
      uid,
      connectionId: candidate.connectionId,
      provider: candidate.provider,
    });
    if (!apiKey) continue;

    try {
      res.write(
        `data: ${JSON.stringify({
          type: 'route',
          provider: candidate.provider,
          modelId: candidate.model.id,
          displayName: candidate.model.displayName,
          category: decision.category,
          reasonUz:
            i === 0
              ? candidate.reasonUz
              : `Zaxira modelga o'tildi (${candidate.model.displayName})`,
          isFallback: i > 0,
        })}\n\n`
      );

      const result = await streamProviderChat({
        provider: candidate.provider,
        apiKey,
        modelId: candidate.model.id,
        systemPrompt,
        messages,
        attachments: attachments as ChatAttachment[],
        signal: abortController.signal,
        onToken: (chunk) => {
          res.write(`data: ${JSON.stringify({ type: 'token', text: chunk })}\n\n`);
        },
      });

      res.write(
        `data: ${JSON.stringify({
          type: 'done',
          provider: candidate.provider,
          modelId: candidate.model.id,
          latencyMs: Date.now() - startedAt,
          promptTokens: result.promptTokens,
          completionTokens: result.completionTokens,
          totalTokens: result.totalTokens,
          estimatedCostUsd: result.estimatedCostUsd,
          usageSource: result.usageSource,
        })}\n\n`
      );
      res.end();
      return;
    } catch (err) {
      lastErrMessage = err instanceof Error ? err.message : 'Provayder xatosi';
      if (abortController.signal.aborted) {
        res.end();
        return;
      }
      // Continue to fallback candidate if available
    }
  }

  res.write(
    `data: ${JSON.stringify({
      type: 'error',
      error: `Barcha ulangan modellar javob bera olmadi: ${lastErrMessage}`,
    })}\n\n`
  );
  res.end();
});

// Speech-to-Text transcription via connected Gemini or OpenAI
app.post(
  '/api/voice/transcribe',
  requireFirebaseAuth,
  upload.single('audio'),
  async (req: AuthenticatedRequest, res) => {
    const uid = req.uid!;
    if (!req.file) {
      res.status(400).json({ error: 'Audio fayl yuborilmadi.' });
      return;
    }

    const geminiConn = findUserConnectionByProvider(uid, 'gemini');
    const openaiConn = findUserConnectionByProvider(uid, 'openai');

    try {
      if (geminiConn) {
        const out = await transcribeAudioWithProvider({
          provider: 'gemini',
          apiKey: geminiConn.apiKey,
          buffer: req.file.buffer,
          mimeType: req.file.mimetype,
          fileName: req.file.originalname,
        });
        res.json({ ok: true, provider: 'gemini', ...out });
        return;
      }
      if (openaiConn) {
        const out = await transcribeAudioWithProvider({
          provider: 'openai',
          apiKey: openaiConn.apiKey,
          buffer: req.file.buffer,
          mimeType: req.file.mimetype,
          fileName: req.file.originalname,
        });
        res.json({ ok: true, provider: 'openai', ...out });
        return;
      }
      res.status(422).json({
        error:
          "Server audio transkripsiyasi uchun Google Gemini yoki OpenAI tokeni ulanmagan. Brauzerning o'z ovozli kiritishidan foydalanishingiz yoki 'AI ulash' bo'limida token ulashingiz mumkin.",
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Audio transkripsiya xatosi.',
      });
    }
  }
);

// Text-to-Speech via connected OpenAI or Gemini
app.post('/api/voice/tts', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    text: z.string().min(1).max(2000),
    preferredProvider: z.enum(['openai', 'gemini']).optional(),
    voice: z.string().max(40).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Matn parametrlari noto'g'ri." });
    return;
  }

  const uid = req.uid!;
  const { text, preferredProvider, voice } = parsed.data;
  const order: Array<'openai' | 'gemini'> =
    preferredProvider === 'gemini' ? ['gemini', 'openai'] : ['openai', 'gemini'];

  for (const prov of order) {
    const found = findUserConnectionByProvider(uid, prov);
    if (!found) continue;
    try {
      const out = await synthesizeSpeechWithProvider({
        provider: prov,
        apiKey: found.apiKey,
        text,
        voice,
      });
      res.json({ ok: true, provider: prov, ...out });
      return;
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'TTS xizmatida xatolik.',
      });
      return;
    }
  }

  res.status(422).json({
    error:
      "Server TTS ovoz sintezi uchun OpenAI yoki Google Gemini ulanmagan. Brauzer Web Speech sintezidan foydalaning.",
  });
});

// Memory semantic search (embeddings if configured, keyword similarity fallback)
app.post('/api/memory/search', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    query: z.string().min(1).max(1000),
    memories: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          content: z.string(),
          category: z.string(),
        })
      )
      .max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Qidiruv so'rovi noto'g'ri." });
    return;
  }

  const { query, memories } = parsed.data;
  if (memories.length === 0) {
    res.json({ mode: 'keyword', results: [] });
    return;
  }

  const uid = req.uid!;
  const geminiConn = findUserConnectionByProvider(uid, 'gemini');
  const openaiConn = findUserConnectionByProvider(uid, 'openai');

  if (geminiConn || openaiConn) {
    try {
      const prov = geminiConn ? 'gemini' : 'openai';
      const apiKey = (geminiConn || openaiConn)!.apiKey;
      const texts = [query, ...memories.map((m) => `${m.title}: ${m.content}`)];
      const vectors = await embedTextsWithProvider({ provider: prov, apiKey, texts });
      const qVec = vectors[0] ?? [];
      if (qVec.length > 0) {
        const scored = memories.map((m, idx) => {
          const v = vectors[idx + 1] ?? [];
          const sim = cosineSimilarity(qVec, v);
          return { ...m, score: Number(sim.toFixed(4)) };
        });
        scored.sort((a, b) => b.score - a.score);
        res.json({ mode: 'embeddings', provider: prov, results: scored.slice(0, 8) });
        return;
      }
    } catch {
      // Fall back gracefully to keyword scoring
    }
  }

  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1);
  const scored = memories.map((m) => {
    const hay = `${m.title} ${m.content} ${m.category}`.toLowerCase();
    let hits = 0;
    for (const t of tokens) {
      if (hay.includes(t)) hits += 1;
    }
    return { ...m, score: tokens.length ? Number((hits / tokens.length).toFixed(4)) : 0 };
  });
  scored.sort((a, b) => b.score - a.score);
  res.json({ mode: 'keyword', results: scored.slice(0, 8) });
});

// Structured visual screen understanding & safe action plan generation
app.post('/api/screen/analyze', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    instruction: z.string().min(1).max(1000),
    imageBase64: z.string().min(10).max(12_000_000),
    mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
    connections: z.array(z.any()).max(20),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Ekran tasviri yoki ko'rsatma noto'g'ri." });
    return;
  }

  const uid = req.uid!;
  const verifiedConnections = (parsed.data.connections as AIConnectionMetadata[]).filter(
    (c) => c.uid === uid && hasStoredCredential(uid, c.id)
  );

  const decision = selectAIRoute({
    prompt: parsed.data.instruction,
    mode: 'AUTO',
    hasImage: true,
    hasDocument: false,
    connections: verifiedConnections,
  });

  if (!decision.ok || !decision.primary) {
    res.status(422).json({
      error:
        decision.errorUz ||
        "Ekran tahlili uchun vision qo'llaydigan model (Gemini, OpenAI yoki Claude) ulangan bo'lishi kerak.",
    });
    return;
  }

  const apiKey = getDecryptedCredential({
    uid,
    connectionId: decision.primary.connectionId,
    provider: decision.primary.provider,
  });
  if (!apiKey) {
    res.status(422).json({ error: 'Token server xotirasida topilmadi.' });
    return;
  }

  try {
    let fullText = '';
    const prompt =
      `Foydalanuvchi maqsadi: "${parsed.data.instruction}".\n` +
      `Ushbu skrinshotni tahlil qiling va faqat quyidagi JSON formatida javob qaytaring (hech qanday qo'shimcha matnsiz):\n` +
      `{"screenSummaryUz":"ekran holati haqida qisqa o'zbekcha izoh","visibleElements":["element1","element2"],"plan":{"action":"tap|scroll|type|back|launch_app|screenshot","target":"aniqlangan tugma yoki maydon nomi","requires_confirmation":true,"reasoningUz":"nega bu amal kerakligi"}}`;

    await streamProviderChat({
      provider: decision.primary.provider,
      apiKey,
      modelId: decision.primary.model.id,
      systemPrompt: 'Siz ekran interfeysini tahlil qiluvchi xavfsiz agent rejalashtiruvchisisiz. Faqat JSON qaytaring.',
      messages: [{ role: 'user', content: prompt }],
      attachments: [
        {
          name: 'screenshot.png',
          mimeType: parsed.data.mimeType,
          sizeBytes: parsed.data.imageBase64.length,
          base64Data: parsed.data.imageBase64,
        },
      ],
      signal: AbortSignal.timeout(30_000),
      onToken: (chunk) => {
        fullText += chunk;
      },
    });

    const jsonMatch = fullText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      res.status(422).json({ error: 'Model tuzilgan JSON reja qaytara olmadi.', raw: fullText });
      return;
    }

    const rawPlan = JSON.parse(jsonMatch[0]) as {
      screenSummaryUz?: string;
      visibleElements?: string[];
      plan?: {
        action?: string;
        target?: string;
        reasoningUz?: string;
      };
    };

    const allowedActions = new Set(['tap', 'scroll', 'type', 'back', 'launch_app', 'screenshot']);
    const action = allowedActions.has(rawPlan.plan?.action || '')
      ? rawPlan.plan!.action!
      : 'screenshot';

    res.json({
      ok: true,
      provider: decision.primary.provider,
      modelId: decision.primary.model.id,
      screenSummaryUz: rawPlan.screenSummaryUz || 'Ekran tahlil qilindi.',
      visibleElements: Array.isArray(rawPlan.visibleElements) ? rawPlan.visibleElements.slice(0, 12) : [],
      plan: {
        action,
        target: String(rawPlan.plan?.target || 'identified_element').slice(0, 200),
        requires_confirmation: true,
        reasoningUz: String(rawPlan.plan?.reasoningUz || "Tasdiqlashdan so'ng bajariladi."),
      },
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Ekran tahlili xatosi.',
    });
  }
});

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url) {
  return url;
}
export function createHotContext() {
  const data = {};
  return {
    data,
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ABDULAZIZ AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
