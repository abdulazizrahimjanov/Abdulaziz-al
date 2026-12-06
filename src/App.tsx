import React, { useCallback, useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { AppShell } from './layouts/AppShell';
import { ChatPage } from './pages/ChatPage';
import { FilesPage } from './pages/FilesPage';
import { MemoryPage } from './pages/MemoryPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { ScreenControlPage } from './pages/ScreenControlPage';
import { SettingsPage } from './pages/SettingsPage';
import { VoicePage } from './pages/VoicePage';
import { authorizedFetch } from './services/apiClient';
import {
  listAIConnections,
  listMemories,
  listUsageRecords,
} from './services/firestoreService';
import type {
  AIConnectionMetadata,
  MemoryItem,
  NavSection,
  UsageRecord,
} from './types/domain';

const AuthenticatedApp: React.FC = () => {
  const { user, authReady, userSettings } = useAuth();
  const [section, setSection] = useState<NavSection>('chat');
  const [connections, setConnections] = useState<AIConnectionMetadata[]>([]);
  const [vaultStatuses, setVaultStatuses] = useState<Record<string, boolean>>({});
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [usageRecords, setUsageRecords] = useState<UsageRecord[]>([]);
  const [modelIndicator, setModelIndicator] = useState('AUTO');

  const refreshAll = useCallback(async () => {
    if (!user || !user.emailVerified) return;
    const [conns, mems, usage] = await Promise.all([
      listAIConnections(user.uid),
      listMemories(user.uid),
      listUsageRecords(user.uid),
    ]);
    setConnections(conns);
    setMemories(mems);
    setUsageRecords(usage);

    if (conns.length > 0) {
      try {
        const resp = await authorizedFetch('/api/providers/status', {
          method: 'POST',
          body: JSON.stringify({ connectionIds: conns.map((c) => c.id) }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { statuses: Record<string, boolean> };
          setVaultStatuses(data.statuses || {});
        }
      } catch {
        // ignore transient vault check failure
      }
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user && user.emailVerified) {
      void refreshAll();
    }
  }, [authReady, user, refreshAll]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090D16] text-sm text-slate-500">
        ABDULAZIZ AI yuklanmoqda...
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return <AuthScreen />;
  }

  const hasEmbeddingProvider = connections.some(
    (c) =>
      c.enabled &&
      c.status === 'connected' &&
      (c.provider === 'gemini' || c.provider === 'openai')
  );

  return (
    <AppShell
      activeSection={section}
      onSelectSection={setSection}
      activeModelIndicator={modelIndicator}
      userDisplayName={userSettings?.displayName || user.displayName || user.username || 'Abdulaziz'}
    >
      {section === 'chat' && (
        <ChatPage
          connections={connections}
          vaultStatuses={vaultStatuses}
          memories={memories}
          onNavigate={setSection}
          onModelIndicatorChange={setModelIndicator}
          onUsageRecorded={() => void refreshAll()}
        />
      )}
      {section === 'providers' && (
        <ProvidersPage
          connections={connections}
          vaultStatuses={vaultStatuses}
          onRefresh={refreshAll}
        />
      )}
      {section === 'memory' && (
        <MemoryPage
          memories={memories}
          hasEmbeddingProvider={hasEmbeddingProvider}
          onRefresh={refreshAll}
        />
      )}
      {section === 'voice' && <VoicePage connections={connections} />}
      {section === 'screen' && <ScreenControlPage connections={connections} />}
      {section === 'files' && <FilesPage connections={connections} />}
      {section === 'settings' && (
        <SettingsPage connections={connections} usageRecords={usageRecords} />
      )}
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AuthenticatedApp />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
