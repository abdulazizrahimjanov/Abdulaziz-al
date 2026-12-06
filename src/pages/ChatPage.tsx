import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Image as ImageIcon,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { AI_PROVIDERS } from '../ai/catalog';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { useAuth } from '../contexts/AuthContext';
import { streamChatWithServer } from '../files/fileAnalyzer';
import {
  createConversation,
  deleteConversationWithMessages,
  deleteMessageDoc,
  listConversations,
  listMessages,
  recordUsage,
  renameConversation,
  saveMessageAndTouchConversation,
} from '../services/firestoreService';
import type {
  AIConnectionMetadata,
  AIMode,
  ChatAttachment,
  ChatMessage,
  Conversation,
  MemoryItem,
  NavSection,
} from '../types/domain';
import { fileToChatAttachment, validateUploadFile } from '../utils/fileParser';
import { formatRelativeTimeUz, formatUsd } from '../utils/formatters';
import {
  isWebSpeechRecognitionSupported,
  speakWithBrowserTTS,
  stopBrowserTTS,
} from '../voice/voiceEngine';

interface ChatPageProps {
  connections: AIConnectionMetadata[];
  vaultStatuses: Record<string, boolean>;
  memories: MemoryItem[];
  onNavigate: (section: NavSection) => void;
  onModelIndicatorChange: (label: string) => void;
  onUsageRecorded: () => void;
}

