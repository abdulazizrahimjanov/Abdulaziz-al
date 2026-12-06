import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActionLog,
  AIConnectionMetadata,
  ChatMessage,
  Conversation,
  ManagedDevice,
  MemoryItem,
  UsageRecord,
  UserFileRecord,
  UserRootSettings,
} from '../src/types/domain';

interface UserStoreBucket {
  settings: UserRootSettings;
  conversations: Conversation[];
  messages: Record<string, ChatMessage[]>;
  connections: AIConnectionMetadata[];
  memories: MemoryItem[];
  usage: UsageRecord[];
  files: UserFileRecord[];
  devices: ManagedDevice[];
  actionLogs: ActionLog[];
}

type StoreFile = Record<string, UserStoreBucket>;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'app-store.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

export function makeSafeId(prefix = 'id'): string {
  const rand = crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  return `${prefix}_${Date.now()}_${rand}`;
}

function readStore(storePath = STORE_PATH): StoreFile {
  try {
    if (!fs.existsSync(storePath)) return {};
    return JSON.parse(fs.readFileSync(storePath, 'utf8')) as StoreFile;
  } catch {
    return {};
  }
}

function writeStore(store: StoreFile, storePath = STORE_PATH): void {
  fs.mkdirSync(path.dirname(storePath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(storePath, JSON.stringify(store, null, 2), { mode: 0o600 });
}

function ensureBucket(
  store: StoreFile,
  uid: string,
  defaults?: { email?: string; displayName?: string }
): UserStoreBucket {
  if (!store[uid]) {
    store[uid] = {
      settings: {
        uid,
        email: defaults?.email || `${uid}@abdulaziz.local`,
        displayName: defaults?.displayName || 'Abdulaziz',
        role: 'user',
        defaultMode: 'AUTO',
        theme: 'dark',
        language: 'uz',
        memoryEnabled: true,
        voiceAutoSpeak: false,
      },
      conversations: [],
      messages: {},
      connections: [],
      memories: [],
      usage: [],
      files: [],
      devices: [],
      actionLogs: [],
    };
  }
  return store[uid];
}

export function getOrCreateUserSettings(
  uid: string,
  defaults?: { email?: string; displayName?: string },
  storePath = STORE_PATH
): UserRootSettings {
  const store = readStore(storePath);
  const existed = Boolean(store[uid]);
  const bucket = ensureBucket(store, uid, defaults);
  if (!existed) {
    writeStore(store, storePath);
  }
  return bucket.settings;
}

export function updateUserSettings(
  uid: string,
  updates: Partial<
    Pick<
      UserRootSettings,
      'displayName' | 'defaultMode' | 'theme' | 'language' | 'memoryEnabled' | 'voiceAutoSpeak'
    >
  >,
  storePath = STORE_PATH
): UserRootSettings {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  bucket.settings = { ...bucket.settings, ...updates };
  writeStore(store, storePath);
  return bucket.settings;
}

// --- Conversations & Messages ---
export function listConversationsStore(
  uid: string,
  pageSize = 20,
  cursorId?: string,
  storePath = STORE_PATH
): { items: Conversation[]; nextCursor: string | null; hasMore: boolean } {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const sorted = [...bucket.conversations].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
  let startIdx = 0;
  if (cursorId) {
    const found = sorted.findIndex((c) => c.id === cursorId);
    if (found >= 0) startIdx = found + 1;
  }
  const sliced = sorted.slice(startIdx, startIdx + pageSize);
  const hasMore = startIdx + pageSize < sorted.length;
  const nextCursor = sliced.length > 0 ? sliced[sliced.length - 1].id : null;
  return { items: sliced, nextCursor, hasMore };
}

export function createConversationStore(
  uid: string,
  title: string,
  mode: 'AUTO' | 'MANUAL',
  selectedModelId?: string,
  storePath = STORE_PATH
): Conversation {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const now = new Date().toISOString();
  const conv: Conversation = {
    id: makeSafeId('conv'),
    uid,
    title: title.slice(0, 160),
    mode,
    ...(selectedModelId ? { selectedModelId: selectedModelId.slice(0, 128) } : {}),
    messageCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  bucket.conversations.unshift(conv);
  bucket.messages[conv.id] = [];
  writeStore(store, storePath);
  return conv;
}

export function renameConversationStore(
  uid: string,
  conversationId: string,
  title: string,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const conv = bucket.conversations.find((c) => c.id === conversationId);
  if (conv) {
    conv.title = title.slice(0, 160);
    conv.updatedAt = new Date().toISOString();
    writeStore(store, storePath);
  }
}

export function deleteConversationStore(
  uid: string,
  conversationId: string,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  bucket.conversations = bucket.conversations.filter((c) => c.id !== conversationId);
  delete bucket.messages[conversationId];
  writeStore(store, storePath);
}

export function listMessagesStore(
  uid: string,
  conversationId: string,
  maxItems = 100,
  storePath = STORE_PATH
): ChatMessage[] {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const list = bucket.messages[conversationId] ?? [];
  return list.slice(-maxItems);
}

export function addMessageAndTouchConversationStore(
  params: {
    uid: string;
    conversationId: string;
    message: Omit<ChatMessage, 'id' | 'uid' | 'conversationId' | 'createdAt'>;
    nextMessageCount: number;
  },
  storePath = STORE_PATH
): ChatMessage {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, params.uid);
  const now = new Date().toISOString();
  const msg: ChatMessage = {
    ...params.message,
    id: makeSafeId('msg'),
    uid: params.uid,
    conversationId: params.conversationId,
    content: params.message.content.slice(0, 32000),
    createdAt: now,
  };
  if (!bucket.messages[params.conversationId]) {
    bucket.messages[params.conversationId] = [];
  }
  bucket.messages[params.conversationId].push(msg);

  const conv = bucket.conversations.find((c) => c.id === params.conversationId);
  if (conv) {
    conv.messageCount = params.nextMessageCount;
    conv.lastMessagePreview = params.message.content.replace(/\s+/g, ' ').slice(0, 240);
    if (params.message.modelId) conv.selectedModelId = params.message.modelId.slice(0, 128);
    conv.updatedAt = now;
  }

  writeStore(store, storePath);
  return msg;
}

export function deleteMessageStore(
  uid: string,
  conversationId: string,
  messageId: string,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const list = bucket.messages[conversationId];
  if (list) {
    bucket.messages[conversationId] = list.filter((m) => m.id !== messageId);
    writeStore(store, storePath);
  }
}

// --- AI Connections Metadata ---
export function listConnectionsStore(uid: string, storePath = STORE_PATH): AIConnectionMetadata[] {
  const store = readStore(storePath);
  return ensureBucket(store, uid).connections;
}

export function upsertConnectionStore(
  uid: string,
  conn: Omit<AIConnectionMetadata, 'uid' | 'createdAt' | 'updatedAt' | 'lastTestedAt'> & {
    isNew: boolean;
  },
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const now = new Date().toISOString();
  const idx = bucket.connections.findIndex((c) => c.id === conn.id);

  if (idx === -1) {
    bucket.connections.push({
      id: conn.id,
      uid,
      provider: conn.provider,
      label: conn.label.slice(0, 80),
      enabled: conn.enabled,
      status: conn.status,
      defaultModel: conn.defaultModel.slice(0, 128),
      selectedModels: conn.selectedModels.slice(0, 20),
      maskedKeyHint: conn.maskedKeyHint.slice(0, 24),
      lastTestedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  } else {
    bucket.connections[idx] = {
      ...bucket.connections[idx],
      label: conn.label.slice(0, 80),
      status: conn.status,
      maskedKeyHint: conn.maskedKeyHint.slice(0, 24),
      lastTestedAt: now,
      ...(conn.lastError ? { lastError: conn.lastError.slice(0, 400) } : {}),
      updatedAt: now,
    };
  }
  writeStore(store, storePath);
}

export function toggleConnectionStore(
  uid: string,
  connectionId: string,
  enabled: boolean,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const conn = bucket.connections.find((c) => c.id === connectionId);
  if (conn) {
    conn.enabled = enabled;
    conn.status = enabled ? 'connected' : 'disabled';
    conn.updatedAt = new Date().toISOString();
    writeStore(store, storePath);
  }
}

export function updateConnectionModelsStore(
  uid: string,
  connectionId: string,
  defaultModel: string,
  selectedModels: string[],
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const conn = bucket.connections.find((c) => c.id === connectionId);
  if (conn) {
    conn.defaultModel = defaultModel.slice(0, 128);
    conn.selectedModels = selectedModels.slice(0, 20);
    conn.updatedAt = new Date().toISOString();
    writeStore(store, storePath);
  }
}

export function deleteConnectionStore(
  uid: string,
  connectionId: string,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  bucket.connections = bucket.connections.filter((c) => c.id !== connectionId);
  writeStore(store, storePath);
}

// --- Memories ---
export function listMemoriesStore(uid: string, storePath = STORE_PATH): MemoryItem[] {
  const store = readStore(storePath);
  return [...ensureBucket(store, uid).memories].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
}

export function createMemoryStore(
  uid: string,
  item: Pick<MemoryItem, 'category' | 'title' | 'content' | 'source' | 'embeddingConfigured'>,
  storePath = STORE_PATH
): MemoryItem {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const now = new Date().toISOString();
  const created: MemoryItem = {
    id: makeSafeId('mem'),
    uid,
    category: item.category,
    title: item.title.slice(0, 120),
    content: item.content.slice(0, 2000),
    source: item.source,
    enabled: true,
    embeddingConfigured: item.embeddingConfigured,
    createdAt: now,
    updatedAt: now,
  };
  bucket.memories.unshift(created);
  writeStore(store, storePath);
  return created;
}

export function updateMemoryStore(
  uid: string,
  memoryId: string,
  updates: Partial<Pick<MemoryItem, 'title' | 'content' | 'category' | 'enabled'>>,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const mem = bucket.memories.find((m) => m.id === memoryId);
  if (mem) {
    Object.assign(mem, updates, { updatedAt: new Date().toISOString() });
    writeStore(store, storePath);
  }
}

export function deleteMemoryStore(uid: string, memoryId: string, storePath = STORE_PATH): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  bucket.memories = bucket.memories.filter((m) => m.id !== memoryId);
  writeStore(store, storePath);
}

export function clearMemoriesStore(uid: string, storePath = STORE_PATH): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  bucket.memories = [];
  writeStore(store, storePath);
}

// --- Usage ---
export function recordUsageStore(
  uid: string,
  record: Omit<UsageRecord, 'id' | 'uid' | 'createdAt'>,
  storePath = STORE_PATH
): UsageRecord {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const created: UsageRecord = {
    ...record,
    id: makeSafeId('usg'),
    uid,
    promptTokens: Math.max(0, Math.round(record.promptTokens)),
    completionTokens: Math.max(0, Math.round(record.completionTokens)),
    totalTokens: Math.max(0, Math.round(record.totalTokens)),
    estimatedCostUsd: Math.max(0, record.estimatedCostUsd),
    latencyMs: Math.max(0, Math.round(record.latencyMs)),
    createdAt: new Date().toISOString(),
  };
  bucket.usage.unshift(created);
  if (bucket.usage.length > 500) {
    bucket.usage = bucket.usage.slice(0, 500);
  }
  writeStore(store, storePath);
  return created;
}

export function listUsageStore(uid: string, maxItems = 150, storePath = STORE_PATH): UsageRecord[] {
  const store = readStore(storePath);
  return ensureBucket(store, uid).usage.slice(0, maxItems);
}

// --- Files ---
export function listFilesStore(uid: string, storePath = STORE_PATH): UserFileRecord[] {
  const store = readStore(storePath);
  return [...ensureBucket(store, uid).files].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export function saveUploadedFileStore(
  params: {
    uid: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    buffer: Buffer;
    category: UserFileRecord['category'];
    extractedTextPreview?: string;
  },
  storePath = STORE_PATH
): UserFileRecord {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, params.uid);
  const id = makeSafeId('file');
  const safeName = params.originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const userUploadDir = path.join(UPLOADS_DIR, params.uid);
  fs.mkdirSync(userUploadDir, { recursive: true, mode: 0o700 });
  const diskName = `${id}_${safeName}`;
  fs.writeFileSync(path.join(userUploadDir, diskName), params.buffer, { mode: 0o600 });

  const now = new Date().toISOString();
  const record: UserFileRecord = {
    id,
    uid: params.uid,
    name: params.originalName.slice(0, 180),
    mimeType: (params.mimeType || 'application/octet-stream').slice(0, 120),
    sizeBytes: params.sizeBytes,
    storagePath: `uploads/${params.uid}/${diskName}`,
    category: params.category,
    ...(params.extractedTextPreview
      ? { extractedTextPreview: params.extractedTextPreview.slice(0, 4000) }
      : {}),
    createdAt: now,
    updatedAt: now,
  };
  bucket.files.unshift(record);
  writeStore(store, storePath);
  return record;
}

export function updateFileSummaryStore(
  uid: string,
  fileId: string,
  summary: string,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const file = bucket.files.find((f) => f.id === fileId);
  if (file) {
    file.summary = summary.slice(0, 4000);
    file.updatedAt = new Date().toISOString();
    writeStore(store, storePath);
  }
}

export function deleteFileStore(uid: string, fileId: string, storePath = STORE_PATH): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const target = bucket.files.find((f) => f.id === fileId);
  if (target) {
    const absPath = path.resolve(DATA_DIR, target.storagePath);
    if (absPath.startsWith(UPLOADS_DIR) && fs.existsSync(absPath)) {
      try {
        fs.unlinkSync(absPath);
      } catch {
        // ignore missing file
      }
    }
    bucket.files = bucket.files.filter((f) => f.id !== fileId);
    writeStore(store, storePath);
  }
}

// --- Devices & Action Logs ---
export function listDevicesStore(uid: string, storePath = STORE_PATH): ManagedDevice[] {
  const store = readStore(storePath);
  return ensureBucket(store, uid).devices;
}

export function registerDeviceStore(
  uid: string,
  name: string,
  platform: 'android' | 'windows',
  storePath = STORE_PATH
): ManagedDevice {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const now = new Date().toISOString();
  const device: ManagedDevice = {
    id: makeSafeId('dev'),
    uid,
    name: name.slice(0, 80),
    platform,
    status: 'paired',
    screenSharingActive: false,
    accessibilityEnabled: false,
    emergencyStopped: false,
    createdAt: now,
    updatedAt: now,
  };
  bucket.devices.unshift(device);
  writeStore(store, storePath);
  return device;
}

export function triggerEmergencyStopStore(
  uid: string,
  deviceId: string,
  stopped: boolean,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const dev = bucket.devices.find((d) => d.id === deviceId);
  if (dev) {
    dev.status = stopped ? 'stopped' : 'paired';
    dev.screenSharingActive = false;
    dev.emergencyStopped = stopped;
    dev.updatedAt = new Date().toISOString();
    writeStore(store, storePath);
  }
}

export function deleteDeviceStore(uid: string, deviceId: string, storePath = STORE_PATH): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  bucket.devices = bucket.devices.filter((d) => d.id !== deviceId);
  writeStore(store, storePath);
}

export function listActionLogsStore(uid: string, storePath = STORE_PATH): ActionLog[] {
  const store = readStore(storePath);
  return [...ensureBucket(store, uid).actionLogs].slice(0, 40);
}

export function createActionLogStore(
  uid: string,
  log: Omit<ActionLog, 'id' | 'uid' | 'createdAt'>,
  storePath = STORE_PATH
): ActionLog {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const created: ActionLog = {
    ...log,
    id: makeSafeId('act'),
    uid,
    target: log.target.slice(0, 240),
    ...(log.details ? { details: log.details.slice(0, 1000) } : {}),
    createdAt: new Date().toISOString(),
  };
  bucket.actionLogs.unshift(created);
  writeStore(store, storePath);
  return created;
}

export function updateActionLogStatusStore(
  uid: string,
  actionId: string,
  approved: boolean,
  status: ActionLog['status'],
  details?: string,
  storePath = STORE_PATH
): void {
  const store = readStore(storePath);
  const bucket = ensureBucket(store, uid);
  const log = bucket.actionLogs.find((l) => l.id === actionId);
  if (log) {
    log.approved = approved;
    log.status = status;
    if (details) log.details = details.slice(0, 1000);
    writeStore(store, storePath);
  }
}
