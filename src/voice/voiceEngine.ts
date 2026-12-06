import { authorizedFetch } from '../services/apiClient';

export function isWebSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function isWebSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakWithBrowserTTS(
  text: string,
  lang = 'uz-UZ',
  onEnd?: () => void
): boolean {
  if (!isWebSpeechSynthesisSupported()) return false;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = 1.0;
  if (onEnd) utter.onend = onEnd;
  window.speechSynthesis.speak(utter);
  return true;
}

export function stopBrowserTTS(): void {
  if (isWebSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

export async function transcribeAudioOnServer(audioBlob: Blob): Promise<{
  text: string;
  provider: string;
  modelId: string;
}> {
  const formData = new FormData();
  formData.append('audio', audioBlob, 'recording.webm');
  const resp = await authorizedFetch('/api/voice/transcribe', {
    method: 'POST',
    body: formData,
  });
  const data = (await resp.json()) as {
    text?: string;
    provider?: string;
    modelId?: string;
    error?: string;
  };
  if (!resp.ok || !data.text) {
    throw new Error(data.error || 'Ovozni matnga aylantirib bo‘lmadi.');
  }
  return {
    text: data.text,
    provider: data.provider || 'unknown',
    modelId: data.modelId || 'unknown',
  };
}

export async function synthesizeSpeechOnServer(
  text: string,
  preferredProvider?: 'openai' | 'gemini',
  voice?: string
): Promise<{ audioUrl: string; provider: string; modelId: string }> {
  const resp = await authorizedFetch('/api/voice/tts', {
    method: 'POST',
    body: JSON.stringify({ text, preferredProvider, voice }),
  });
  const data = (await resp.json()) as {
    audioBase64?: string;
    mimeType?: string;
    provider?: string;
    modelId?: string;
    error?: string;
  };
  if (!resp.ok || !data.audioBase64) {
    throw new Error(data.error || 'Ovoz sintezi amalga oshmadi.');
  }
  const binary = atob(data.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: data.mimeType || 'audio/mpeg' });
  return {
    audioUrl: URL.createObjectURL(blob),
    provider: data.provider || 'unknown',
    modelId: data.modelId || 'unknown',
  };
}
