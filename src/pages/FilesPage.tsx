import React, { useEffect, useRef, useState } from 'react';
import { FileText, Sparkles, Trash2, Upload } from 'lucide-react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { useAuth } from '../contexts/AuthContext';
import { streamChatWithServer } from '../files/fileAnalyzer';
import {
  deleteUserFile,
  listUserFiles,
  updateFileSummary,
  uploadFileRecord,
} from '../services/firestoreService';
import type { AIConnectionMetadata, UserFileRecord } from '../types/domain';
import {
  fileToChatAttachment,
  inferFileCategory,
  validateUploadFile,
} from '../utils/fileParser';
import { formatBytes, formatRelativeTimeUz } from '../utils/formatters';

interface FilesPageProps {
  connections: AIConnectionMetadata[];
}

export const FilesPage: React.FC<FilesPageProps> = ({ connections }) => {
  const { user } = useAuth();
  const uid = user?.uid || '';

  const [files, setFiles] = useState<UserFileRecord[]>([]);
  const [selectedFile, setSelectedFile] = useState<UserFileRecord | null>(null);
  const [question, setQuestion] = useState('Ushbu faylni qisqacha umumlashtir va asosiy nuqtalarni ajratib ber.');
  const [analysisText, setAnalysisText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [localAttachments, setLocalAttachments] = useState<Record<string, File>>({});

  const inputRef = useRef<HTMLInputElement | null>(null);

  const loadFiles = async () => {
    if (!uid) return;
    const list = await listUserFiles(uid);
    setFiles(list);
  };

  useEffect(() => {
    void loadFiles();
  }, [uid]);

  const handleUpload = async (fileList: FileList | null) => {
    if (!uid || !fileList || fileList.length === 0) return;
    const file = fileList[0];
    const check = validateUploadFile(file);
    if (!check.ok) {
      setError(check.errorUz);
      return;
    }

    setError('');
    setUploading(true);
    try {
      let preview = '';
      if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
        preview = (await file.text()).slice(0, 3500);
      }
      const record = await uploadFileRecord({
        uid,
        file,
        category: inferFileCategory(file),
        extractedTextPreview: preview,
      });
      setLocalAttachments((prev) => ({ ...prev, [record.id]: file }));
      setFiles((prev) => [record, ...prev]);
      setSelectedFile(record);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Faylni yuklashda xatolik yuz berdi."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleAnalyzeSelected = async () => {
    if (!uid || !selectedFile) return;
    setAnalyzing(true);
    setError('');
    setAnalysisText('');

    const localFile = localAttachments[selectedFile.id];
    const attachments = localFile ? [await fileToChatAttachment(localFile)] : [];
    const prompt =
      attachments.length > 0
        ? `Fayl nomi: ${selectedFile.name}. Vazifa: ${question}`
        : `Fayl nomi: ${selectedFile.name}.\nFayldan olingan matn:\n${
            selectedFile.extractedTextPreview || '(Matn namunasi mavjud emas)'
          }\n\nVazifa: ${question}`;

    let result = '';
    const controller = new AbortController();
    try {
      await streamChatWithServer({
        mode: 'AUTO',
        connections,
        messages: [{ role: 'user', content: prompt }],
        attachments,
        signal: controller.signal,
        callbacks: {
          onToken: (chunk) => {
            result += chunk;
            setAnalysisText(result);
          },
          onDone: async () => {
            if (result.trim()) {
              await updateFileSummary(uid, selectedFile.id, result.trim());
              setFiles((prev) =>
                prev.map((f) =>
                  f.id === selectedFile.id ? { ...f, summary: result.trim() } : f
                )
              );
            }
          },
          onError: (err) => setError(err),
        },
      });
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Fayllar va hujjatlar tahlili
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            PDF, TXT, CSV, kod fayllari va rasmlarni xavfsiz yuklang (maks. 20 MB) va AI bilan tahlil qiling.
          </p>
        </div>

        <div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.txt,.csv,.md,.json,.ts,.tsx,.js,.py,.kt,.html,.css,.sql,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => void handleUpload(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="h-10 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-medium inline-flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'Yuklanmoqda...' : 'Fayl yuklash'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Yuklangan fayllar ({files.length})
          </div>
          {files.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              Hozircha fayl yuklanmagan. Yuqoridagi tugma orqali hujjat yoki rasm yuklang.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {files.map((f) => (
                <div
                  key={f.id}
                  onClick={() => {
                    setSelectedFile(f);
                    setAnalysisText(f.summary || '');
                  }}
                  className={`px-5 py-3.5 cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                    selectedFile?.id === f.id
                      ? 'bg-blue-600/10'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-4 h-4 text-blue-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                        {f.name}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatBytes(f.sizeBytes)} · {formatRelativeTimeUz(f.createdAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await deleteUserFile(uid, f.id, f.storagePath);
                      if (selectedFile?.id === f.id) setSelectedFile(null);
                      await loadFiles();
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-500"
                    aria-label="Faylni o'chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 space-y-4">
          {!selectedFile ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Tahlil qilish uchun chap ro&apos;yxatdan faylni tanlang.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {selectedFile.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedFile.mimeType} · {formatBytes(selectedFile.sizeBytes)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  AI uchun vazifa yoki savol
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => void handleAnalyzeSelected()}
                    className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{analyzing ? 'Tahlil...' : 'Tahlil qilish'}</span>
                  </button>
                </div>
              </div>

              {analysisText ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4">
                  <MarkdownRenderer content={analysisText} />
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Fayl xulosasi, kod sharhi yoki savol javobi shu yerda chiqadi.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
