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
} from '../types/domain';
import { authorizedFetch } from './apiClient';

export function makeSafeId(prefix = 'id'): string {
  const rand = crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  return `${prefix}_${Date.now()}_${rand}`;
}

async function parseJsonOrThrow<T>(resp: Response): Promise<T> {
  const data = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) {
    throw new Error(data.error || `Server xatosi (${resp.status})`);
  }
  return data;
}

// --- User Root Settings ---
export async function ensureUserRoot(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserRootSettings> {
  const resp = await authorizedFetch('/api/data/settings/ensure', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ settings: UserRootSettings }>(resp);
  return data.settings;
}

export async function updateUserRootSettings(
  _uid: string,
  updates: Partial<
    Pick<
      UserRootSettings,
      'displayName' | 'defaultMode' | 'theme' | 'language' | 'memoryEnabled' | 'voiceAutoSpeak'
    >
  >
): Promise<void> {
  const resp = await authorizedFetch('/api/data/settings', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  await parseJsonOrThrow(resp);
}

// --- Conversations & Paginated History ---
export async function listConversations(
  _uid: string,
  pageSize = 20,
  cursorDoc?: string | null
): Promise<{
  items: Conversation[];
  lastDoc: string | null;
  hasMore: boolean;
}> {
  const qs = new URLSearchParams({ pageSize: String(pageSize) });
  if (cursorDoc) qs.set('cursor', cursorDoc);
  const resp = await authorizedFetch(`/api/data/conversations?${qs.toString()}`);
  const data = await parseJsonOrThrow<{
    items: Conversation[];
    nextCursor: string | null;
    hasMore: boolean;
  }>(resp);
  return {
    items: data.items,
    lastDoc: data.nextCursor,
    hasMore: data.hasMore,
  };
}

export async function createConversation(
  _uid: string,
  title: string,
  mode: 'AUTO' | 'MANUAL',
  selectedModelId?: string
): Promise<Conversation> {
  const resp = await authorizedFetch('/api/data/conversations', {
    method: 'POST',
    body: JSON.stringify({ title, mode, selectedModelId }),
  });
  const data = await parseJsonOrThrow<{ conversation: Conversation }>(resp);
  return data.conversation;
}

export async function renameConversation(
  _uid: string,
  conversationId: string,
  title: string
): Promise<void> {
  const resp = await authorizedFetch(`/api/data/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
  await parseJsonOrThrow(resp);
}

export async function deleteConversationWithMessages(
  _uid: string,
  conversationId: string
): Promise<void> {
  const resp = await authorizedFetch(`/api/data/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow(resp);
}

export async function listMessages(
  _uid: string,
  conversationId: string,
  maxItems = 100
): Promise<ChatMessage[]> {
  const resp = await authorizedFetch(
    `/api/data/conversations/${encodeURIComponent(conversationId)}/messages?limit=${maxItems}`
  );
  const data = await parseJsonOrThrow<{ items: ChatMessage[] }>(resp);
  return data.items;
}

export async function saveMessageAndTouchConversation(params: {
  uid: string;
  conversationId: string;
  message: Omit<ChatMessage, 'id' | 'uid' | 'conversationId' | 'createdAt'>;
  nextMessageCount: number;
}): Promise<ChatMessage> {
  const resp = await authorizedFetch(
    `/api/data/conversations/${encodeURIComponent(params.conversationId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        message: params.message,
        nextMessageCount: params.nextMessageCount,
      }),
    }
  );
  const data = await parseJsonOrThrow<{ message: ChatMessage }>(resp);
  return data.message;
}

export async function deleteMessageDoc(
  _uid: string,
  conversationId: string,
  messageId: string
): Promise<void> {
  const resp = await authorizedFetch(
    `/api/data/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' }
  );
  await parseJsonOrThrow(resp);
}

// --- AI Connections Metadata (Never contains raw keys) ---
export async function listAIConnections(_uid: string): Promise<AIConnectionMetadata[]> {
  const resp = await authorizedFetch('/api/data/connections');
  const data = await parseJsonOrThrow<{ items: AIConnectionMetadata[] }>(resp);
  return data.items;
}

export async function upsertAIConnectionMetadata(
  _uid: string,
  conn: Omit<AIConnectionMetadata, 'uid' | 'createdAt' | 'updatedAt' | 'lastTestedAt'> & {
    isNew: boolean;
  }
): Promise<void> {
  const resp = await authorizedFetch('/api/data/connections', {
    method: 'POST',
    body: JSON.stringify(conn),
  });
  await parseJsonOrThrow(resp);
}

export async function toggleAIConnectionEnabled(
  _uid: string,
  connectionId: string,
  enabled: boolean
): Promise<void> {
  const resp = await authorizedFetch(
    `/api/data/connections/${encodeURIComponent(connectionId)}/toggle`,
    {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }
  );
  await parseJsonOrThrow(resp);
}

export async function updateAIConnectionModels(
  _uid: string,
  connectionId: string,
  defaultModel: string,
  selectedModels: string[]
): Promise<void> {
  const resp = await authorizedFetch(
    `/api/data/connections/${encodeURIComponent(connectionId)}/models`,
    {
      method: 'PATCH',
      body: JSON.stringify({ defaultModel, selectedModels }),
    }
  );
  await parseJsonOrThrow(resp);
}

export async function deleteAIConnectionMetadata(
  _uid: string,
  connectionId: string
): Promise<void> {
  const resp = await authorizedFetch(`/api/data/connections/${encodeURIComponent(connectionId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow(resp);
}

// --- Personal Memory ---
export async function listMemories(_uid: string): Promise<MemoryItem[]> {
  const resp = await authorizedFetch('/api/data/memories');
  const data = await parseJsonOrThrow<{ items: MemoryItem[] }>(resp);
  return data.items;
}

export async function createMemory(
  _uid: string,
  item: Pick<MemoryItem, 'category' | 'title' | 'content' | 'source' | 'embeddingConfigured'>
): Promise<MemoryItem> {
  const resp = await authorizedFetch('/api/data/memories', {
    method: 'POST',
    body: JSON.stringify(item),
  });
  const data = await parseJsonOrThrow<{ memory: MemoryItem }>(resp);
  return data.memory;
}

export async function updateMemory(
  _uid: string,
  memoryId: string,
  updates: Partial<Pick<MemoryItem, 'title' | 'content' | 'category' | 'enabled'>>
): Promise<void> {
  const resp = await authorizedFetch(`/api/data/memories/${encodeURIComponent(memoryId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  await parseJsonOrThrow(resp);
}

export async function deleteMemoryDoc(_uid: string, memoryId: string): Promise<void> {
  const resp = await authorizedFetch(`/api/data/memories/${encodeURIComponent(memoryId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow(resp);
}

export async function clearAllMemories(_uid: string): Promise<void> {
  const resp = await authorizedFetch('/api/data/memories', {
    method: 'DELETE',
  });
  await parseJsonOrThrow(resp);
}

// --- Usage Statistics ---
export async function recordUsage(
  _uid: string,
  record: Omit<UsageRecord, 'id' | 'uid' | 'createdAt'>
): Promise<void> {
  const resp = await authorizedFetch('/api/data/usage', {
    method: 'POST',
    body: JSON.stringify(record),
  });
  await parseJsonOrThrow(resp);
}

export async function listUsageRecords(_uid: string, maxItems = 150): Promise<UsageRecord[]> {
  const resp = await authorizedFetch(`/api/data/usage?limit=${maxItems}`);
  const data = await parseJsonOrThrow<{ items: UsageRecord[] }>(resp);
  return data.items;
}

// --- Files ---
export async function listUserFiles(_uid: string): Promise<UserFileRecord[]> {
  const resp = await authorizedFetch('/api/data/files');
  const data = await parseJsonOrThrow<{ items: UserFileRecord[] }>(resp);
  return data.items;
}

export async function uploadFileRecord(params: {
  uid: string;
  file: File;
  category: UserFileRecord['category'];
  extractedTextPreview?: string;
}): Promise<UserFileRecord> {
  const form = new FormData();
  form.append('file', params.file);
  form.append('category', params.category);
  if (params.extractedTextPreview) {
    form.append('extractedTextPreview', params.extractedTextPreview);
  }
  const resp = await authorizedFetch('/api/data/files/upload', {
    method: 'POST',
    body: form,
  });
  const data = await parseJsonOrThrow<{ file: UserFileRecord }>(resp);
  return data.file;
}

export async function updateFileSummary(
  _uid: string,
  fileId: string,
  summary: string
): Promise<void> {
  const resp = await authorizedFetch(`/api/data/files/${encodeURIComponent(fileId)}/summary`, {
    method: 'PATCH',
    body: JSON.stringify({ summary }),
  });
  await parseJsonOrThrow(resp);
}

export async function deleteUserFile(
  _uid: string,
  fileId: string,
  _storagePath: string
): Promise<void> {
  const resp = await authorizedFetch(`/api/data/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow(resp);
}

// --- Devices & Screen Control Action Logs ---
export async function listDevices(_uid: string): Promise<ManagedDevice[]> {
  const resp = await authorizedFetch('/api/data/devices');
  const data = await parseJsonOrThrow<{ items: ManagedDevice[] }>(resp);
  return data.items;
}

export async function registerDevice(
  _uid: string,
  name: string,
  platform: 'android' | 'windows'
): Promise<ManagedDevice> {
  const resp = await authorizedFetch('/api/data/devices', {
    method: 'POST',
    body: JSON.stringify({ name, platform }),
  });
  const data = await parseJsonOrThrow<{ device: ManagedDevice }>(resp);
  return data.device;
}

export async function triggerEmergencyStopDevice(
  _uid: string,
  deviceId: string,
  stopped: boolean
): Promise<void> {
  const resp = await authorizedFetch(`/api/data/devices/${encodeURIComponent(deviceId)}/stop`, {
    method: 'PATCH',
    body: JSON.stringify({ stopped }),
  });
  await parseJsonOrThrow(resp);
}

export async function deleteDevice(_uid: string, deviceId: string): Promise<void> {
  const resp = await authorizedFetch(`/api/data/devices/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow(resp);
}

export async function listActionLogs(_uid: string): Promise<ActionLog[]> {
  const resp = await authorizedFetch('/api/data/action-logs');
  const data = await parseJsonOrThrow<{ items: ActionLog[] }>(resp);
  return data.items;
}

export async function createActionLog(
  _uid: string,
  log: Omit<ActionLog, 'id' | 'uid' | 'createdAt'>
): Promise<ActionLog> {
  const resp = await authorizedFetch('/api/data/action-logs', {
    method: 'POST',
    body: JSON.stringify(log),
  });
  const data = await parseJsonOrThrow<{ log: ActionLog }>(resp);
  return data.log;
}

export async function updateActionLogStatus(
  _uid: string,
  actionId: string,
  approved: boolean,
  status: ActionLog['status'],
  details?: string
): Promise<void> {
  const resp = await authorizedFetch(`/api/data/action-logs/${encodeURIComponent(actionId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ approved, status, details }),
  });
  await parseJsonOrThrow(resp);
}