export const ChatPage: React.FC<ChatPageProps> = ({
  connections,
  vaultStatuses,
  memories,
  onNavigate,
  onModelIndicatorChange,
  onUsageRecorded,
}) => {
  const { user, userSettings } = useAuth();
  const uid = user?.uid || '';

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [lastConvDoc, setLastConvDoc] = useState<string | null>(null);
  const [hasMoreConvs, setHasMoreConvs] = useState(false);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const [mode, setMode] = useState<AIMode>(userSettings?.defaultMode || 'AUTO');
  const [manualChoice, setManualChoice] = useState<string>(''); // `${provider}::${modelId}`
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingMeta, setStreamingMeta] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const readyConnections = connections.filter(
    (c) => c.enabled && c.status === 'connected' && vaultStatuses[c.id] !== false
  );

  const allManualOptions = readyConnections.flatMap((c) =>
    c.selectedModels.map((modelId) => ({
      key: `${c.provider}::${modelId}`,
      provider: c.provider,
      modelId,
      label: `${AI_PROVIDERS[c.provider].shortName} · ${modelId}`,
    }))
  );

  useEffect(() => {
    if (mode === 'AUTO') {
      onModelIndicatorChange(
        readyConnections.length > 0
          ? `AUTO (${readyConnections.length} provayder faol)`
          : 'AUTO (Provayder ulanmagan)'
      );
    } else if (manualChoice) {
      const [, modelId] = manualChoice.split('::');
      onModelIndicatorChange(modelId || 'MANUAL');
    } else {
      onModelIndicatorChange('MANUAL (Model tanlang)');
    }
  }, [mode, manualChoice, readyConnections.length, onModelIndicatorChange]);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    setLoadingConvs(true);
    listConversations(uid, 20)
      .then((res) => {
        if (cancelled) return;
        setConversations(res.items);
        setLastConvDoc(res.lastDoc);
        setHasMoreConvs(res.hasMore);
        if (res.items.length > 0 && !activeConv) {
          setActiveConv(res.items[0]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingConvs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  useEffect(() => {
    if (!uid || !activeConv) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMsgs(true);
    listMessages(uid, activeConv.id, 100)
      .then((list) => {
        if (!cancelled) setMessages(list);
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, activeConv?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  const handleLoadMoreConvs = async () => {
    if (!uid || !lastConvDoc) return;
    const res = await listConversations(uid, 20, lastConvDoc);
    setConversations((prev) => [...prev, ...res.items]);
    setLastConvDoc(res.lastDoc);
    setHasMoreConvs(res.hasMore);
  };

  const handleNewConversation = async () => {
    if (!uid) return;
    setErrorMsg('');
    const conv = await createConversation(uid, 'Yangi suhbat', mode);
    setConversations((prev) => [conv, ...prev]);
    setActiveConv(conv);
    setMessages([]);
  };

  const handleRenameSubmit = async (convId: string) => {
    if (!uid || !renameText.trim()) {
      setRenamingId(null);
      return;
    }
    await renameConversation(uid, convId, renameText.trim());
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, title: renameText.trim() } : c))
    );
    if (activeConv?.id === convId) {
      setActiveConv((prev) => (prev ? { ...prev, title: renameText.trim() } : prev));
    }
    setRenamingId(null);
  };

  const handleDeleteConv = async (convId: string) => {
    if (!uid) return;
    await deleteConversationWithMessages(uid, convId);
    const remaining = conversations.filter((c) => c.id !== convId);
    setConversations(remaining);
    if (activeConv?.id === convId) {
      setActiveConv(remaining[0] || null);
    }
  };

  const handleAttachFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    setErrorMsg('');
    const next: ChatAttachment[] = [];
    for (const file of Array.from(fileList).slice(0, 4)) {
      const check = validateUploadFile(file);
      if (!check.ok) {
        setErrorMsg(check.errorUz);
        continue;
      }
      next.push(await fileToChatAttachment(file));
    }
    setAttachments((prev) => [...prev, ...next].slice(0, 4));
  };

  const handleToggleMic = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    if (!isWebSpeechRecognitionSupported()) {
      setErrorMsg("Brauzeringiz jonli nutqni tanishni qo'llab-quvvatlamaydi. 'Ovoz' bo'limidan foydalaning.");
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
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'uz-UZ';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendPrompt = async (promptText: string, overrideMessages?: ChatMessage[]) => {
    if (!uid || !promptText.trim() || streaming) return;
    setErrorMsg('');

    let targetConv = activeConv;
    if (!targetConv) {
      const autoTitle = promptText.trim().slice(0, 56) || 'Yangi suhbat';
      targetConv = await createConversation(uid, autoTitle, mode);
      setConversations((prev) => [targetConv!, ...prev]);
      setActiveConv(targetConv);
    } else if (messages.length === 0 && targetConv.title === 'Yangi suhbat') {
      const autoTitle = promptText.trim().slice(0, 56);
      await renameConversation(uid, targetConv.id, autoTitle);
      setConversations((prev) =>
        prev.map((c) => (c.id === targetConv!.id ? { ...c, title: autoTitle } : c))
      );
      targetConv = { ...targetConv, title: autoTitle };
      setActiveConv(targetConv);
    }

    const baseList = overrideMessages ?? messages;
    const userMsg = await saveMessageAndTouchConversation({
      uid,
      conversationId: targetConv.id,
      message: {
        role: 'user',
        content: promptText.trim(),
        attachmentsCount: attachments.length,
      },
      nextMessageCount: baseList.length + 1,
    });

    const updatedMsgs = [...baseList, userMsg];
    setMessages(updatedMsgs);
    const currentAttachments = [...attachments];
    if (!overrideMessages) {
      setInput('');
      setAttachments([]);
    }

    const [manualProvider, manualModelId] = manualChoice ? manualChoice.split('::') : [undefined, undefined];

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    setStreamingText('');
    setStreamingMeta('');

    let bufferText = '';
    let routeReason = '';
    let routeModel = '';
    let routeProvider = '';

    const activeMemories =
      userSettings?.memoryEnabled !== false
        ? memories.filter((m) => m.enabled).slice(0, 10).map((m) => ({ title: m.title, content: m.content }))
        : [];

    try {
      await streamChatWithServer({
        mode,
        manualProvider,
        manualModelId,
        connections,
        messages: updatedMsgs.slice(-18).map((m) => ({ role: m.role, content: m.content })),
        attachments: currentAttachments,
        memories: activeMemories,
        signal: controller.signal,
        callbacks: {
          onRoute: (meta) => {
            routeReason = meta.reasonUz;
            routeModel = meta.modelId;
            routeProvider = meta.provider;
            setStreamingMeta(meta.reasonUz);
            onModelIndicatorChange(`${meta.displayName} (${meta.provider})`);
          },
          onToken: (chunk) => {
            bufferText += chunk;
            setStreamingText(bufferText);
          },
          onDone: async (meta) => {
            setStreaming(false);
            if (!bufferText.trim()) return;
            const assistantMsg = await saveMessageAndTouchConversation({
              uid,
              conversationId: targetConv!.id,
              message: {
                role: 'assistant',
                content: bufferText,
                modelId: meta.modelId || routeModel,
                providerId: (meta.provider || routeProvider) as ChatMessage['providerId'],
                routingReason: routeReason,
                promptTokens: meta.promptTokens,
                completionTokens: meta.completionTokens,
                totalTokens: meta.totalTokens,
                estimatedCostUsd: meta.estimatedCostUsd,
                latencyMs: meta.latencyMs,
                usageSource: meta.usageSource,
              },
              nextMessageCount: updatedMsgs.length + 1,
            });
            setMessages((prev) => [...prev, assistantMsg]);
            setStreamingText('');

            await recordUsage(uid, {
              provider: (meta.provider || routeProvider) as AIConnectionMetadata['provider'],
              modelId: meta.modelId || routeModel,
              requestType: currentAttachments.length > 0 ? 'file' : 'stream',
              promptTokens: meta.promptTokens,
              completionTokens: meta.completionTokens,
              totalTokens: meta.totalTokens,
              estimatedCostUsd: meta.estimatedCostUsd,
              usageSource: meta.usageSource,
              success: true,
              latencyMs: meta.latencyMs,
            });
            onUsageRecorded();

            if (userSettings?.voiceAutoSpeak) {
              speakWithBrowserTTS(bufferText.slice(0, 600));
            }
          },
          onError: async (err) => {
            setStreaming(false);
            setStreamingText('');
            setErrorMsg(err);
            if (routeProvider && routeModel) {
              await recordUsage(uid, {
                provider: routeProvider as AIConnectionMetadata['provider'],
                modelId: routeModel,
                requestType: 'stream',
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                estimatedCostUsd: 0,
                usageSource: 'estimated',
                success: false,
                errorCode: err.slice(0, 60),
                latencyMs: 0,
              });
              onUsageRecorded();
            }
          },
        },
      });
    } catch (err) {
      setStreaming(false);
      if (!controller.signal.aborted) {
        setErrorMsg(err instanceof Error ? err.message : 'Aloqa uzildi.');
      }
    }
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const handleRegenerateLast = async () => {
    if (!uid || !activeConv || messages.length === 0 || streaming) return;
    const last = messages[messages.length - 1];
    let trimmed = [...messages];
    let lastUserPrompt = '';

    if (last.role === 'assistant') {
      await deleteMessageDoc(uid, activeConv.id, last.id);
      trimmed = messages.slice(0, -1);
    }
    const prevUser = trimmed[trimmed.length - 1];
    if (!prevUser || prevUser.role !== 'user') return;
    lastUserPrompt = prevUser.content;
    await deleteMessageDoc(uid, activeConv.id, prevUser.id);
    trimmed = trimmed.slice(0, -1);
    setMessages(trimmed);
    await sendPrompt(lastUserPrompt, trimmed);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="h-[calc(100vh-3.5rem-4rem)] md:h-[calc(100vh-3.5rem)] flex overflow-hidden">
      {/* Conversations History Panel */}
      <aside className="hidden lg:flex lg:w-72 flex-col border-r border-slate-200 dark:border-slate-800/80 bg-white/50 dark:bg-[#0B101D]">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => void handleNewConversation()}
            className="w-full h-10 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi suhbat</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingConvs ? (
            <div className="p-4 text-xs text-slate-500">Suhbatlar yuklanmoqda...</div>
          ) : conversations.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">Hozircha suhbatlar yo&apos;q.</div>
          ) : (
            conversations.map((conv) => {
              const isSelected = activeConv?.id === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group rounded-xl px-3 py-2.5 transition-colors ${
                    isSelected
                      ? 'bg-blue-600/10 border border-blue-500/25'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  {renamingId === conv.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameSubmit(conv.id);
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onBlur={() => void handleRenameSubmit(conv.id)}
                        className="w-full text-xs bg-white dark:bg-slate-900 border border-blue-500 rounded px-2 py-1 text-slate-900 dark:text-white"
                      />
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveConv(conv)}
                        className="flex-1 text-left min-w-0"
                      >
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {conv.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {formatRelativeTimeUz(conv.updatedAt)} · {conv.messageCount} xabar
                        </p>
                      </button>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(conv.id);
                            setRenameText(conv.title);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-blue-500"
                          aria-label="Nomini o'zgartirish"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteConv(conv.id)}
                          className="p-1 rounded text-slate-400 hover:text-rose-500"
                          aria-label="O'chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {hasMoreConvs && (
            <button
              type="button"
              onClick={() => void handleLoadMoreConvs()}
              className="w-full py-2 text-xs text-blue-500 hover:underline"
            >
              Ko&apos;proq yuklash
            </button>
          )}
        </div>
      </aside>

      {/* Active Conversation Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Chat Controls Strip */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 bg-white/40 dark:bg-[#090D16]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleNewConversation()}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yangi</span>
            </button>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setMode('AUTO')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  mode === 'AUTO'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                AUTO
              </button>
              <button
                type="button"
                onClick={() => setMode('MANUAL')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  mode === 'MANUAL'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Qo&apos;lda
              </button>
            </div>

            {mode === 'MANUAL' && (
              <select
                value={manualChoice}
                onChange={(e) => setManualChoice(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">Model tanlang...</option>
                {allManualOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {readyConnections.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('providers')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              AI provayder ulash kerak →
            </button>
          )}
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {loadingMsgs ? (
              <p className="text-sm text-slate-500">Xabarlar yuklanmoqda...</p>
            ) : messages.length === 0 && !streaming ? (
              <div className="py-12 space-y-6">
                <div className="space-y-2">
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                    Assalomu alaykum! Qanday yordam bera olaman?
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
                    {readyConnections.length > 0
                      ? `Sizda ${readyConnections.length} ta AI provayder faol. AUTO rejim so'rov turiga qarab eng yaxshi modelni avtomatik tanlaydi.`
                      : "Boshlash uchun avval 'AI ulash' bo'limida OpenAI, Google Gemini, Claude, DeepSeek, Mistral yoki OpenRouter tokeningizni ulang."}
                  </p>
                </div>

                {readyConnections.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('providers')}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white px-5 py-2.5 text-sm font-medium"
                  >
                    AI provayder ulash
                  </button>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      "TypeScript va Firebase bilan xavfsiz backend arxitekturasini tushuntir",
                      "Ushbu matnni o'zbek tilidan ingliz tiliga rasmiy uslubda tarjima qil",
                      "Mening loyiham uchun tezkor REST API va unit test rejasini tuz",
                      "Kundalik unumdorlikni oshirish bo'yicha 5 ta amaliy tavsiya ber",
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setInput(sample)}
                        className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-4 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-500/40 transition-colors"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = !isUser && idx === messages.length - 1;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                          : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] w-full'
                      }`}
                    >
                      {isUser ? (
                        <p className="text-[15px] whitespace-pre-wrap leading-relaxed">
                          {msg.content}
                        </p>
                      ) : (
                        <MarkdownRenderer content={msg.content} />
                      )}
                    </div>

                    {!isUser && (
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {msg.modelId && <span className="font-mono">{msg.modelId}</span>}
                        {typeof msg.totalTokens === 'number' && msg.totalTokens > 0 && (
                          <>
                            <span>·</span>
                            <span>
                              {msg.totalTokens.toLocaleString('uz-UZ')} token (
                              {msg.usageSource === 'provider_reported' ? 'aniq' : 'taxminiy'})
                            </span>
                          </>
                        )}
                        {typeof msg.estimatedCostUsd === 'number' && msg.estimatedCostUsd > 0 && (
                          <>
                            <span>·</span>
                            <span>{formatUsd(msg.estimatedCostUsd)}</span>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === msg.id ? 'Nusxalandi' : 'Nusxalash'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => speakWithBrowserTTS(msg.content.slice(0, 800))}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>O&apos;qish</span>
                        </button>
                        {isLastAssistant && !streaming && (
                          <button
                            type="button"
                            onClick={() => void handleRegenerateLast()}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Qayta yaratish</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {streaming && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-4 space-y-2">
                {streamingMeta && (
                  <p className="text-[11px] text-blue-500 font-medium">{streamingMeta}</p>
                )}
                {streamingText ? (
                  <MarkdownRenderer content={streamingText} />
                ) : (
                  <p className="text-sm text-slate-500">Javob yozilmoqda...</p>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center justify-between gap-4">
                <p className="text-xs text-rose-600 dark:text-rose-300 leading-relaxed">
                  {errorMsg}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
                    if (lastUser) void sendPrompt(lastUser.content);
                  }}
                  className="shrink-0 rounded-lg bg-rose-600 text-white px-3 py-1.5 text-xs font-medium"
                >
                  Qayta urinish
                </button>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Message Composer */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0C111E] px-4 py-3">
          <div className="max-w-3xl mx-auto space-y-2">
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
                {attachments.map((att, i) => (
                  <div
                    key={`${att.name}-${i}`}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1"
                  >
                    <span className="truncate max-w-[160px]">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendPrompt(input);
              }}
              className="flex items-end gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.txt,.csv,.md,.json,.ts,.tsx,.js,.py,.kt,.html,.css,.sql"
                className="hidden"
                onChange={(e) => void handleAttachFiles(e.target.files)}
              />
              <input
                ref={imageInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleAttachFiles(e.target.files)}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
                title="Fayl biriktirish"
                aria-label="Fayl biriktirish"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
                title="Rasm biriktirish"
                aria-label="Rasm biriktirish"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleMic}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors ${
                  listening
                    ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Ovozli kiritish"
                aria-label="Ovozli kiritish"
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendPrompt(input);
                  }
                }}
                placeholder="ABDULAZIZ AI ga xabar yozing..."
                className="flex-1 min-h-[44px] max-h-36 resize-none rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              {streaming ? (
                <button
                  type="button"
                  onClick={() => {
                    handleStopStreaming();
                    stopBrowserTTS();
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>To&apos;xtatish</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Yuborish</span>
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
