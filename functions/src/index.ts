import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { assertAuthenticated } from './auth/verifyAuth';
import {
  decryptCredential,
  ENCRYPTION_MASTER_KEY,
  encryptCredential,
  maskSecret,
} from './security/crypto';
import {
  generateWithProvider,
  synthesizeGeminiSpeech,
  testProviderKey,
  type ProviderId,
} from './ai/providers/adapters';
import { routeAutoModel } from './router/autoRouter';

if (getApps().length === 0) {
  initializeApp();
} else {
  getApp();
}

const providerSchema = z.enum(['openai', 'gemini', 'anthropic', 'deepseek', 'mistral', 'openrouter']);

export const connectAIProvider = onCall(
  { secrets: [ENCRYPTION_MASTER_KEY], timeoutSeconds: 30, enforceAppCheck: false },
  async (request) => {
    const { uid } = assertAuthenticated(request);
    const parsed = z
      .object({
        connectionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
        provider: providerSchema,
        apiKey: z.string().min(8).max(512),
        defaultModel: z.string().min(1).max(128),
      })
      .safeParse(request.data);
    if (!parsed.success) throw new HttpsError('invalid-argument', "Parametrlar noto'g'ri.");

    const { connectionId, provider, apiKey, defaultModel } = parsed.data;
    const testRes = await testProviderKey(provider, apiKey.trim());
    if (!testRes.ok) {
      throw new HttpsError('failed-precondition', testRes.error || 'Token tasdiqlanmadi.');
    }

    const envelope = encryptCredential(apiKey.trim(), uid, connectionId, provider);
    const db = getFirestore();
    const batch = db.batch();

    batch.set(db.doc(`users/${uid}/aiCredentials/${connectionId}`), {
      id: connectionId,
      uid,
      connectionId,
      provider,
      ...envelope,
      updatedAt: FieldValue.serverTimestamp(),
    });

    batch.set(
      db.doc(`users/${uid}/aiConnections/${connectionId}`),
      {
        id: connectionId,
        uid,
        provider,
        label: provider.toUpperCase(),
        enabled: true,
        status: 'connected',
        defaultModel,
        selectedModels: testRes.models.length ? testRes.models : [defaultModel],
        maskedKeyHint: maskSecret(apiKey),
        lastTestedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();

    return { ok: true, maskedKeyHint: maskSecret(apiKey), models: testRes.models };
  }
);

export const testAIProvider = onCall(
  { secrets: [ENCRYPTION_MASTER_KEY], timeoutSeconds: 30 },
  async (request) => {
    const { uid } = assertAuthenticated(request);
    const { connectionId, provider } = z
      .object({ connectionId: z.string().min(1), provider: providerSchema })
      .parse(request.data);

    const db = getFirestore();
    const credSnap = await db.doc(`users/${uid}/aiCredentials/${connectionId}`).get();
    if (!credSnap.exists) throw new HttpsError('not-found', 'Shifrlangan token topilmadi.');
    const cred = credSnap.data() as {
      ciphertext: string;
      iv: string;
      authTag: string;
      keyVersion: number;
    };
    const apiKey = decryptCredential(cred, uid, connectionId, provider);
    const res = await testProviderKey(provider, apiKey);
    if (!res.ok) throw new HttpsError('failed-precondition', res.error || 'Sinov xatosi.');
    return { ok: true, models: res.models };
  }
);

export const removeAIProvider = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { connectionId } = z.object({ connectionId: z.string().min(1) }).parse(request.data);
  const db = getFirestore();
  const batch = db.batch();
  batch.delete(db.doc(`users/${uid}/aiCredentials/${connectionId}`));
  batch.delete(db.doc(`users/${uid}/aiConnections/${connectionId}`));
  await batch.commit();
  return { ok: true };
});

export const listAvailableModels = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const db = getFirestore();
  const snap = await db
    .collection(`users/${uid}/aiConnections`)
    .where('enabled', '==', true)
    .get();
  return {
    models: snap.docs.flatMap((d) => {
      const data = d.data();
      return (data.selectedModels as string[]).map((m) => ({
        provider: data.provider,
        modelId: m,
      }));
    }),
  };
});

