import { findModelSpec } from '../ai/catalog';
import type {
  AIConnectionMetadata,
  AIMode,
  ProviderModelSpec,
  RequestCategory,
} from '../types/domain';

export interface RouteRequestInput {
  prompt: string;
  mode: AIMode;
  manualProvider?: string;
  manualModelId?: string;
  hasImage: boolean;
  hasDocument: boolean;
  isVoice?: boolean;
  requiresTools?: boolean;
  preferLowCost?: boolean;
  connections: AIConnectionMetadata[];
}

export interface RouteCandidate {
  connectionId: string;
  provider: AIConnectionMetadata['provider'];
  model: ProviderModelSpec;
  score: number;
  reasonUz: string;
}

export interface RouteDecision {
  ok: boolean;
  category: RequestCategory;
  primary?: RouteCandidate;
  fallbacks: RouteCandidate[];
  errorUz?: string;
}

const CATEGORY_LABELS_UZ: Record<RequestCategory, string> = {
  general: 'Umumiy suhbat',
  coding: 'Dasturlash va kod',
  reasoning: 'Chuqur mantiqiy tahlil',
  image_analysis: 'Tasvir va ekran tahlili',
  document_analysis: 'Hujjat tahlili',
  translation: 'Tarjima',
  voice: 'Ovozli muloqot',
  tool_execution: 'Vositalar bilan ishlash',
};

export function classifyRequestCategory(input: {
  prompt: string;
  hasImage: boolean;
  hasDocument: boolean;
  isVoice?: boolean;
  requiresTools?: boolean;
}): RequestCategory {
  if (input.hasImage) return 'image_analysis';
  if (input.hasDocument) return 'document_analysis';
  if (input.isVoice) return 'voice';
  if (input.requiresTools) return 'tool_execution';

  const text = input.prompt.toLowerCase();

  const codingHints = [
    'code', 'typescript', 'javascript', 'python', 'kotlin', 'react', 'sql',
    'bug', 'error', 'function', 'api', 'css', 'html', 'kod', 'dastur', 'xato',
    'skript', 'algoritm', 'firebase', 'firestore',
  ];
  if (codingHints.some((k) => text.includes(k))) return 'coding';

  const translationHints = [
    'translate', 'tarjima', 'inglizcha', 'ruscha', 'uzbek', "o'zbekcha",
    'переведи', 'tarjima qil',
  ];
  if (translationHints.some((k) => text.includes(k))) return 'translation';

  const reasoningHints = [
    'why', 'analyze', 'compare', 'architecture', 'proof', 'strategy', 'plan',
    'tahlil', 'solishtir', 'arxitektura', 'reja', 'mantiq', 'sabab', 'matematik',
  ];
  if (reasoningHints.some((k) => text.includes(k)) || text.length > 600) {
    return 'reasoning';
  }

  return 'general';
}

export function selectAIRoute(input: RouteRequestInput): RouteDecision {
  const category = classifyRequestCategory(input);
  const activeConnections = input.connections.filter(
    (c) => c.enabled && c.status === 'connected' && c.selectedModels.length > 0
  );

  if (activeConnections.length === 0) {
    return {
      ok: false,
      category,
      fallbacks: [],
      errorUz:
        "Faol va ulangan AI provayderi topilmadi. Iltimos, 'AI ulash' bo'limiga o'tib kamida bitta provayder (masalan, Google Gemini, OpenAI, Claude, DeepSeek, Mistral yoki OpenRouter) API tokenini ulang va sinab ko'ring.",
    };
  }

  // Manual mode check
  if (input.mode === 'MANUAL' && input.manualModelId) {
    const matchingConn = activeConnections.find(
      (c) =>
        (!input.manualProvider || c.provider === input.manualProvider) &&
        (c.selectedModels.includes(input.manualModelId!) || c.defaultModel === input.manualModelId)
    );

    if (!matchingConn) {
      return {
        ok: false,
        category,
        fallbacks: [],
        errorUz: `Tanlangan model (${input.manualModelId}) uchun faol ulangan provayder topilmadi. 'AI ulash' bo'limidan provayderni ulang yoki AUTO rejimini yoqing.`,
      };
    }

    const spec = findModelSpec(matchingConn.provider, input.manualModelId);
    if (input.hasImage && !spec.supportsVision) {
      return {
        ok: false,
        category,
        fallbacks: [],
        errorUz: `Tanlangan model (${spec.displayName}) tasvir tahlilini qo'llab-quvvatlamaydi. Tasvir yuborish uchun vision qo'llaydigan modelni tanlang yoki AUTO rejimidan foydalaning.`,
      };
    }

    const primary: RouteCandidate = {
      connectionId: matchingConn.id,
      provider: matchingConn.provider,
      model: spec,
      score: 100,
      reasonUz: `Qo'lda tanlangan model: ${spec.displayName}`,
    };

    const fallbacks = buildCandidates(activeConnections, category, input)
      .filter((c) => !(c.connectionId === primary.connectionId && c.model.id === primary.model.id));

    return { ok: true, category, primary, fallbacks };
  }

  // AUTO mode scoring
  const candidates = buildCandidates(activeConnections, category, input);
  if (candidates.length === 0) {
    return {
      ok: false,
      category,
      fallbacks: [],
      errorUz: input.hasImage
        ? "Tasvir tahlili uchun ulangan modellarning hech biri vision imkoniyatini qo'llab-quvvatlamaydi. OpenAI GPT-4o/4.1, Google Gemini yoki Anthropic Claude tokenini ulang."
        : "So'rov turiga mos keluvchi ulangan model topilmadi. 'AI ulash' bo'limida modellarni tekshiring.",
    };
  }

  const [primary, ...fallbacks] = candidates;
  return {
    ok: true,
    category,
    primary,
    fallbacks,
  };
}

function buildCandidates(
  connections: AIConnectionMetadata[],
  category: RequestCategory,
  input: RouteRequestInput
): RouteCandidate[] {
  const results: RouteCandidate[] = [];

  for (const conn of connections) {
    const modelIds = Array.from(new Set([conn.defaultModel, ...conn.selectedModels]));
    for (const modelId of modelIds) {
      const spec = findModelSpec(conn.provider, modelId);

      // Hard capability gates
      if (input.hasImage && !spec.supportsVision) continue;
      if (input.requiresTools && !spec.supportsTools) continue;

      let score = 50;

      // Capability match
      if (spec.strengths.includes(category)) {
        score += 30;
      }

      // Context window match for documents / long prompts
      if ((input.hasDocument || input.prompt.length > 4000) && spec.contextWindow >= 200000) {
        score += 18;
      }

      // Default model preference
      if (modelId === conn.defaultModel) {
        score += 8;
      }

      // Latency vs depth fit
      if ((category === 'general' || category === 'translation') && spec.latencyTier === 'fast') {
        score += 12;
      }
      if ((category === 'reasoning' || category === 'coding') && spec.latencyTier === 'deep') {
        score += 12;
      }

      // Cost efficiency
      const avgCost = (spec.inputCostPer1M + spec.outputCostPer1M) / 2;
      if (input.preferLowCost) {
        score += Math.max(0, 15 - avgCost * 2);
      } else {
        score += Math.max(0, 6 - avgCost * 0.4);
      }

      const categoryLabel = CATEGORY_LABELS_UZ[category];
      const reasonUz = `AUTO (${categoryLabel}): ${spec.displayName} · kontekst ${Math.round(
        spec.contextWindow / 1000
      )}K`;

      results.push({
        connectionId: conn.id,
        provider: conn.provider,
        model: spec,
        score,
        reasonUz,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
