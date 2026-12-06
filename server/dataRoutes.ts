import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireFirebaseAuth, type AuthenticatedRequest } from './authMiddleware';
import {
  changeOwnerCredentials,
  getOrInitOwnerRecord,
  verifyOwnerLogin,
} from './ownerAuth';
import { rateLimiter } from './rateLimiter';
import {
  addMessageAndTouchConversationStore,
  clearMemoriesStore,
  createActionLogStore,
  createConversationStore,
  createMemoryStore,
  deleteConnectionStore,
  deleteConversationStore,
  deleteFileStore,
  deleteMemoryStore,
  deleteMessageStore,
  deleteDeviceStore,
  getOrCreateUserSettings,
  listActionLogsStore,
  listConnectionsStore,
  listConversationsStore,
  listDevicesStore,
  listFilesStore,
  listMemoriesStore,
  listMessagesStore,
  listUsageStore,
  recordUsageStore,
  registerDeviceStore,
  renameConversationStore,
  saveUploadedFileStore,
  toggleConnectionStore,
  triggerEmergencyStopStore,
  updateActionLogStatusStore,
  updateConnectionModelsStore,
  updateFileSummaryStore,
  updateMemoryStore,
  updateUserSettings,
  upsertConnectionStore,
} from './store';
import type { UserFileRecord } from '../src/types/domain';