export const selectAIModel = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { connectionId, defaultModel } = z
    .object({ connectionId: z.string().min(1), defaultModel: z.string().min(1).max(128) })
    .parse(request.data);
  await getFirestore().doc(`users/${uid}/aiConnections/${connectionId}`).update({
    defaultModel,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { ok: true };
});

export const chatRequest = onCall(
  { secrets: [ENCRYPTION_MASTER_KEY], timeoutSeconds: 60 },
  async (request) => {
    const { uid } = assertAuthenticated(request);
    const { prompt, mode } = z
      .object({ prompt: z.string().min(1).max(32000), mode: z.enum(['AUTO', 'MANUAL']).default('AUTO') })
      .parse(request.data);

    const db = getFirestore();
    const connSnap = await db
      .collection(`users/${uid}/aiConnections`)
      .where('enabled', '==', true)
      .where('status', '==', 'connected')
      .get();

    const conns = connSnap.docs.map((d) => d.data() as {
      id: string;
      provider: ProviderId;
      defaultModel: string;
      selectedModels: string[];
    });
    const picked = routeAutoModel(prompt, conns);
    if (!picked) {
      throw new HttpsError('failed-precondition', 'Ulangan AI provayderi topilmadi.');
    }

    const credSnap = await db.doc(`users/${uid}/aiCredentials/${picked.connectionId}`).get();
    if (!credSnap.exists) throw new HttpsError('not-found', 'Token topilmadi.');
    const cred = credSnap.data() as {
      ciphertext: string;
      iv: string;
      authTag: string;
      keyVersion: number;
    };
    const apiKey = decryptCredential(cred, uid, picked.connectionId, picked.provider);
    const out = await generateWithProvider({
      provider: picked.provider,
      apiKey,
      modelId: picked.modelId,
      systemPrompt: "Siz ABDULAZIZ AI yordamchisisiz. O'zbek tilida aniq javob bering.",
      messages: [{ role: 'user', content: prompt }],
    });
    return { ...out, provider: picked.provider, modelId: picked.modelId, mode };
  }
);

export const streamChat = onRequest(
  { secrets: [ENCRYPTION_MASTER_KEY], timeoutSeconds: 120, cors: true },
  async (req, res) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const decoded = await getAuth().verifyIdToken(authHeader.slice(7));
    res.setHeader('Content-Type', 'text/event-stream');
    res.write(`data: ${JSON.stringify({ type: 'ready', uid: decoded.uid })}\n\n`);
    res.end();
  }
);

export const getConversation = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { conversationId } = z.object({ conversationId: z.string().min(1) }).parse(request.data);
  const snap = await getFirestore()
    .collection(`users/${uid}/conversations/${conversationId}/messages`)
    .orderBy('createdAt', 'asc')
    .limit(100)
    .get();
  return { messages: snap.docs.map((d) => d.data()) };
});

export const saveMemory = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { title, content, category } = z
    .object({
      title: z.string().min(1).max(120),
      content: z.string().min(1).max(2000),
      category: z.enum(['preference', 'project', 'context', 'fact']),
    })
    .parse(request.data);
  const id = `mem_${Date.now()}`;
  await getFirestore().doc(`users/${uid}/memories/${id}`).set({
    id,
    uid,
    title,
    content,
    category,
    source: 'manual',
    enabled: true,
    embeddingConfigured: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { ok: true, id };
});

export const searchMemory = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { queryText } = z.object({ queryText: z.string().min(1).max(500) }).parse(request.data);
  const snap = await getFirestore()
    .collection(`users/${uid}/memories`)
    .where('enabled', '==', true)
    .limit(100)
    .get();
  const q = queryText.toLowerCase();
  const matches = snap.docs
    .map((d) => d.data())
    .filter((m) => `${m.title} ${m.content}`.toLowerCase().includes(q));
  return { results: matches.slice(0, 10) };
});

export const deleteMemory = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { memoryId } = z.object({ memoryId: z.string().min(1) }).parse(request.data);
  await getFirestore().doc(`users/${uid}/memories/${memoryId}`).delete();
  return { ok: true };
});

