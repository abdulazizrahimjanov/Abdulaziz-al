import { authorizedFetch } from '../services/apiClient';
import type { MemoryItem } from '../types/domain';

const SENSITIVE_MEMORY_PATTERN =
  /(sk-[a-zA-Z0-9]{12,}|AIza[0-9A-Za-z\-_]{20,}|ghp_[a-zA-Z0-9]{20,}|parol\s*:|password\s*:|secret\s*:)/i;

export function containsSensitiveSecret(text: string): boolean {
  return SENSITIVE_MEMORY_PATTERN.test(text);
}

export async function searchMemoriesHybrid(
  queryText: string,
  memories: MemoryItem[]
): Promise<{
  mode: 'embeddings' | 'keyword';
  provider?: string;
  results: Array<{ id: string; title: string; content: string; category: string; score: number }>;
}> {
  const enabled = memories.filter((m) => m.enabled);
  if (enabled.length === 0 || !queryText.trim()) {
    return { mode: 'keyword', results: [] };
  }

  const resp = await authorizedFetch('/api/memory/search', {
    method: 'POST',
    body: JSON.stringify({
      query: queryText,
      memories: enabled.map((m) => ({
        id: m.id,
        title: m.title,
        content: m.content,
        category: m.category,
      })),
    }),
  });

  if (!resp.ok) {
    throw new Error('Xotira qidiruvida xatolik yuz berdi.');
  }
  return resp.json();
}
