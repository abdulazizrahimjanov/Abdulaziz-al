import { GoogleGenAI, Modality } from '@google/genai';
import { AI_PROVIDERS, findModelSpec } from '../src/ai/catalog';
import type { AIProviderId, ChatAttachment } from '../src/types/domain';

export interface NormalizedMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ProviderTestResult {
  ok: boolean;
  models: string[];
  latencyMs: number;
  error?: string;
}

export interface StreamChatResult {
  fullText: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  usageSource: 'provider_reported' | 'estimated';
}

const REQUEST_TIMEOUT_MS = 45_000;

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function computeEstimatedCost(
  provider: AIProviderId,
  modelId: string,
  promptTokens: number,
  completionTokens: number
): number {
  const spec = findModelSpec(provider, modelId);
  const inCost = (promptTokens / 1_000_000) * spec.inputCostPer1M;
  const outCost = (completionTokens / 1_000_000) * spec.outputCostPer1M;
  return Number((inCost + outCost).toFixed(6));
}

function createGeminiClient(apiKey: string, apiVersion?: string) {
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function testProviderConnection(
  provider: AIProviderId,
  apiKey: string
): Promise<ProviderTestResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    if (provider === 'gemini') {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        { signal: controller.signal }
      );
      const data = (await resp.json()) as {
        models?: Array<{ name: string }>;
        error?: { message?: string };
      };
      if (!resp.ok) {
        return {
          ok: false,
          models: [],
          latencyMs: Date.now() - started,
          error: data.error?.message || `Gemini API xatosi (${resp.status})`,
        };
      }
      const listed = (data.models ?? [])
        .map((m) => m.name.replace(/^models\//, ''))
        .filter((id) => id.includes('gemini'));
      const defaults = AI_PROVIDERS.gemini.defaultModels.map((m) => m.id);
      const merged = Array.from(new Set([...defaults, ...listed])).slice(0, 20);
      return {
        ok: true,
        models: merged,
        latencyMs: Date.now() - started,
      };
    }

    if (provider === 'anthropic') {
      const resp = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: controller.signal,
      });
      const data = (await resp.json()) as {
        data?: Array<{ id: string }>;
        error?: { message?: string };
      };
      if (!resp.ok) {
        return {
          ok: false,
          models: [],
          latencyMs: Date.now() - started,
          error: data.error?.message || `Anthropic API xatosi (${resp.status})`,
        };
      }
      const listed = (data.data ?? []).map((m) => m.id);
      const defaults = AI_PROVIDERS.anthropic.defaultModels.map((m) => m.id);
      return {
        ok: true,
        models: Array.from(new Set([...listed, ...defaults])).slice(0, 20),
        latencyMs: Date.now() - started,
      };
    }

    const endpointMap: Record<'openai' | 'deepseek' | 'mistral' | 'openrouter', string> = {
      openai: 'https://api.openai.com/v1/models',
      deepseek: 'https://api.deepseek.com/models',
      mistral: 'https://api.mistral.ai/v1/models',
      openrouter: 'https://openrouter.ai/api/v1/models',
    };

    const url = endpointMap[provider];
    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
    });
    const data = (await resp.json()) as {
      data?: Array<{ id: string }>;
      error?: { message?: string };
      message?: string;
    };

    if (!resp.ok) {
      return {
        ok: false,
        models: [],
        latencyMs: Date.now() - started,
        error: data.error?.message || data.message || `${provider} API xatosi (${resp.status})`,
      };
    }

    const listed = (data.data ?? []).map((m) => m.id).slice(0, 15);
    const defaults = AI_PROVIDERS[provider].defaultModels.map((m) => m.id);
    const merged = Array.from(new Set([...defaults, ...listed])).slice(0, 20);

    return {
      ok: true,
      models: merged,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'Tarmoq ulanishida xato yuz berdi.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function streamProviderChat(params: {
  provider: AIProviderId;
  apiKey: string;
  modelId: string;
  systemPrompt: string;
  messages: NormalizedMessage[];
  attachments: ChatAttachment[];
  signal: AbortSignal;
  onToken: (chunk: string) => void;
}): Promise<StreamChatResult> {
  const { provider, apiKey, modelId, systemPrompt, messages, attachments, signal, onToken } = params;

  const combinedInputText =
    systemPrompt + '\n' + messages.map((m) => m.content).join('\n');

  const timeoutController = new AbortController();
  const timeout = setTimeout(() => timeoutController.abort(), REQUEST_TIMEOUT_MS);
  const mergedSignal = AbortSignal.any([signal, timeoutController.signal]);

  try {
    if (provider === 'gemini') {
      const ai = createGeminiClient(apiKey);
      const historyParts = messages.slice(0, -1).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));
      const lastMsg = messages[messages.length - 1];
      const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      for (const att of attachments) {
        if (att.base64Data && (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf')) {
          userParts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.base64Data,
            },
          });
        } else if (att.textContent) {
          userParts.push({
            text: `[Fayl: ${att.name}]\n${att.textContent.slice(0, 18000)}`,
          });
        }
      }
      userParts.push({ text: lastMsg?.content ?? '' });

      const responseStream = await ai.models.generateContentStream({
        model: modelId,
        contents: [...historyParts, { role: 'user', parts: userParts }],
        config: {
          systemInstruction: systemPrompt,
        },
      });

      let fullText = '';
      let promptTokens = 0;
      let completionTokens = 0;
      let hasReportedUsage = false;

      for await (const chunk of responseStream) {
        if (mergedSignal.aborted) break;
        const delta = chunk.text ?? '';
        if (delta) {
          fullText += delta;
          onToken(delta);
        }
        const meta = chunk.usageMetadata;
        if (meta && (meta.promptTokenCount || meta.candidatesTokenCount)) {
          promptTokens = meta.promptTokenCount ?? promptTokens;
          completionTokens = meta.candidatesTokenCount ?? completionTokens;
          hasReportedUsage = true;
        }
      }

      if (!hasReportedUsage) {
        promptTokens = estimateTokens(combinedInputText);
        completionTokens = estimateTokens(fullText);
      }
      const totalTokens = promptTokens + completionTokens;
      return {
        fullText,
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCostUsd: computeEstimatedCost(provider, modelId, promptTokens, completionTokens),
        usageSource: hasReportedUsage ? 'provider_reported' : 'estimated',
      };
    }

    if (provider === 'anthropic') {
      const lastMsg = messages[messages.length - 1];
      const anthropicMessages = messages.map((m, idx) => {
        if (idx === messages.length - 1 && m.role === 'user' && attachments.length > 0) {
          const blocks: Array<Record<string, unknown>> = [];
          for (const att of attachments) {
            if (att.base64Data && att.mimeType.startsWith('image/')) {
              blocks.push({
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: att.mimeType,
                  data: att.base64Data,
                },
              });
            } else if (att.textContent) {
              blocks.push({
                type: 'text',
                text: `[Fayl: ${att.name}]\n${att.textContent.slice(0, 18000)}`,
              });
            }
          }
          blocks.push({ type: 'text', text: m.content });
          return { role: 'user', content: blocks };
        }
        return {
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        };
      });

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
          messages: anthropicMessages,
          stream: true,
        }),
        signal: mergedSignal,
      });

      if (!resp.ok || !resp.body) {
        const errBody = await resp.text();
        throw new Error(`Anthropic xatosi (${resp.status}): ${errBody.slice(0, 240)}`);
      }

      let fullText = '';
      let promptTokens = 0;
      let completionTokens = 0;
      let hasReportedUsage = false;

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
          const payload = line.slice(6).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const evt = JSON.parse(payload) as {
              type?: string;
              delta?: { type?: string; text?: string };
              message?: { usage?: { input_tokens?: number } };
              usage?: { output_tokens?: number };
            };
            if (evt.type === 'message_start' && evt.message?.usage?.input_tokens) {
              promptTokens = evt.message.usage.input_tokens;
              hasReportedUsage = true;
            }
            if (evt.type === 'content_block_delta' && evt.delta?.text) {
              fullText += evt.delta.text;
              onToken(evt.delta.text);
            }
            if (evt.type === 'message_delta' && evt.usage?.output_tokens) {
              completionTokens = evt.usage.output_tokens;
              hasReportedUsage = true;
            }
          } catch {
            // ignore non-json SSE comments
          }
        }
      }

      if (!hasReportedUsage) {
        promptTokens = estimateTokens(combinedInputText + (lastMsg?.content ?? ''));
        completionTokens = estimateTokens(fullText);
      }

      const totalTokens = promptTokens + completionTokens;
      return {
        fullText,
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCostUsd: computeEstimatedCost(provider, modelId, promptTokens, completionTokens),
        usageSource: hasReportedUsage ? 'provider_reported' : 'estimated',
      };
    }

    // OpenAI-compatible streaming (OpenAI, DeepSeek, Mistral, OpenRouter)
    const baseUrls: Record<'openai' | 'deepseek' | 'mistral' | 'openrouter', string> = {
      openai: 'https://api.openai.com/v1/chat/completions',
      deepseek: 'https://api.deepseek.com/chat/completions',
      mistral: 'https://api.mistral.ai/v1/chat/completions',
      openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    };

    const formattedMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.map((m, idx) => {
        if (idx === messages.length - 1 && m.role === 'user' && attachments.length > 0) {
          const parts: Array<Record<string, unknown>> = [];
          for (const att of attachments) {
            if (att.base64Data && att.mimeType.startsWith('image/')) {
              parts.push({
                type: 'image_url',
                image_url: { url: `data:${att.mimeType};base64,${att.base64Data}` },
              });
            } else if (att.textContent) {
              parts.push({
                type: 'text',
                text: `[Fayl: ${att.name}]\n${att.textContent.slice(0, 18000)}`,
              });
            }
          }
          parts.push({ type: 'text', text: m.content });
          return { role: 'user', content: parts };
        }
        return { role: m.role, content: m.content };
      }),
    ];

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === 'openrouter') {
      headers['HTTP-Referer'] = process.env.APP_URL || 'https://abdulaziz-ai.local';
      headers['X-Title'] = 'ABDULAZIZ AI';
    }

    const bodyPayload: Record<string, unknown> = {
      model: modelId,
      messages: formattedMessages,
      stream: true,
    };
    if (provider === 'openai' || provider === 'openrouter') {
      bodyPayload.stream_options = { include_usage: true };
    }

    const resp = await fetch(baseUrls[provider], {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
      signal: mergedSignal,
    });

    if (!resp.ok || !resp.body) {
      const errBody = await resp.text();
      throw new Error(`${provider} xatosi (${resp.status}): ${errBody.slice(0, 240)}`);
    }

    let fullText = '';
    let promptTokens = 0;
    let completionTokens = 0;
    let hasReportedUsage = false;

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
        const payload = line.slice(6).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            onToken(delta);
          }
          if (parsed.usage) {
            promptTokens = parsed.usage.prompt_tokens ?? promptTokens;
            completionTokens = parsed.usage.completion_tokens ?? completionTokens;
            hasReportedUsage = true;
          }
        } catch {
          // skip malformed sse chunk
        }
      }
    }

    if (!hasReportedUsage) {
      promptTokens = estimateTokens(combinedInputText);
      completionTokens = estimateTokens(fullText);
    }

    const totalTokens = promptTokens + completionTokens;
    return {
      fullText,
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd: computeEstimatedCost(provider, modelId, promptTokens, completionTokens),
      usageSource: hasReportedUsage ? 'provider_reported' : 'estimated',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function transcribeAudioWithProvider(params: {
  provider: 'gemini' | 'openai';
  apiKey: string;
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<{ text: string; modelId: string }> {
  const { provider, apiKey, buffer, mimeType, fileName } = params;

  if (provider === 'gemini') {
    const ai = createGeminiClient(apiKey);
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'audio/webm',
              data: buffer.toString('base64'),
            },
          },
          {
            text: "Ushbu audiodagi nutqni aniq transkripsiya qiling. Agar o'zbek tilida bo'lsa, o'zbekcha imloda yozing.",
          },
        ],
      },
    });
    return { text: (response.text ?? '').trim(), modelId: 'gemini-3.5-transcribe' };
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(buffer)], { type: mimeType || 'audio/webm' });
  form.append('file', blob, fileName || 'audio.webm');
  form.append('model', 'whisper-1');

  const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  const data = (await resp.json()) as { text?: string; error?: { message?: string } };
  if (!resp.ok) {
    throw new Error(data.error?.message || `OpenAI Whisper xatosi (${resp.status})`);
  }
  return { text: (data.text ?? '').trim(), modelId: 'whisper-1' };
}