export const uploadFile = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { name, mimeType, sizeBytes, storagePath, category } = z
    .object({
      name: z.string().min(1).max(180),
      mimeType: z.string().min(3).max(120),
      sizeBytes: z.number().int().positive().max(20 * 1024 * 1024),
      storagePath: z.string().min(1).max(512),
      category: z.enum(['image', 'document', 'code', 'audio', 'screenshot']),
    })
    .parse(request.data);
  const id = `file_${Date.now()}`;
  await getFirestore().doc(`users/${uid}/files/${id}`).set({
    id,
    uid,
    name,
    mimeType,
    sizeBytes,
    storagePath,
    category,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { ok: true, id };
});

export const analyzeFile = onCall(
  { secrets: [ENCRYPTION_MASTER_KEY], timeoutSeconds: 60 },
  async (request) => {
    const { uid } = assertAuthenticated(request);
    const { fileId, summary } = z
      .object({ fileId: z.string().min(1), summary: z.string().min(1).max(4000) })
      .parse(request.data);
    await getFirestore().doc(`users/${uid}/files/${fileId}`).update({
      summary,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  }
);

export const transcribeAudio = onCall(
  { secrets: [ENCRYPTION_MASTER_KEY], timeoutSeconds: 60 },
  async (request) => {
    assertAuthenticated(request);
    return {
      ok: false,
      message: 'Connect Gemini or OpenAI credentials to transcribe uploaded audio streams.',
    };
  }
);

export const generateSpeech = onCall(
  { secrets: [ENCRYPTION_MASTER_KEY], timeoutSeconds: 60 },
  async (request) => {
    const { uid } = assertAuthenticated(request);
    const { connectionId, text } = z
      .object({ connectionId: z.string().min(1), text: z.string().min(1).max(2000) })
      .parse(request.data);
    const credSnap = await getFirestore().doc(`users/${uid}/aiCredentials/${connectionId}`).get();
    if (!credSnap.exists) throw new HttpsError('not-found', 'Gemini token topilmadi.');
    const cred = credSnap.data() as {
      ciphertext: string;
      iv: string;
      authTag: string;
      keyVersion: number;
    };
    const apiKey = decryptCredential(cred, uid, connectionId, 'gemini');
    const audioPart = await synthesizeGeminiSpeech(apiKey, text);
    return { ok: true, audioPart };
  }
);

export const registerDevice = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { name, platform } = z
    .object({ name: z.string().min(1).max(80), platform: z.enum(['android', 'windows']) })
    .parse(request.data);
  const id = `dev_${Date.now()}`;
  await getFirestore().doc(`users/${uid}/devices/${id}`).set({
    id,
    uid,
    name,
    platform,
    status: 'paired',
    screenSharingActive: false,
    accessibilityEnabled: false,
    emergencyStopped: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { ok: true, deviceId: id };
});

export const sendDeviceAction = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { deviceId, actionType, target, approved } = z
    .object({
      deviceId: z.string().min(1),
      actionType: z.enum(['tap', 'scroll', 'type', 'back', 'launch_app', 'screenshot']),
      target: z.string().min(1).max(240),
      approved: z.boolean(),
    })
    .parse(request.data);

  if (!approved) {
    throw new HttpsError('failed-precondition', 'Foydalanuvchi tasdig‘i talab qilinadi.');
  }
  const id = `act_${Date.now()}`;
  await getFirestore().doc(`users/${uid}/actionLogs/${id}`).set({
    id,
    uid,
    deviceId,
    actionType,
    target,
    requiresConfirmation: true,
    approved: true,
    status: 'approved',
    createdAt: FieldValue.serverTimestamp(),
  });
  return { ok: true, actionId: id };
});

export const stopDeviceControl = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const { deviceId } = z.object({ deviceId: z.string().min(1) }).parse(request.data);
  await getFirestore().doc(`users/${uid}/devices/${deviceId}`).update({
    status: 'stopped',
    screenSharingActive: false,
    emergencyStopped: true,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { ok: true };
});

export const getUsageStatistics = onCall(async (request) => {
  const { uid } = assertAuthenticated(request);
  const snap = await getFirestore()
    .collection(`users/${uid}/usage`)
    .orderBy('createdAt', 'desc')
    .limit(200)
    .get();
  return { records: snap.docs.map((d) => d.data()) };
});
