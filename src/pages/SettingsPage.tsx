import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, LogOut, Moon, Sun, Wrench } from 'lucide-react';
import { ASSISTANT_TOOLS } from '../capabilities/tools';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { UsageStatsPanel } from '../components/UsageStatsPanel';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import type { AIConnectionMetadata, UsageRecord } from '../types/domain';

interface SettingsPageProps {
  connections: AIConnectionMetadata[];
  usageRecords: UsageRecord[];
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  connections,
  usageRecords,
}) => {
  const { user, userSettings, updateSettings, changeCredentials, logout } = useAuth();
  const { theme, setTheme } = useTheme();

  const [displayName, setDisplayName] = useState(
    userSettings?.displayName || user?.displayName || ''
  );
  const [defaultMode, setDefaultMode] = useState<'AUTO' | 'MANUAL'>(
    userSettings?.defaultMode || 'AUTO'
  );
  const [msg, setMsg] = useState('');

  // Login & Password update state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState(user?.username || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [credSaving, setCredSaving] = useState(false);
  const [credMsg, setCredMsg] = useState('');
  const [credErr, setCredErr] = useState('');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    await updateSettings({
      displayName: displayName.trim() || 'Abdulaziz',
      defaultMode,
      theme,
    });
    setMsg("Sozlamalar saqlandi.");
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredMsg('');
    setCredErr('');

    if (newPassword && newPassword !== confirmPassword) {
      setCredErr("Yangi parol va tasdiqlash paroli mos kelmadi.");
      return;
    }

    const cleanNewUsername = newUsername.trim();
    const usernameChanged = cleanNewUsername !== '' && cleanNewUsername !== user?.username;
    if (!usernameChanged && !newPassword) {
      setCredErr("O'zgartirish uchun yangi login yoki yangi parolni kiriting.");
      return;
    }

    setCredSaving(true);
    try {
      await changeCredentials({
        currentPassword,
        newUsername: usernameChanged ? cleanNewUsername : undefined,
        newPassword: newPassword || undefined,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setCredMsg("Login va parol muvaffaqiyatli yangilandi.");
    } catch (err) {
      setCredErr(err instanceof Error ? err.message : "Ma'lumotlarni yangilab bo'lmadi.");
    } finally {
      setCredSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Account & Preferences */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Hisob va ilova sozlamalari
            </h2>
            <PWAInstallButton />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Joriy login
            </label>
            <input
              type="text"
              disabled
              value={user?.username || ''}
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 px-3 text-xs text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Ko&apos;rinadigan ism
            </label>
            <input
              type="text"
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Asosiy AI rejimi
              </label>
              <select
                value={defaultMode}
                onChange={(e) => setDefaultMode(e.target.value as 'AUTO' | 'MANUAL')}
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
              >
                <option value="AUTO">AUTO (Tavsiya etilgan)</option>
                <option value="MANUAL">Qo&apos;lda model tanlash</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Mavzu (Tema)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`h-10 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    theme === 'dark'
                      ? 'border-blue-500 bg-blue-500/10 text-blue-500'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Qorong&apos;u</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`h-10 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    theme === 'light'
                      ? 'border-blue-500 bg-blue-500/10 text-blue-600'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Yorug&apos;</span>
                </button>
              </div>
            </div>
          </div>

          {msg && <p className="text-xs text-emerald-500">{msg}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
            >
              Saqlash
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="h-10 px-4 rounded-xl border border-rose-500/30 text-xs font-medium text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Chiqish</span>
            </button>
          </div>
        </form>

        {/* Change Login & Password */}
        <form
          onSubmit={handleUpdateCredentials}
          className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-500" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Login va parolni o&apos;zgartirish
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
            >
              {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showPasswords ? 'Yashirish' : "Ko'rsatish"}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Joriy parol (tasdiqlash uchun)
            </label>
            <input
              type={showPasswords ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Hozirgi parolni kiriting"
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Yangi login
            </label>
            <input
              type="text"
              minLength={2}
              maxLength={50}
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="Yangi login"
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Yangi parol (ixtiyoriy)
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                minLength={4}
                maxLength={128}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Kamida 4 ta belgi"
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Yangi parolni tasdiqlash
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                minLength={4}
                maxLength={128}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Qayta kiriting"
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {credErr && <p className="text-xs text-rose-500">{credErr}</p>}
          {credMsg && <p className="text-xs text-emerald-500">{credMsg}</p>}

          <button
            type="submit"
            disabled={credSaving}
            className="h-10 px-5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-xs font-medium disabled:opacity-60"
          >
            {credSaving ? 'Saqlanmoqda...' : "Login va parolni yangilash"}
          </button>
        </form>
      </div>

      {/* Modular Tools Registry */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1524] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-blue-500" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Modulli vositalar (Tools) holati
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {ASSISTANT_TOOLS.map((tool) => (
            <div key={tool.id} className="py-3 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  {tool.nameUz}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tool.descriptionUz}
                </p>
                {tool.configNoteUz && (
                  <p className="text-[11px] text-amber-500 mt-1">{tool.configNoteUz}</p>
                )}
              </div>
              <span
                className={`text-xs font-medium shrink-0 ${
                  tool.configured ? 'text-emerald-500' : 'text-amber-500'
                }`}
              >
                {tool.configured ? 'Tayyor' : 'Sozlanmagan'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Usage Statistics */}
      <UsageStatsPanel connections={connections} usageRecords={usageRecords} />
    </div>
  );
};
