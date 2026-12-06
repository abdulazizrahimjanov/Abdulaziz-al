import { authorizedFetch } from '../services/apiClient';
import type { AIConnectionMetadata, ScreenActionPlan } from '../types/domain';

export interface ScreenAnalysisResponse {
  ok: boolean;
  provider: string;
  modelId: string;
  screenSummaryUz: string;
  visibleElements: string[];
  plan: ScreenActionPlan;
}

export async function analyzeScreenWithAI(params: {
  instruction: string;
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  connections: AIConnectionMetadata[];
}): Promise<ScreenAnalysisResponse> {
  const resp = await authorizedFetch('/api/screen/analyze', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = (await resp.json()) as ScreenAnalysisResponse & { error?: string };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || "Ekran tasvirini tahlil qilib bo'lmadi.");
  }
  return data;
}
