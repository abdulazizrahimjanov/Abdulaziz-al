import React from 'react';
import { AI_PROVIDERS } from '../ai/catalog';
import type { AIConnectionMetadata, UsageRecord } from '../types/domain';
import { formatUsd } from '../utils/formatters';

interface Props {
  connections: AIConnectionMetadata[];
  usageRecords: UsageRecord[];
}

export const UsageStatsPanel: React.FC<Props> = ({ connections, usageRecords }) => {
  const activeProviders = connections.filter((c) => c.enabled && c.status === 'connected');
  const availableModelsCount = Array.from(
    new Set(activeProviders.flatMap((c) => c.selectedModels))
  ).length;

  const totalRequests = usageRecords.length;
  const failedRequests = usageRecords.filter((u) => !u.success).length;
  const totalTokens = usageRecords.reduce((acc, u) => acc + u.totalTokens, 0);
  const totalEstimatedUsd = usageRecords.reduce((acc, u) => acc + u.estimatedCostUsd, 0);
  const reportedCount = usageRecords.filter((u) => u.usageSource === 'provider_reported').length;
  const estimatedCount = usageRecords.filter((u) => u.usageSource === 'estimated').length;

  const byProvider = new Map<string, { requests: number; tokens: number; cost: number }>();
  const byModel = new Map<string, { requests: number; tokens: number; cost: number }>();

  for (const r of usageRecords) {
    const p = byProvider.get(r.provider) ?? { requests: 0, tokens: 0, cost: 0 };
    p.requests += 1;
    p.tokens += r.totalTokens;
    p.cost += r.estimatedCostUsd;
    byProvider.set(r.provider, p);

    const m = byModel.get(r.modelId) ?? { requests: 0, tokens: 0, cost: 0 };
    m.requests += 1;
    m.tokens += r.totalTokens;
    m.cost += r.estimatedCostUsd;
    byModel.set(r.modelId, m);
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Foydalanish statistikasi va sarf
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Provayder tomonidan qaytarilgan aniq tokenlar ({reportedCount} ta so&apos;rov) va taxminiy hisob-kitoblar ({estimatedCount} ta so&apos;rov) alohida ko&apos;rsatiladi.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Ulangan provayderlar</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {activeProviders.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Mavjud modellar</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {availableModelsCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Jami so&apos;rovlar</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {totalRequests}
            <span className="text-xs font-normal text-rose-500 ml-2">
              {failedRequests} xato
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Jami tokenlar</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {totalTokens.toLocaleString('uz-UZ')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Taxminiy xarajat</p>
          <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
            {formatUsd(totalEstimatedUsd)}
          </p>
        </div>
      </div>

      {usageRecords.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 text-sm text-slate-500 dark:text-slate-400">
          Hozircha AI so&apos;rovlari statistikasi mavjud emas. Suhbat yuborilganidan so&apos;ng token va xarajat ko&apos;rsatkichlari shu yerda aks etadi.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Provayderlar kesimida
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {Array.from(byProvider.entries()).map(([prov, stat]) => (
                <div key={prov} className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-900 dark:text-white">
                    {AI_PROVIDERS[prov as keyof typeof AI_PROVIDERS]?.name || prov}
                  </span>
                  <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{stat.requests} so&apos;rov</span>
                    <span>{stat.tokens.toLocaleString('uz-UZ')} token</span>
                    <span className="text-slate-900 dark:text-slate-200 font-medium">
                      {formatUsd(stat.cost)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Modellar kesimida
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {Array.from(byModel.entries()).map(([modelId, stat]) => (
                <div key={modelId} className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="font-mono text-xs text-slate-900 dark:text-white truncate max-w-[200px]">
                    {modelId}
                  </span>
                  <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{stat.requests} so&apos;rov</span>
                    <span>{stat.tokens.toLocaleString('uz-UZ')} token</span>
                    <span className="text-slate-900 dark:text-slate-200 font-medium">
                      {formatUsd(stat.cost)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
