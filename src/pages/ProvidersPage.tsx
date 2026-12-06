import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { PROVIDER_LIST } from '../ai/catalog';
import { useAuth } from '../contexts/AuthContext';
import { ProviderLogo } from '../providers/ProviderLogo';
import { authorizedFetch } from '../services/apiClient';
import {
  deleteAIConnectionMetadata,
  makeSafeId,
  toggleAIConnectionEnabled,
  updateAIConnectionModels,
  upsertAIConnectionMetadata,
} from '../services/firestoreService';
import type { AIConnectionMetadata, AIProviderId } from '../types/domain';
import { formatRelativeTimeUz } from '../utils/formatters';

interface ProvidersPageProps {
  connections: AIConnectionMetadata[];
  vaultStatuses: Record<string, boolean>;
  onRefresh: () => Promise<void>;
}

export const ProvidersPage: React.FC<ProvidersPageProps> = ({
  connections,
  vaultStatuses,
  onRefresh,
}) => {
  const { user } = useAuth();
  const uid = user?.uid || '';

  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [showTokens, setShowTokens] = useState<Record<string, boolean>>({});
  const [customModels, setCustomModels] = useState<Record<string, string>>({});
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, { ok: boolean; msg: string }>>({});

  const getConn = (provider: AIProviderId) =>
    connections.find((c) => c.provider === provider);

  const handleConnectOrUpdate = async (provider: AIProviderId) => {
    const rawKey = (tokens[provider] || '').trim();
    if (!uid || rawKey.length < 8) {
      setFeedback((prev) => ({
        ...prev,
        [provider]: { ok: false, msg: "API token kamida 8 ta belgidan iborat bo'lishi kerak." },
      }));
      return;
    }

    const existing = getConn(provider);
    const connectionId = existing?.id || makeSafeId(`conn_${provider}`);
    const providerDef = PROVIDER_LIST.find((p) => p.id === provider)!;
    const defaultModel = existing?.defaultModel || providerDef.defaultModels[0].id;

    setBusyProvider(provider);
    setFeedback((prev) => ({ ...prev, [provider]: { ok: true, msg: 'Ulanish tekshirilmoqda...' } }));

    try {
      const resp = await authorizedFetch('/api/providers/connect', {
        method: 'POST',
        body: JSON.stringify({
          connectionId,
          provider,
          apiKey: rawKey,
          testNow: true,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        maskedKeyHint?: string;
        models?: string[];
        latencyMs?: number;
        error?: string;
      };

      if (!resp.ok || !data.ok) {
        setFeedback((prev) => ({
          ...prev,
          [provider]: {
            ok: false,
            msg: data.error || 'Provayder API tokeni tasdiqlanmadi.',
          },
        }));
        return;
      }

      const selectedModels =
        existing?.selectedModels.length
          ? existing.selectedModels
          : (data.models && data.models.length > 0
              ? data.models.slice(0, 6)
              : providerDef.defaultModels.map((m) => m.id));

      await upsertAIConnectionMetadata(uid, {
        id: connectionId,
        provider,
        label: providerDef.name,
        enabled: existing ? existing.enabled : true,
        status: 'connected',
        defaultModel,
        selectedModels,
        maskedKeyHint: data.maskedKeyHint || '****',
        isNew: !existing,
      });

      setTokens((prev) => ({ ...prev, [provider]: '' }));
      setFeedback((prev) => ({
        ...prev,
        [provider]: {
          ok: true,
          msg: `Muvaffaqiyatli ulandi (${data.latencyMs || 0} ms). Token AES-256-GCM bilan shifrlandi.`,
        },
      }));
      await onRefresh();
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [provider]: {
          ok: false,
          msg: err instanceof Error ? err.message : 'Ulanishda xato.',
        },
      }));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleTestExisting = async (conn: AIConnectionMetadata) => {
    setBusyProvider(conn.provider);
    try {
      const resp = await authorizedFetch('/api/providers/test', {
        method: 'POST',
        body: JSON.stringify({ connectionId: conn.id, provider: conn.provider }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        latencyMs?: number;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setFeedback((prev) => ({
          ...prev,
          [conn.provider]: { ok: false, msg: data.error || 'Sinov muvaffaqiyatsiz tugadi.' },
        }));
      } else {
        await upsertAIConnectionMetadata(uid, {
          id: conn.id,
          provider: conn.provider,
          label: conn.label,
          enabled: conn.enabled,
          status: 'connected',
          defaultModel: conn.defaultModel,
          selectedModels: conn.selectedModels,
          maskedKeyHint: conn.maskedKeyHint,
          isNew: false,
        });
        setFeedback((prev) => ({
          ...prev,
          [conn.provider]: {
            ok: true,
            msg: `Sinov muvaffaqiyatli (${data.latencyMs || 0} ms).`,
          },
        }));
        await onRefresh();
      }
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [conn.provider]: {
          ok: false,
          msg: err instanceof Error ? err.message : 'Sinov xatosi.',
        },
      }));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDelete = async (conn: AIConnectionMetadata) => {
    if (!uid) return;
    setBusyProvider(conn.provider);
    try {
      await authorizedFetch(`/api/providers/${conn.id}`, { method: 'DELETE' });
      await deleteAIConnectionMetadata(uid, conn.id);
      setFeedback((prev) => ({
        ...prev,
        [conn.provider]: { ok: true, msg: "Ulanish va shifrlangan token o'chirildi." },
      }));
      await onRefresh();
    } finally {
      setBusyProvider(null);
    }
  };

  const handleAddCustomModel = async (conn: AIConnectionMetadata) => {
    const modelId = (customModels[conn.provider] || '').trim();
    if (!modelId || conn.selectedModels.includes(modelId)) return;
    const nextModels = [...conn.selectedModels, modelId].slice(0, 20);
    await updateAIConnectionModels(uid, conn.id, conn.defaultModel, nextModels);
    setCustomModels((prev) => ({ ...prev, [conn.provider]: '' }));
    await onRefresh();
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="space-y-1.5">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          AI provayderlarni ulash
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
          Shaxsiy API tokenlaringiz serverda AES-256-GCM algoritmi bilan shifrlanadi va brauzerda hech qachon ochiq saqlanmaydi. AUTO router faqat faol va ulangan provayder modellarini tanlaydi.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {PROVIDER_LIST.map((prov) => {
          const conn = getConn(prov.id);
          const isBusy = busyProvider === prov.id;
          const fb = feedback[prov.id];
          const hasVault = conn ? vaultStatuses[conn.id] !== false : false;

          return (
            <section
              key={prov.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                    <ProviderLogo provider={prov.id} className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {prov.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {conn
                        ? hasVault
                          ? `${conn.enabled ? 'Ulangan' : "O'chirilgan"} · Kalit: ${conn.maskedKeyHint}${
                              conn.lastTestedAt ? ` · Sinov: ${formatRelativeTimeUz(conn.lastTestedAt)}` : ''
                            }`
                          : "Token qayta kiritilishi kerak (server sessiyasi yangilangan)"
                        : 'Ulanmagan'}
                    </p>
                  </div>
                </div>

                <a
                  href={prov.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                >
                  <span>API kalit</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {prov.descriptionUz}
              </p>

              {/* Token Input */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {conn ? 'Tokenni yangilash' : 'API token'}
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showTokens[prov.id] ? 'text' : 'password'}
                      value={tokens[prov.id] || ''}
                      onChange={(e) =>
                        setTokens((prev) => ({ ...prev, [prov.id]: e.target.value }))
                      }
                      placeholder={conn ? `Yangi token (${conn.maskedKeyHint})` : 'API tokenni kiriting...'}
                      className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 pr-9 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowTokens((prev) => ({ ...prev, [prov.id]: !prev[prov.id] }))
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label={showTokens[prov.id] ? 'Yashirish' : "Ko'rsatish"}
                    >
                      {showTokens[prov.id] ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleConnectOrUpdate(prov.id)}
                    className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {isBusy ? 'Tekshirilmoqda...' : conn ? 'Yangilash' : 'Ulash'}
                  </button>
                </div>
              </div>

              {conn && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
                  {/* Default Model + Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Asosiy model
                      </label>
                      <select
                        value={conn.defaultModel}
                        onChange={async (e) => {
                          const nextDefault = e.target.value;
                          const nextList = conn.selectedModels.includes(nextDefault)
                            ? conn.selectedModels
                            : [nextDefault, ...conn.selectedModels].slice(0, 20);
                          await updateAIConnectionModels(uid, conn.id, nextDefault, nextList);
                          await onRefresh();
                        }}
                        className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 text-xs font-mono text-slate-900 dark:text-white"
                      >
                        {Array.from(
                          new Set([
                            ...prov.defaultModels.map((m) => m.id),
                            ...conn.selectedModels,
                          ])
                        ).map((id) => (
                          <option key={id} value={id}>
                            {id}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Qo&apos;shimcha model ID qo&apos;shish
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={customModels[prov.id] || ''}
                          onChange={(e) =>
                            setCustomModels((prev) => ({ ...prev, [prov.id]: e.target.value }))
                          }
                          placeholder="model-id"
                          className="flex-1 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 text-xs font-mono text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddCustomModel(conn)}
                          className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label="Model qo'shish"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Enabled Models Selector */}
                  <div className="flex flex-wrap gap-2">
                    {Array.from(
                      new Set([...prov.defaultModels.map((m) => m.id), ...conn.selectedModels])
                    )
                      .slice(0, 10)
                      .map((mId) => {
                        const checked = conn.selectedModels.includes(mId);
                        return (
                          <button
                            key={mId}
                            type="button"
                            onClick={async () => {
                              const next = checked
                                ? conn.selectedModels.filter((x) => x !== mId)
                                : [...conn.selectedModels, mId];
                              if (next.length === 0) return;
                              await updateAIConnectionModels(uid, conn.id, conn.defaultModel, next);
                              await onRefresh();
                            }}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono transition-colors ${
                              checked
                                ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                                : 'border-slate-200 dark:border-slate-800 text-slate-500'
                            }`}
                          >
                            {mId}
                          </button>
                        );
                      })}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTestExisting(conn)}
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Sinash</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          await toggleAIConnectionEnabled(uid, conn.id, !conn.enabled);
                          await onRefresh();
                        }}
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {conn.enabled ? "Vaqtincha o'chirish" : 'Yoqish'}
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(conn)}
                      className="h-9 px-3 rounded-lg text-xs font-medium text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>O&apos;chirish</span>
                    </button>
                  </div>
                </div>
              )}

              {fb && (
                <div
                  className={`flex items-start gap-2 text-xs leading-relaxed ${
                    fb.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                  }`}
                >
                  {fb.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{fb.msg}</span>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
