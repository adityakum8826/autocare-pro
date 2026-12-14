import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, getAuthToken, setAuthToken } from "../api/client";
import type { SecurityStatus } from "../types";

interface AuthContextValue {
  loading: boolean;
  isLocked: boolean;
  status: SecurityStatus | null;
  refreshStatus: () => Promise<void>;
  unlockWithPassword: (password: string) => Promise<void>;
  lockNow: () => Promise<void>;
  applyTokenAndStatus: (token: string, nextStatus: SecurityStatus) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [isLocked, setIsLocked] = useState(false);
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const timerRef = useRef<number | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const sec = await api.get<SecurityStatus>("/auth/status");
      setStatus(sec);
      if (!sec.lock_enabled) {
        setIsLocked(false);
      } else {
        const token = getAuthToken();
        if (!token) {
          setIsLocked(true);
        } else {
          const check = await api.get<{ authenticated: boolean }>("/auth/verify");
          setIsLocked(!check.authenticated);
        }
      }
    } catch {
      // Backend might still be booting on desktop launch
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const onLocked = () => setIsLocked(true);
    window.addEventListener("autocare:locked", onLocked);
    return () => window.removeEventListener("autocare:locked", onLocked);
  }, []);

  const lockNow = useCallback(async () => {
    try {
      await api.post("/auth/lock");
    } catch {
      // ignore network error during lock
    }
    setAuthToken(null);
    if (status?.lock_enabled) {
      setIsLocked(true);
    }
  }, [status?.lock_enabled]);

  useEffect(() => {
    const timeoutMins = status?.inactivity_timeout_minutes ?? 0;
    if (!status?.lock_enabled || isLocked || timeoutMins <= 0) {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      return;
    }

    const resetTimer = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        void lockNow();
      }, timeoutMins * 60 * 1000);
    };

    const events = ["mousemove", "keydown", "mousedown", "touchstart", "scroll"];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [status?.lock_enabled, status?.inactivity_timeout_minutes, isLocked, lockNow]);

  const unlockWithPassword = useCallback(async (password: string) => {
    const res = await api.post<{ token: string; status: SecurityStatus }>("/auth/login", {
      password,
    });
    setAuthToken(res.token);
    setStatus(res.status);
    setIsLocked(false);
  }, []);

  const applyTokenAndStatus = useCallback((token: string, nextStatus: SecurityStatus) => {
    setAuthToken(token);
    setStatus(nextStatus);
    setIsLocked(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        loading,
        isLocked,
        status,
        refreshStatus,
        unlockWithPassword,
        lockNow,
        applyTokenAndStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}