export function registerOwnerAndDataRoutes(app: express.Express): void {
  // Ensure default owner record exists on server startup
  getOrInitOwnerRecord();

  const fileUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 },
  });

  // --- Single-owner Authentication ---
  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'local';
    const rate = rateLimiter.check(`login:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Juda ko'p urinish. ${rate.retryAfterSec} soniyadan keyin qayta urining.`,
      });
      return;
    }

    const schema = z.object({
      username: z.string().min(1).max(64),
      password: z.string().min(1).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Login va parolni to'liq kiriting." });
      return;
    }

    const result = verifyOwnerLogin(parsed.data.username, parsed.data.password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }

    const settings = getOrCreateUserSettings(result.owner.uid, {
      email: `${result.owner.username}@abdulaziz.local`,
      displayName: result.owner.displayName,
    });

    res.json({
      ok: true,
      token: result.token,
      owner: result.owner,
      settings,
    });
  });

  app.get('/api/auth/me', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const record = getOrInitOwnerRecord();
    const settings = getOrCreateUserSettings(req.uid!, {
      email: `${record.username}@abdulaziz.local`,
      displayName: record.displayName,
    });
    res.json({
      ok: true,
      owner: {
        uid: record.uid,
        username: record.username,
        displayName: settings.displayName || record.displayName,
      },
      settings,
    });
  });

  app.post('/api/auth/change-credentials', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1).max(128),
      newUsername: z.string().max(64).optional(),
      newPassword: z.string().max(128).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Ma'lumotlar formati noto'g'ri." });
      return;
    }

    if (!parsed.data.newUsername?.trim() && !parsed.data.newPassword) {
      res.status(400).json({ error: "Yangi login yoki yangi parolni kiriting." });
      return;
    }

    const result = changeOwnerCredentials({
      currentPassword: parsed.data.currentPassword,
      newUsername: parsed.data.newUsername,
      newPassword: parsed.data.newPassword,
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({
      ok: true,
      token: result.token,
      owner: result.owner,
    });
  });

  // --- User Settings ---
  app.post('/api/data/settings/ensure', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const settings = getOrCreateUserSettings(req.uid!, req.body || {});
    res.json({ settings });
  });

  app.patch('/api/data/settings', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const settings = updateUserSettings(req.uid!, req.body || {});
    res.json({ settings });
  });

  // --- Conversations & Messages ---
  app.get('/api/data/conversations', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
    res.json(listConversationsStore(req.uid!, pageSize, cursor));
  });

  app.post('/api/data/conversations', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      title: z.string().min(1).max(160),
      mode: z.enum(['AUTO', 'MANUAL']).default('AUTO'),
      selectedModelId: z.string().max(128).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Suhbat sarlavhasi noto'g'ri." });
      return;
    }
    const conv = createConversationStore(
      req.uid!,
      parsed.data.title,
      parsed.data.mode,
      parsed.data.selectedModelId
    );
    res.json({ conversation: conv });
  });

  app.patch('/api/data/conversations/:conversationId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const title = String(req.body?.title || '').trim();
    if (!title) {
      res.status(400).json({ error: "Sarlavha bo'sh bo'lmasligi kerak." });
      return;
    }
    renameConversationStore(req.uid!, String(req.params.conversationId), title);
    res.json({ ok: true });
  });

  app.delete('/api/data/conversations/:conversationId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    deleteConversationStore(req.uid!, String(req.params.conversationId));
    res.json({ ok: true });
  });

  app.get('/api/data/conversations/:conversationId/messages', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const maxItems = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const items = listMessagesStore(req.uid!, String(req.params.conversationId), maxItems);
    res.json({ items });
  });

  app.post('/api/data/conversations/:conversationId/messages', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const { message, nextMessageCount } = req.body as {
      message: Parameters<typeof addMessageAndTouchConversationStore>[0]['message'];
      nextMessageCount: number;
    };
    if (!message || !message.content) {
      res.status(400).json({ error: "Xabar matni bo'sh." });
      return;
    }
    const saved = addMessageAndTouchConversationStore({
      uid: req.uid!,
      conversationId: String(req.params.conversationId),
      message,
      nextMessageCount: Number(nextMessageCount) || 1,
    });
    res.json({ message: saved });
  });

  app.delete(
    '/api/data/conversations/:conversationId/messages/:messageId',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res) => {
      deleteMessageStore(
        req.uid!,
        String(req.params.conversationId),
        String(req.params.messageId)
      );
      res.json({ ok: true });
    }
  );

  // --- AI Connections Metadata ---
  app.get('/api/data/connections', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    res.json({ items: listConnectionsStore(req.uid!) });
  });

  app.post('/api/data/connections', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    upsertConnectionStore(req.uid!, req.body);
    res.json({ ok: true });
  });

  app.patch('/api/data/connections/:connectionId/toggle', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    toggleConnectionStore(req.uid!, String(req.params.connectionId), Boolean(req.body?.enabled));
    res.json({ ok: true });
  });

  app.patch('/api/data/connections/:connectionId/models', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    updateConnectionModelsStore(
      req.uid!,
      String(req.params.connectionId),
      String(req.body?.defaultModel || ''),
      Array.isArray(req.body?.selectedModels) ? req.body.selectedModels : []
    );
    res.json({ ok: true });
  });

  app.delete('/api/data/connections/:connectionId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    deleteConnectionStore(req.uid!, String(req.params.connectionId));
    res.json({ ok: true });
  });

  // --- Memories ---
  app.get('/api/data/memories', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    res.json({ items: listMemoriesStore(req.uid!) });
  });

  app.post('/api/data/memories', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const item = createMemoryStore(req.uid!, req.body);
    res.json({ memory: item });
  });

  app.patch('/api/data/memories/:memoryId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    updateMemoryStore(req.uid!, String(req.params.memoryId), req.body || {});
    res.json({ ok: true });
  });

  app.delete('/api/data/memories/:memoryId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    deleteMemoryStore(req.uid!, String(req.params.memoryId));
    res.json({ ok: true });
  });

  app.delete('/api/data/memories', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    clearMemoriesStore(req.uid!);
    res.json({ ok: true });
  });

  // --- Usage ---
  app.get('/api/data/usage', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const maxItems = Math.min(500, Math.max(1, Number(req.query.limit) || 150));
    res.json({ items: listUsageStore(req.uid!, maxItems) });
  });

  app.post('/api/data/usage', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const saved = recordUsageStore(req.uid!, req.body);
    res.json({ record: saved });
  });

  // --- Files ---
  app.get('/api/data/files', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    res.json({ items: listFilesStore(req.uid!) });
  });

  app.post(
    '/api/data/files/upload',
    requireFirebaseAuth,
    fileUpload.single('file'),
    (req: AuthenticatedRequest, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Fayl yuborilmadi.' });
        return;
      }
      const category = (req.body?.category || 'other') as UserFileRecord['category'];
      const extractedTextPreview =
        typeof req.body?.extractedTextPreview === 'string'
          ? req.body.extractedTextPreview
          : undefined;
      const record = saveUploadedFileStore({
        uid: req.uid!,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        buffer: req.file.buffer,
        category,
        extractedTextPreview,
      });
      res.json({ file: record });
    }
  );

  app.patch('/api/data/files/:fileId/summary', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    updateFileSummaryStore(req.uid!, String(req.params.fileId), String(req.body?.summary || ''));
    res.json({ ok: true });
  });

  app.delete('/api/data/files/:fileId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    deleteFileStore(req.uid!, String(req.params.fileId));
    res.json({ ok: true });
  });

  // --- Devices & Action Logs ---
  app.get('/api/data/devices', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    res.json({ items: listDevicesStore(req.uid!) });
  });

  app.post('/api/data/devices', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const device = registerDeviceStore(
      req.uid!,
      String(req.body?.name || 'Qurilma'),
      req.body?.platform === 'windows' ? 'windows' : 'android'
    );
    res.json({ device });
  });

  app.patch('/api/data/devices/:deviceId/stop', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    triggerEmergencyStopStore(req.uid!, String(req.params.deviceId), Boolean(req.body?.stopped));
    res.json({ ok: true });
  });

  app.delete('/api/data/devices/:deviceId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    deleteDeviceStore(req.uid!, String(req.params.deviceId));
    res.json({ ok: true });
  });

  app.get('/api/data/action-logs', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    res.json({ items: listActionLogsStore(req.uid!) });
  });

  app.post('/api/data/action-logs', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const log = createActionLogStore(req.uid!, req.body);
    res.json({ log });
  });

  app.patch('/api/data/action-logs/:actionId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    updateActionLogStatusStore(
      req.uid!,
      String(req.params.actionId),
      Boolean(req.body?.approved),
      req.body?.status,
      req.body?.details
    );
    res.json({ ok: true });
  });
}
