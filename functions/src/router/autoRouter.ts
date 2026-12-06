import type { ProviderId } from '../ai/providers/adapters';

export interface ActiveConn {
  id: string;
  provider: ProviderId;
  defaultModel: string;
  selectedModels: string[];
}

export function routeAutoModel(prompt: string, connections: ActiveConn[]): {
  connectionId: string;
  provider: ProviderId;
  modelId: string;
} | null {
  if (connections.length === 0) return null;
  const lower = prompt.toLowerCase();
  const isCoding = ['code', 'typescript', 'python', 'kotlin', 'kod', 'dastur'].some((k) =>
    lower.includes(k)
  );
  const preferredOrder: ProviderId[] = isCoding
    ? ['anthropic', 'openai', 'gemini', 'deepseek', 'mistral', 'openrouter']
    : ['gemini', 'openai', 'anthropic', 'deepseek', 'mistral', 'openrouter'];

  for (const prov of preferredOrder) {
    const found = connections.find((c) => c.provider === prov);
    if (found) {
      return {
        connectionId: found.id,
        provider: found.provider,
        modelId: found.defaultModel || found.selectedModels[0],
      };
    }
  }
  const first = connections[0];
  return {
    connectionId: first.id,
    provider: first.provider,
    modelId: first.defaultModel || first.selectedModels[0],
  };
}
