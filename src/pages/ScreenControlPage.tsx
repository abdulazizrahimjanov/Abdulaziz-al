import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Monitor,
  OctagonAlert,
  Plus,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { analyzeScreenWithAI, type ScreenAnalysisResponse } from '../device/screenBridge';
import {
  createActionLog,
  deleteDevice,
  listActionLogs,
  listDevices,
  registerDevice,
  triggerEmergencyStopDevice,
  updateActionLogStatus,
} from '../services/firestoreService';
import type { ActionLog, AIConnectionMetadata, ManagedDevice } from '../types/domain';
import { readFileAsBase64, validateUploadFile } from '../utils/fileParser';
import { formatRelativeTimeUz } from '../utils/formatters';

interface ScreenControlPageProps {
  connections: AIConnectionMetadata[];
}

export const ScreenControlPage: React.FC<ScreenControlPageProps> = ({ connections }) => {
  const { user } = useAuth();
  const uid = user?.uid || '';

  const [devices, setDevices] = useState<ManagedDevice[]>([]);
  const [actionLogs, setActionLogs] = useState<ActionLog[]>([]);
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newPlatform, setNewPlatform] = useState<'android' | 'windows'>('android');
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  const [instruction, setInstruction] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [screenshotBase64, setScreenshotBase64] = useState('');
  const [screenshotMime, setScreenshotMime] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [analysis, setAnalysis] = useState<ScreenAnalysisResponse | null>(null);
  const [pendingActionId, setPendingActionId] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadData = async () => {
    if (!uid) return;
    const [devs, logs] = await Promise.all([listDevices(uid), listActionLogs(uid)]);
    setDevices(devs);
    setActionLogs(logs);
    if (!selectedDeviceId && devs.length > 0) setSelectedDeviceId(devs[0].id);
  };

  useEffect(() => {
    void loadData();
  }, [uid]);

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !newDeviceName.trim()) return;
    setError('');
    const dev = await registerDevice(uid, newDeviceName.trim(), newPlatform);
    setDevices((prev) => [dev, ...prev]);
    setSelectedDeviceId(dev.id);
    setNewDeviceName('');
  };

  const handleScreenshotSelected = async (file: File | undefined) => {
    if (!file) return;
    const check = validateUploadFile(file);
    if (!check.ok) {
      setError(check.errorUz);
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Faqat PNG, JPEG yoki WEBP skrinshotlar qabul qilinadi.');
      return;
    }
    setError('');
    setScreenshotMime(file.type as 'image/png' | 'image/jpeg' | 'image/webp');
    setPreviewUrl(URL.createObjectURL(file));
    setScreenshotBase64(await readFileAsBase64(file));
    setAnalysis(null);
  };

  const handleAnalyzeScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !screenshotBase64 || !instruction.trim()) return;
    setAnalyzing(true);
    setError('');
    try {
      const result = await analyzeScreenWithAI({
        instruction: instruction.trim(),
        imageBase64: screenshotBase64,
        mimeType: screenshotMime,
        connections,
      });
      setAnalysis(result);

      if (selectedDeviceId) {
        const createdLog = await createActionLog(uid, {
          deviceId: selectedDeviceId,
          actionType: result.plan.action,
          target: result.plan.target,
          requiresConfirmation: true,
          approved: false,
          status: 'pending',
          details: result.plan.reasoningUz,
        });
        setPendingActionId(createdLog.id);
        setActionLogs((prev) => [createdLog, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ekran tahlilida xato.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmAction = async (approved: boolean) => {
    if (!uid || !pendingActionId) return;
    const nextStatus = approved ? 'approved' : 'rejected';
    await updateActionLogStatus(uid, pendingActionId, approved, nextStatus);
    setActionLogs((prev) =>
      prev.map((a) =>
        a.id === pendingActionId ? { ...a, approved, status: nextStatus } : a
      )
    );
    setPendingActionId(null);
  };

  const handleEmergencyStopAll = async () => {
    if (!uid) return;
    for (const dev of devices) {
      await triggerEmergencyStopDevice(uid, dev.id, true);
    }
    if (devices.length > 0) {
      const stopLog = await createActionLog(uid, {
        deviceId: devices[0].id,
        actionType: 'emergency_stop',
        target: 'all_devices',
        requiresConfirmation: false,
        approved: true,
        status: 'stopped',
        details: "Foydalanuvchi tomonidan favqulodda to'xtatish bosildi.",
      });
      setActionLogs((prev) => [stopLog, ...prev]);
    }
    await loadData();
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Hero Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Android Accessibility · MediaProjection · Windows Python Agent
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Ekran tushunish va qurilma boshqaruvi
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Veb-ilova yakka o&apos;zi boshqa Android ilovalarni yoki Windows ish stolini boshqara olmaydi. Real qurilma boshqaruvi uchun loyihadagi <span className="font-mono text-xs">android-agent/</span> (Kotlin Accessibility + MediaProjection) va <span className="font-mono text-xs">windows-agent/</span> (Python) modullarini o&apos;rnatib ruxsat berishingiz shart. Har bir sezgir amal sizning tasdig&apos;ingizni talab qiladi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleEmergencyStopAll()}
              className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <OctagonAlert className="w-4 h-4" />
              <span>Favqulodda to&apos;xtatish</span>
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 min-h-[200px] bg-[#0B0F1A] relative">
          {!imgFailed ? (
            <img
              src="/src/assets/images/device_bridge_hero_1796575125748.jpg"
              alt="Android va Windows qurilmalar ko'prigi"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-blue-500">
              <Monitor className="w-16 h-16" />
            </div>
          )}
        </div>
      </div>

      {/* Register Devices + Visual Screen Analyzer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 space-y-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Ulangan qurilmalar
          </h3>

          <form onSubmit={handleRegisterDevice} className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                required
                maxLength={80}
                value={newDeviceName}
                onChange={(e) => setNewDeviceName(e.target.value)}
                placeholder="Qurilma nomi (masalan: Pixel 9 Pro)"
                className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
              />
              <select
                value={newPlatform}
                onChange={(e) => setNewPlatform(e.target.value as 'android' | 'windows')}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-white"
              >
                <option value="android">Android</option>
                <option value="windows">Windows</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Qurilmani ro&apos;yxatdan o&apos;tkazish</span>
            </button>
          </form>

          <div className="space-y-2.5">
            {devices.length === 0 ? (
              <p className="text-xs text-slate-500">Hozircha ro&apos;yxatga olingan qurilma yo&apos;q.</p>
            ) : (
              devices.map((dev) => (
                <div
                  key={dev.id}
                  onClick={() => setSelectedDeviceId(dev.id)}
                  className={`rounded-xl border p-3.5 cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                    selectedDeviceId === dev.id
                      ? 'border-blue-500/40 bg-blue-500/5'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {dev.platform === 'android' ? (
                      <Smartphone className="w-5 h-5 text-blue-500 shrink-0" />
                    ) : (
                      <Monitor className="w-5 h-5 text-violet-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {dev.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {dev.platform === 'android' ? 'Android agent' : 'Windows agent'} ·{' '}
                        {dev.emergencyStopped ? "Favqulodda to'xtatilgan" : dev.status}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteDevice(uid, dev.id).then(loadData);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-500"
                    aria-label="Qurilmani o'chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Screen Understanding & Action Plan */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 space-y-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Skrinshot tahlili va xavfsiz harakat rejasi
          </h3>

          <form onSubmit={handleAnalyzeScreen} className="space-y-4">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handleScreenshotSelected(e.target.files?.[0])}
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Upload className="w-4 h-4" />
                <span>Tasdiqlangan skrinshot yuklash</span>
              </button>
              {previewUrl && (
                <span className="text-xs text-emerald-500">Skrinshot yuklandi</span>
              )}
            </div>

            {previewUrl && (
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 max-h-56 bg-slate-950">
                <img
                  src={previewUrl}
                  alt="Yuklangan ekran tasviri"
                  className="w-full h-56 object-contain"
                />
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                required
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="Maqsad: masalan, 'Sozlamalar tugmasini top' yoki 'Matnni o'qi'"
                className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={analyzing || !screenshotBase64}
                className="h-10 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-medium disabled:opacity-50"
              >
                {analyzing ? 'Tahlil qilinmoqda...' : 'Tahlil qilish'}
              </button>
            </div>
          </form>

          {error && <p className="text-xs text-rose-500">{error}</p>}

          {analysis && (
            <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Model: {analysis.modelId}</span>
                <span>Tasdiq talab qilinadi</span>
              </div>
              <p className="text-sm text-slate-900 dark:text-white font-medium">
                {analysis.screenSummaryUz}
              </p>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto">
                {JSON.stringify(
                  {
                    action: analysis.plan.action,
                    target: analysis.plan.target,
                    requires_confirmation: analysis.plan.requires_confirmation,
                  },
                  null,
                  2
                )}
              </pre>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {analysis.plan.reasoningUz}
              </p>
              {pendingActionId && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleConfirmAction(true)}
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Amalni tasdiqlash</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmAction(false)}
                    className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Rad etish</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Action Audit Logs */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">
          Qurilma amallari jurnali
        </div>
        {actionLogs.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">Hozircha amallar qayd etilmagan.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {actionLogs.map((log) => (
              <div key={log.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="space-y-0.5">
                  <p className="font-mono text-slate-900 dark:text-white">
                    {log.actionType} → {log.target}
                  </p>
                  {log.details && <p className="text-slate-500">{log.details}</p>}
                </div>
                <div className="flex items-center gap-3 text-slate-500 tabular-nums">
                  <span>{log.status}</span>
                  <span>·</span>
                  <span>{formatRelativeTimeUz(log.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
