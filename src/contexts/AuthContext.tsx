import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  authorizedFetch,
  clearStoredSessionToken,
  getStoredSessionToken,
  setStoredSessionToken,
} from '../services/apiClient';
import { updateUserRootSettings } from '../services/firestoreService';
import type { UserRootSettings } from '../types/domain';

export interface OwnerUser {
  uid: string;
  username: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
}

interface AuthContextValue {
  user: OwnerUser | null;
  authReady: boolean;
  userSettings: UserRootSettings | null;
  loginWithCredentials: (username: string, password: string) => Promise<void>;
  changeCredentials: (params: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateSettings: (
    updates: Partial<
      Pick<
        UserRootSettings,
        'displayName' | 'defaultMode' | 'theme' | 'language' | 'memoryEnabled' | 'voiceAutoSpeak'
      >
    >
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toOwnerUser(owner: { uid: string; username: string; displayName: string }): OwnerUser {
  return {
    uid: owner.uid,
    username: owner.username,
    displayName: owner.displayName,
    email: `${owner.username}@abdulaziz.local`,
    emailVerified: true,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<OwnerUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userSettings, setUserSettings] = useState<UserRootSettings | null>(null);

  useEffect(() => {
    const token = getStoredSessionToken();
    if (!token) {
      setAuthReady(true);
      return;
    }

    authorizedFetch('/api/auth/me')
      .then(async (resp) => {
        if (!resp.ok) {
          clearStoredSessionToken();
          setUser(null);
          setUserSettings(null);
          return;
        }
        const data = (await resp.json()) as {
          owner: { uid: string; username: string; displayName: string };
          settings: UserRootSettings;
        };
        setUser(toOwnerUser(data.owner));
        setUserSettings(data.settings);
      })
      .catch(() => {
        clearStoredSessionToken();
        setUser(null);
        setUserSettings(null);
      })
      .finally(() => {
        setAuthReady(true);
      });
  }, []);

  const loginWithCredentials = async (username: string, password: string) => {
    const resp = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      owner?: { uid: string; username: string; displayName: string };
      settings?: UserRootSettings;
      error?: string;
    };

    if (!resp.ok || !data.ok || !data.token || !data.owner) {
      throw new Error(data.error || "Login yoki parol noto'g'ri.");
    }

    setStoredSessionToken(data.token);
    setUser(toOwnerUser(data.owner));
    setUserSettings(data.settings || null);
  };

  const changeCredentials: AuthContextValue['changeCredentials'] = async (params) => {
    const resp = await authorizedFetch('/api/auth/change-credentials', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      owner?: { uid: string; username: string; displayName: string };
      error?: string;
    };
    if (!resp.ok || !data.ok || !data.token || !data.owner) {
      throw new Error(data.error || "Login yoki parolni o'zgartirib bo'lmadi.");
    }
    setStoredSessionToken(data.token);
    setUser(toOwnerUser(data.owner));
  };

  const logout = async () => {
    clearStoredSessionToken();
    setUser(null);
    setUserSettings(null);
  };

  const updateSettings: AuthContextValue['updateSettings'] = async (updates) => {
    if (!user) return;
    await updateUserRootSettings(user.uid, updates);
    setUserSettings((prev) => (prev ? { ...prev, ...updates } : prev));
    if (updates.displayName) {
      setUser((prev) => (prev ? { ...prev, displayName: updates.displayName! } : prev));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        userSettings,
        loginWithCredentials,
        changeCredentials,
        logout,
        updateSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth AuthProvider ichida ishlatilishi kerak');
  return ctx;
}
