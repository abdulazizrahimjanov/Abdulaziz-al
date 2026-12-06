import React, { useState } from 'react';
import { Edit3, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { containsSensitiveSecret, searchMemoriesHybrid } from '../memory/memoryEngine';
import {
  clearAllMemories,
  createMemory,
  deleteMemoryDoc,
  updateMemory,
} from '../services/firestoreService';
import type { MemoryItem } from '../types/domain';
import { formatRelativeTimeUz } from '../utils/formatters';

interface MemoryPageProps {
  memories: MemoryItem[];
  hasEmbeddingProvider: boolean;
  onRefresh: () => Promise<void>;
}

const CATEGORY_LABELS: Record<MemoryItem['category'], string> = {
  preference: 'Afzallik',
  project: 'Loyiha',
  context: 'Kontekst',
  fact: 'Fakt',
};

export const MemoryPage: React.FC<MemoryPageProps> = ({
  memories,
  hasEmbeddingProvider,
  onRefresh,
}) => {
  const { user, userSettings, updateSettings } = useAuth();
  const uid = user?.uid || '';

  const [category, setCategory] = useState<MemoryItem['category']>('project');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{
    id: string;
    title: string;
    content: string;
    category: string;
    score: number;
  }> | null>(null);
  const [searchMode, setSearchMode] = useState<'embeddings' | 'keyword' | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !title.trim() || !content.trim()) return;
    setError('');

    if (containsSensitiveSecret(`${title} ${content}`)) {
      setError(
        "Xavfsizlik qoidasi: parol, API kalit yoki maxfiy tokenlarni shaxsiy xotiraga saqlash taqiqlanadi."
      );
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateMemory(uid, editingId, {
          title: title.trim(),
          content: content.trim(),
          category,
        });
        setEditingId(null);
      } else {
        await createMemory(uid, {
          category,
          title: title.trim(),
          content: content.trim(),
          source: 'manual',
          embeddingConfigured: hasEmbeddingProvider,
        });
      }
      setTitle('');
      setContent('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xotirani saqlashda xatolik.');
    } finally {
      setSaving(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    try {
      const res = await searchMemoriesHybrid(searchQuery.trim(), memories);
      setSearchMode(res.mode);
      setSearchResults(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Qidiruvda xato.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Shaxsiy xotira tizimi
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Faqat siz tasdiqlagan ma&apos;lumotlar saqlanadi. {hasEmbeddingProvider ? 'Embedding qidiruv faol.' : 'Firestore kalit so‘z qidiruvi faol.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              void updateSettings({
                memoryEnabled: !(userSettings?.memoryEnabled ?? true),
              })
            }
            className={`h-10 px-4 rounded-xl border text-xs font-medium transition-colors ${
              userSettings?.memoryEnabled !== false
                ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-500'
            }`}
          >
            {userSettings?.memoryEnabled !== false ? 'Xotira yoqilgan' : "Xotira o'chirilgan"}
          </button>

          {memories.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                await clearAllMemories(uid);
                setSearchResults(null);
                await onRefresh();
              }}
              className="h-10 px-4 rounded-xl border border-rose-500/30 text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
            >
              Hammasini tozalash
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Memory Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Toifa
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
            >
              <option value="project">Loyiha</option>
              <option value="preference">Afzallik</option>
              <option value="context">Kontekst</option>
              <option value="fact">Fakt</option>
            </select>
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Sarlavha
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Masalan: Asosiy dasturlash tillarim"
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Mazmuni (parol va API kalit yozmang)
          </label>
          <textarea
            rows={3}
            required
            maxLength={2000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Masalan: Javoblarni qisqa va TypeScript misollar bilan ber..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-sm text-slate-900 dark:text-white"
          />
        </div>

        {error && (
          <div className="flex items-center gap-2 text-xs text-rose-500">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{editingId ? 'Yangilash' : "Xotiraga qo'shish"}</span>
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTitle('');
                setContent('');
              }}
              className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
            >
              Bekor qilish
            </button>
          )}
        </div>
      </form>

      {/* Semantic / Keyword Search */}
      <form onSubmit={handleSearch} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Xotiradan qidirish..."
            className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] pl-10 pr-3 text-sm text-slate-900 dark:text-white"
          />
        </div>
        <button
          type="submit"
          className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] text-xs font-medium"
        >
          Qidirish
        </button>
        {searchResults && (
          <button
            type="button"
            onClick={() => {
              setSearchResults(null);
              setSearchQuery('');
            }}
            className="h-10 px-3 rounded-xl text-xs text-slate-500"
          >
            Tozalash
          </button>
        )}
      </form>

      {searchResults && (
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4 space-y-3">
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
            Qidiruv natijalari ({searchMode === 'embeddings' ? 'Vektor embedding' : 'Kalit so‘z'} usuli)
          </p>
          {searchResults.length === 0 ? (
            <p className="text-xs text-slate-500">Mos keluvchi xotira topilmadi.</p>
          ) : (
            <div className="space-y-2">
              {searchResults.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-3 flex items-start justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{r.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{r.content}</p>
                  </div>
                  <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                    {(r.score * 100).toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Memory Records */}
      <div className="space-y-3">
        {memories.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-8 text-center text-sm text-slate-500">
            Hozircha saqlangan xotira yozuvlari yo&apos;q. Yuqoridagi forma orqali foydali kontekst qo&apos;shing.
          </div>
        ) : (
          memories.map((mem) => (
            <div
              key={mem.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{CATEGORY_LABELS[mem.category]}</span>
                  <span>·</span>
                  <span>{formatRelativeTimeUz(mem.updatedAt)}</span>
                  <span>·</span>
                  <span>{mem.enabled ? 'Faol' : "O'chirilgan"}</span>
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {mem.title}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {mem.content}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await updateMemory(uid, mem.id, { enabled: !mem.enabled });
                    await onRefresh();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {mem.enabled ? "O'chirish" : 'Yoqish'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(mem.id);
                    setCategory(mem.category);
                    setTitle(mem.title);
                    setContent(mem.content);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-blue-500"
                  aria-label="Tahrirlash"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteMemoryDoc(uid, mem.id);
                    await onRefresh();
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-500"
                  aria-label="O'chirish"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
