import { authorizedFetch } from '../services/apiClient';
import type { AIConnectionMetadata, ChatAttachment } from '../types/domain';

export interface StreamCallbacks {
  onRoute?: (meta: {
    provider: string;
    modelId: string;
    displayName: string;
    reasonUz: string;
    isFallback: boolean;
  }) => void;
  onToken: (chunk: string) => void;
  onDone: (meta: {
    provider: string;
    modelId: string;
    latencyMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    usageSource: 'provider_reported' | 'estimated';
  }) => void;
  onError: (errMsg: string) => void;
}

export async function streamChatWithServer(params: {
  mode: 'AUTO' | 'MANUAL';
  manualProvider?: string;
  manualModelId?: string;
  connections: AIConnectionMetadata[];
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  attachments?: ChatAttachment[];
  memories?: Array<{ title: string; content: string }>;
  signal: AbortSignal;
  callbacks: StreamCallbacks;
}): Promise<void> {
  const resp = await authorizedFetch('/api/chat/stream', {
    method: 'POST',
    signal: params.signal,
    body: JSON.stringify({
      mode: params.mode,
      manualProvider: params.manualProvider,
      manualModelId: params.manualModelId,
      connections: params.connections,
      messages: params.messages,
      attachments: params.attachments ?? [],
      memories: params.memories ?? [],
    }),
  });

  if (!resp.ok || !resp.body) {
    let message = "AI so'rovini yuborishda xatolik.";
    try {
      const json = (await resp.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      // ignore
    }
    params.callbacks.onError(message);
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const raw = line.slice(6).trim();
      if (!raw) continue;
      try {
        const evt = JSON.parse(raw) as Record<string, unknown>;
        if (evt.type === 'route') {
          params.callbacks.onRoute?.({
            provider: String(evt.provider),
            modelId: String(evt.modelId),
            displayName: String(evt.displayName),
            reasonUz: String(evt.reasonUz),
            isFallback: Boolean(evt.isFallback),
          });
        } else if (evt.type === 'token') {
          params.callbacks.onToken(String(evt.text || ''));
        } else if (evt.type === 'done') {
          params.callbacks.onDone({
            provider: String(evt.provider),
            modelId: String(evt.modelId),
            latencyMs: Number(evt.latencyMs || 0),
            promptTokens: Number(evt.promptTokens || 0),
            completionTokens: Number(evt.completionTokens || 0),
            totalTokens: Number(evt.totalTokens || 0),
            estimatedCostUsd: Number(evt.estimatedCostUsd || 0),
            usageSource:
              evt.usageSource === 'provider_reported' ? 'provider_reported' : 'estimated',
          });
        } else if (evt.type === 'error') {
          params.callbacks.onError(String(evt.error || 'Nomaʼlum xato'));
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