export async function synthesizeSpeechWithProvider(params: {
  provider: 'gemini' | 'openai';
  apiKey: string;
  text: string;
  voice?: string;
}): Promise<{ audioBase64: string; mimeType: string; modelId: string }> {
  const { provider, apiKey, text, voice } = params;

  if (provider === 'gemini') {
    const ai = createGeminiClient(apiKey, 'v1beta');
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: text.slice(0, 2000),
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voice || 'Kore',
            },
          },
        },
      },
    });
    const part = response.candidates?.[0]?.content?.parts?.[0];
    const inline = (part as { inlineData?: { data?: string; mimeType?: string } } | undefined)?.inlineData;
    if (!inline?.data) {
      throw new Error('Gemini TTS audio qaytarmadi.');
    }
    return {
      audioBase64: inline.data,
      mimeType: inline.mimeType || 'audio/wav',
      modelId: 'gemini-3.8-flash-lite-tts',
    };
  }

  const resp = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini-tts',
      input: text.slice(0, 2000),
      voice: voice || 'alloy',
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenAI TTS xatosi (${resp.status}): ${errText.slice(0, 200)}`);
  }
  const arrayBuf = await resp.arrayBuffer();
  return {
    audioBase64: Buffer.from(arrayBuf).toString('base64'),
    mimeType: 'audio/mpeg',
    modelId: 'gpt-4o-mini-tts',
  };
}

export async function embedTextsWithProvider(params: {
  provider: 'gemini' | 'openai';
  apiKey: string;
  texts: string[];
}): Promise<number[][]> {
  const { provider, apiKey, texts } = params;
  if (texts.length === 0) return [];

  if (provider === 'gemini') {
    const ai = createGeminiClient(apiKey);
    const vectors: number[][] = [];
    for (const t of texts) {
      const res = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: t,
      });
      vectors.push(res.embeddings?.[0]?.values ?? []);
    }
    return vectors;
  }

  const resp = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'text-embedding-3-small',
      input: texts,
    }),
  });
  const data = (await resp.json()) as {
    data?: Array<{ embedding: number[] }>;
    error?: { message?: string };
  };
  if (!resp.ok || !data.data) {
    throw new Error(data.error?.message || `OpenAI Embeddings xatosi (${resp.status})`);
  }
  return data.data.map((d) => d.embedding);
}
