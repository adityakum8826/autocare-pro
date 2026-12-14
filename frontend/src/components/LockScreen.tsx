import React, { useState } from "react";
import { AlertCircle, CheckCircle2, KeyRound, Lock, ShieldCheck, Wrench } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { SecurityStatus } from "../types";

type Mode = "login" | "recover_key" | "recover_question";

export const LockScreen: React.FC = () => {
  const { status, unlockWithPassword, applyTokenAndStatus } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [password, setPassword] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [pendingAuth, setPendingAuth] = useState<{ token: string; status: SecurityStatus } | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await unlockWithPassword(password);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Incorrect Admin password.");
    } finally {
      setBusy(false);
    }
  };

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword.trim().length < 4) {
      setError("New password must be at least 4 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const endpoint = mode === "recover_key" ? "/auth/recover/key" : "/auth/recover/question";
      const payload =
        mode === "recover_key"
          ? { recovery_key: recoveryKey.trim(), new_password: newPassword }
          : { security_answer: securityAnswer.trim(), new_password: newPassword };

      const res = await api.post<{ recovery_key: string; token: string; status: SecurityStatus }>(
        endpoint,
        payload
      );
      setFreshKey(res.recovery_key);
      setPendingAuth({ token: res.token, status: res.status });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Offline recovery failed.");
    } finally {
      setBusy(false);
    }
  };

  if (freshKey && pendingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app p-4">
        <div className="card-panel w-full max-w-md p-6">
          <div className="flex items-center gap-3 text-emerald-500">
            <CheckCircle2 className="h-7 w-7" />
            <h2 className="text-lg font-bold text-main">Admin Password Reset</h2>
          </div>
          <p className="mt-2 text-sm text-muted">
            Save your new 16-character Offline Recovery Key safely. It is shown only once.
          </p>
          <div className="mt-4 rounded-lg border border-dashed border-primary-500 bg-primary-50/40 p-4 text-center font-mono text-lg font-bold tracking-widest text-primary-700">
            {freshKey}
          </div>
          <button
            type="button"
            onClick={() => applyTokenAndStatus(pendingAuth.token, pendingAuth.status)}
            className="btn-primary mt-5 w-full"
          >
            Continue to AutoCare Pro
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-app p-4">
      <div className="card-panel w-full max-w-md overflow-hidden">
        <div className="border-b border-border bg-subtle px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-600 text-white shadow-sm">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-main">AutoCare Pro</h1>
              <p className="text-xs text-muted">Administrator Lock Screen</p>
            </div>
          </div>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-500">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Admin Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                  <input
                    type="password"
                    autoFocus
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your Admin password"
                    className="input-field pl-9"
                  />
                </div>
              </div>

              <button type="submit" disabled={busy} className="btn-primary w-full">
                <ShieldCheck className="h-4 w-4" />
                {busy ? "Unlocking..." : "Unlock Workshop"}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setMode("recover_key");
                  }}
                  className="font-medium text-primary-600 hover:underline"
                >
                  Reset with 16-char Recovery Key
                </button>
                {status?.has_security_question && (
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setMode("recover_question");
                    }}
                    className="font-medium text-primary-600 hover:underline"
                  >
                    Use Security Question
                  </button>
                )}
              </div>
            </form>
          ) : (
            <form onSubmit={handleRecovery} className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-main">
                <KeyRound className="h-4 w-4 text-primary-600" />
                <span>
                  {mode === "recover_key"
                    ? "Offline Recovery Key Reset"
                    : "Security Question Reset"}
                </span>
              </div>

              {mode === "recover_key" ? (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    16-Character Recovery Key
                  </label>
                  <input
                    type="text"
                    required
                    value={recoveryKey}
                    onChange={(e) => setRecoveryKey(e.target.value.toUpperCase())}
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    className="input-field font-mono uppercase tracking-wider"
                  />
                </div>
              ) : (
                <div>
                  <p className="mb-2 rounded-lg bg-subtle px-3 py-2 text-xs font-medium text-main">
                    {status?.security_question}
                  </p>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Your Answer
                  </label>
                  <input
                    type="text"
                    required
                    value={securityAnswer}
                    onChange={(e) => setSecurityAnswer(e.target.value)}
                    placeholder="Enter security answer"
                    className="input-field"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  New Admin Password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 4 characters"
                  className="input-field"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="input-field"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setMode("login");
                  }}
                  className="btn-secondary flex-1"
                >
                  Back
                </button>
                <button type="submit" disabled={busy} className="btn-primary flex-1">
                  {busy ? "Resetting..." : "Reset Password"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};