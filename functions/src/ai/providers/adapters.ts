import { GoogleGenAI, Modality } from '@google/genai';

export type ProviderId = 'openai' | 'gemini' | 'anthropic' | 'deepseek' | 'mistral' | 'openrouter';

export async function testProviderKey(
  provider: ProviderId,
  apiKey: string
): Promise<{ ok: boolean; models: string[]; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    if (provider === 'gemini') {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        { signal: controller.signal }
      );
      if (!resp.ok) return { ok: false, models: [], error: `HTTP ${resp.status}` };
      const json = (await resp.json()) as { models?: Array<{ name: string }> };
      return {
        ok: true,
        models: (json.models ?? []).map((m) => m.name.replace(/^models\//, '')).slice(0, 15),
      };
    }

    if (provider === 'anthropic') {
      const resp = await fetch('https://api.anthropic.com/v1/models', {
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        signal: controller.signal,
      });
      if (!resp.ok) return { ok: false, models: [], error: `HTTP ${resp.status}` };
      const json = (await resp.json()) as { data?: Array<{ id: string }> };
      return { ok: true, models: (json.data ?? []).map((m) => m.id).slice(0, 15) };
    }

    const urlMap: Record<'openai' | 'deepseek' | 'mistral' | 'openrouter', string> = {
      openai: 'https://api.openai.com/v1/models',
      deepseek: 'https://api.deepseek.com/models',
      mistral: 'https://api.mistral.ai/v1/models',
      openrouter: 'https://openrouter.ai/api/v1/models',
    };
    const resp = await fetch(urlMap[provider], {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!resp.ok) return { ok: false, models: [], error: `HTTP ${resp.status}` };
    const json = (await resp.json()) as { data?: Array<{ id: string }> };
    return { ok: true, models: (json.data ?? []).map((m) => m.id).slice(0, 15) };
  } catch (err) {
    return { ok: false, models: [], error: err instanceof Error ? err.message : 'Network error' };
  } finally {
    clearTimeout(timer);
  }
}

export async function generateWithProvider(params: {
  provider: ProviderId;
  apiKey: string;
  modelId: string;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
}): Promise<{ text: string; promptTokens: number; completionTokens: number; usageSource: 'provider_reported' | 'estimated' }> {
  const { provider, apiKey, modelId, systemPrompt, messages } = params;

  if (provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey });
    const resp = await ai.models.generateContent({
      model: modelId,
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      config: { systemInstruction: systemPrompt },
    });
    const text = resp.text ?? '';
    const meta = resp.usageMetadata;
    const promptTokens = meta?.promptTokenCount ?? Math.ceil(systemPrompt.length / 4);
    const completionTokens = meta?.candidatesTokenCount ?? Math.ceil(text.length / 4);
    return {
      text,
      promptTokens,
      completionTokens,
      usageSource: meta?.promptTokenCount ? 'provider_reported' : 'estimated',
    };
  }

  if (provider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: modelId,
        max_tokens: 4096,
        system: systemPrompt,
        messages: messages.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
      }),
    });
    const data = (await resp.json()) as {
      content?: Array<{ text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    if (!resp.ok) throw new Error(`Anthropic HTTP ${resp.status}`);
    const text = data.content?.map((c) => c.text || '').join('') || '';
    return {
      text,
      promptTokens: data.usage?.input_tokens ?? 0,
      completionTokens: data.usage?.output_tokens ?? 0,
      usageSource: data.usage ? 'provider_reported' : 'estimated',
    };
  }

  const urls: Record<'openai' | 'deepseek' | 'mistral' | 'openrouter', string> = {
    openai: 'https://api.openai.com/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/chat/completions',
    mistral: 'https://api.mistral.ai/v1/chat/completions',
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  };
  const resp = await fetch(urls[provider], {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelId,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
    }),
  });
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  if (!resp.ok) throw new Error(`${provider} HTTP ${resp.status}`);
  const text = data.choices?.[0]?.message?.content || '';
  return {
    text,
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
    usageSource: data.usage ? 'provider_reported' : 'estimated',
  };
}

export async function synthesizeGeminiSpeech(apiKey: string, text: string) {
  const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
  const resp = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: text.slice(0, 2000),
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
    },
  });
  return resp.candidates?.[0]?.content?.parts?.[0];
}
