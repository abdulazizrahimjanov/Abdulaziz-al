import React, { useRef, useState } from 'react';
import { Mic, MicOff, Square, Volume2, VolumeX } from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { streamChatWithServer } from '../files/fileAnalyzer';
import type { AIConnectionMetadata } from '../types/domain';
import {
  isWebSpeechRecognitionSupported,
  speakWithBrowserTTS,
  stopBrowserTTS,
  synthesizeSpeechOnServer,
  transcribeAudioOnServer,
} from '../voice/voiceEngine';

interface VoicePageProps {
  connections: AIConnectionMetadata[];
}

export const VoicePage: React.FC<VoicePageProps> = ({ connections }) => {
  const { userSettings, updateSettings } = useAuth();
  const [listening, setListening] = useState(false);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ttsProvider, setTtsProvider] = useState<'browser' | 'openai' | 'gemini'>('browser');
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const askAIWithVoice = async (spokenText: string) => {
    if (!spokenText.trim()) return;
    setError('');
    setReply('');
    const controller = new AbortController();
    abortRef.current = controller;

    let finalReply = '';
    await streamChatWithServer({
      mode: 'AUTO',
      connections,
      messages: [{ role: 'user', content: spokenText.trim() }],
      signal: controller.signal,
      callbacks: {
        onToken: (chunk) => {
          finalReply += chunk;
          setReply(finalReply);
        },
        onDone: async () => {
          if (!muted && finalReply.trim()) {
            await playSpeech(finalReply);
          }
        },
        onError: (err) => setError(err),
      },
    });
  };

  const playSpeech = async (text: string) => {
    if (muted) return;
    setSpeaking(true);
    setError('');

    if (ttsProvider === 'browser') {
      const ok = speakWithBrowserTTS(text.slice(0, 900), 'uz-UZ', () => setSpeaking(false));
      if (!ok) {
        setSpeaking(false);
        setError("Brauzer ovoz sintezi mavjud emas.");
      }
      return;
    }

    try {
      const res = await synthesizeSpeechOnServer(text.slice(0, 900), ttsProvider);
      const audio = new Audio(res.audioUrl);
      audioPlayerRef.current = audio;
      audio.onended = () => setSpeaking(false);
      await audio.play();
    } catch (err) {
      setSpeaking(false);
      setError(err instanceof Error ? err.message : 'TTS xatosi.');
    }
  };

  const handleStopSpeaking = () => {
    stopBrowserTTS();
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
    }
    abortRef.current?.abort();
    setSpeaking(false);
  };

  const handleWebSpeech = () => {
    if (!isWebSpeechRecognitionSupported()) {
      setError("Brauzeringiz jonli nutqni tanishni qo'llab-quvvatlamaydi. Pastdagi audio yozib yuborish tugmasidan foydalaning.");
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'uz-UZ';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript || '';
      setTranscript(text);
      void askAIWithVoice(text);
    };
    rec.onerror = () => {
      setListening(false);
      setError("Mikrofon ruxsati berilmagan yoki nutq aniqlanmadi.");
    };
    rec.onend = () => setListening(false);
    setError('');
    setListening(true);
    rec.start();
  };

  const handleServerAudioRecord = async () => {
    if (recordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingAudio(false);
      return;
    }
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        try {
          const out = await transcribeAudioOnServer(blob);
          setTranscript(out.text);
          await askAIWithVoice(out.text);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Transkripsiya xatosi.');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingAudio(true);
    } catch {
      setError("Mikrofondan foydalanish uchun ruxsat bering.");
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 flex flex-col items-center justify-between gap-6">
          <div className="w-full flex items-center justify-between text-xs text-slate-500">
            <span>{listening || recordingAudio ? 'Tinglanmoqda' : speaking ? 'Gapirmoqda' : 'Tayyor'}</span>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300"
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-500" /> : <Volume2 className="w-4 h-4" />}
              <span>{muted ? 'Ovozsiz' : 'Ovoz yoqilgan'}</span>
            </button>
          </div>

          <motion.div
            animate={{
              scale: listening || recordingAudio || speaking ? [1, 1.04, 1] : 1,
            }}
            transition={{
              repeat: listening || recordingAudio || speaking ? Infinity : 0,
              duration: 1.6,
            }}
            className="w-48 h-48 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0B0F1A] flex items-center justify-center"
          >
            {!imgFailed ? (
              <img
                src="/src/assets/images/voice_orb_visual_1796575124803.jpg"
                alt="Ovozli yordamchi"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Mic className="w-14 h-14 text-blue-500" />
            )}
          </motion.div>

          <div className="w-full space-y-2.5">
            <button
              type="button"
              onClick={handleWebSpeech}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-medium flex items-center justify-center gap-2"
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{listening ? 'Tinglash faol...' : "Brauzer orqali gapirish (uz-UZ)"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleServerAudioRecord()}
              className={`w-full h-10 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 ${
                recordingAudio
                  ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {recordingAudio ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
              <span>
                {recordingAudio ? 'Yozishni tugatish va yuborish' : 'Audio yozib AI transkripsiya qilish'}
              </span>
            </button>

            {speaking && (
              <button
                type="button"
                onClick={handleStopSpeaking}
                className="w-full h-10 rounded-xl bg-rose-600 text-white text-xs font-medium flex items-center justify-center gap-2"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Gapirishni to&apos;xtatish</span>
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Ovozli muloqot va sozlamalar
              </h2>
              <select
                value={ttsProvider}
                onChange={(e) => setTtsProvider(e.target.value as 'browser' | 'openai' | 'gemini')}
                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
              >
                <option value="browser">TTS: Brauzer ovoz sintezi</option>
                <option value="openai">TTS: OpenAI (gpt-4o-mini-tts)</option>
                <option value="gemini">TTS: Google Gemini (3.8 Flash Lite TTS)</option>
              </select>
            </div>

            <div className="flex items-center justify-between py-2 border-y border-slate-100 dark:border-slate-800 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                Chat javoblarini avtomatik ovozda o&apos;qish
              </span>
              <button
                type="button"
                onClick={() =>
                  void updateSettings({ voiceAutoSpeak: !userSettings?.voiceAutoSpeak })
                }
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
              >
                {userSettings?.voiceAutoSpeak ? 'Yoqilgan' : "O'chirilgan"}
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Sizning nutqingiz:
                </p>
                <div className="mt-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-3 text-sm min-h-[56px]">
                  {transcript || "Hali ovozli so'rov yuborilmadi."}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  ABDULAZIZ AI javobi:
                </p>
                <div className="mt-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-3 text-sm min-h-[120px] whitespace-pre-wrap">
                  {reply || "Javob shu yerda ko'rinadi."}
                </div>
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}
        </div>
      </div>
    </div>
  );
};
