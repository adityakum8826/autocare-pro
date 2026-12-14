import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { api, downloadProtectedFile } from "../api/client";
import type { BackupLog, CloudSnapshot, CloudUpdateConfig, DatabaseStatus } from "../types";
import { formatBytes, formatDateTime } from "../utils/format";

export const BackupSync: React.FC = () => {
  const [status, setStatus] = useState<DatabaseStatus | null>(null);
  const [logs, setLogs] = useState<BackupLog[]>([]);
  const [cloudSnaps, setCloudSnaps] = useState<CloudSnapshot[]>([]);
  const [cloudCfg, setCloudCfg] = useState<CloudUpdateConfig>({
    github_repo: "",
    last_update_check: null,
    google_drive_enabled: false,
    google_drive_folder: "",
    auto_mirror_backups: false,
    max_cloud_snapshots: 20,
  });

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Tiered Database Reset controls
  const [resetTier, setResetTier] = useState<"transactions" | "business_data" | "factory">(
    "transactions"
  );
  const [resetConfirm, setResetConfirm] = useState("");

  const restoreUploadRef = useRef<HTMLInputElement>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [st, logList, snaps, cfg] = await Promise.all([
        api.get<DatabaseStatus>("/backups/status"),
        api.get<BackupLog[]>("/backups/logs"),
        api.get<CloudSnapshot[]>("/backups/cloud/snapshots"),
        api.get<CloudUpdateConfig>("/settings/cloud-update"),
      ]);
      setStatus(st);
      setLogs(logList);
      setCloudSnaps(snaps);
      setCloudCfg(cfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load backup & sync status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleLocalBackup = async () => {
    setBusyAction("local");
    setError("");
    try {
      const log = await api.post<BackupLog>(
        `/backups/local?notes=${encodeURIComponent("Manual local snapshot")}`
      );
      setNotice(`Local snapshot created: ${log.filename} (${formatBytes(log.size_bytes)})`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Local backup failed.");
    } finally {
      setBusyAction("");
    }
  };

  const handleSaveDriveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction("save_cfg");
    setError("");
    try {
      const saved = await api.put<CloudUpdateConfig>("/settings/cloud-update", {
        google_drive_enabled: cloudCfg.google_drive_enabled,
        google_drive_folder: cloudCfg.google_drive_folder.trim(),
        auto_mirror_backups: cloudCfg.auto_mirror_backups,
        max_cloud_snapshots: Number(cloudCfg.max_cloud_snapshots) || 20,
      });
      setCloudCfg(saved);
      setNotice("Google Drive sync settings saved.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save Google Drive configuration.");
    } finally {
      setBusyAction("");
    }
  };

  const handlePushDrive = async () => {
    setBusyAction("push");
    setError("");
    try {
      const log = await api.post<BackupLog>("/backups/cloud/push");
      setNotice(`Pushed snapshot to Google Drive: ${log.filename}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Drive push failed.");
    } finally {
      setBusyAction("");
    }
  };

  const handlePullLatestDrive = async () => {
    if (
      !window.confirm(
        "Pull and restore the latest snapshot from Google Drive? An automatic pre_restore safety backup of your current local DB will be created first."
      )
    ) {
      return;
    }
    setBusyAction("pull");
    setError("");
    try {
      const res = await api.post<{ restored_from: string; pre_restore_backup: string }>(
        "/backups/cloud/pull-latest"
      );
      setNotice(`Restored latest Drive snapshot. Safety backup saved at: ${res.pre_restore_backup}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to pull latest snapshot.");
    } finally {
      setBusyAction("");
    }
  };

  const handleRestorePath = async (backupPath: string, label: string) => {
    if (
      !window.confirm(
        `Restore database from "${label}"? Your current live database will be backed up automatically before restoring.`
      )
    ) {
      return;
    }
    setBusyAction("restore");
    setError("");
    try {
      const res = await api.post<{ pre_restore_backup: string }>("/backups/restore", {
        backup_path: backupPath,
      });
      setNotice(`Restored "${label}". Pre-restore safety backup: ${res.pre_restore_backup}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restore failed.");
    } finally {
      setBusyAction("");
    }
  };

  const handleRestoreUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (
      !window.confirm(
        `Validate and restore uploaded SQLite file "${file.name}"? A pre_restore safety backup will be created first.`
      )
    ) {
      e.target.value = "";
      return;
    }
    setBusyAction("upload_restore");
    setError("");
    try {
      const res = await api.upload<{ pre_restore_backup: string }>("/backups/restore-upload", file);
      setNotice(`Restored from ${file.name}. Safety backup: ${res.pre_restore_backup}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Uploaded file failed validation or restore.");
    } finally {
      setBusyAction("");
      e.target.value = "";
    }
  };

  const handleTieredReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetConfirm.trim() !== "RESET") {
      setError("You must type exact word RESET in uppercase to proceed.");
      return;
    }
    setBusyAction("reset");
    setError("");
    try {
      const res = await api.post<{ safety_backup: string }>("/backups/reset", {
        tier: resetTier,
        confirmation: resetConfirm.trim(),
      });
      setResetConfirm("");
      setNotice(`Database reset (${resetTier}) complete. Pre-reset backup: ${res.safety_backup}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Database reset failed.");
    } finally {
      setBusyAction("");
    }
  };

  return (
    <div className="space-y-5">
      {/* Alerts */}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-600">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Local SQLite Database Health & Actions */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card-panel space-y-3 p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-primary-600" />
              <div>
                <h2 className="text-sm font-bold text-main">Local SQLite Database (Isolated %APPDATA%)</h2>
                <p className="font-mono text-[11px] text-muted">{status?.db_path || "Loading..."}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleLocalBackup()}
                className="btn-primary text-xs"
              >
                <HardDrive className="h-3.5 w-3.5" />
                {busyAction === "local" ? "Snapshotting..." : "Create Local Snapshot"}
              </button>
              <input
                ref={restoreUploadRef}
                type="file"
                accept=".db,.sqlite,.sqlite3"
                onChange={(e) => void handleRestoreUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => restoreUploadRef.current?.click()}
                className="btn-secondary text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                Restore .db File
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="btn-secondary px-2.5 py-2"
                title="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-lg border border-border bg-subtle p-3">
              <p className="text-muted">Live DB Size</p>
              <p className="mt-1 text-base font-bold text-main">
                {formatBytes(status?.size_bytes || 0)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-subtle p-3">
              <p className="text-muted">Last Successful Backup</p>
              <p className="mt-1 text-xs font-semibold text-main">
                {formatDateTime(status?.last_backup_at)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-subtle p-3">
              <p className="text-muted">Backup Method</p>
              <p className="mt-1 text-xs font-semibold text-emerald-600">
                Atomic sqlite3.backup() + PRAGMA check
              </p>
            </div>
          </div>

          {/* Live Table Row Counts */}
          {status && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Table Record Counts
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 text-xs">
                {Object.entries(status.table_counts).map(([tbl, count]) => (
                  <div
                    key={tbl}
                    className="flex items-center justify-between rounded-md border border-border bg-subtle px-2.5 py-1.5"
                  >
                    <span className="truncate font-mono text-[11px] text-muted">{tbl}</span>
                    <span className="ml-2 font-bold text-main">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Google Drive Cloud Sync (15 GB Free) */}
        <form onSubmit={handleSaveDriveConfig} className="card-panel flex flex-col justify-between space-y-3 p-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Cloud className="h-5 w-5 text-primary-600" />
              <div>
                <h2 className="text-sm font-bold text-main">Google Drive Cloud Sync (15 GB Free)</h2>
                <p className="text-[11px] text-muted">
                  Uses Google Drive for Desktop — live DB is never edited inside Drive
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-subtle p-2.5 text-[11px]">
              <p className="font-semibold text-main">Auto-Detected Drive Folder:</p>
              <p className="mt-0.5 break-all font-mono text-muted">
                {status?.google_drive_detected_path || "Not detected (D:\\ to Z:\\My Drive)"}
              </p>
            </div>

            <div className="text-xs">
              <label className="mb-1 block font-medium text-muted">
                Custom Backup Folder (Optional Override)
              </label>
              <input
                value={cloudCfg.google_drive_folder}
                onChange={(e) =>
                  setCloudCfg({ ...cloudCfg, google_drive_folder: e.target.value })
                }
                placeholder="e.g., G:\My Drive\AutoCarePro Backups"
                className="input-field font-mono text-xs"
              />
            </div>

            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 text-main">
                <input
                  type="checkbox"
                  checked={cloudCfg.google_drive_enabled}
                  onChange={(e) =>
                    setCloudCfg({ ...cloudCfg, google_drive_enabled: e.target.checked })
                  }
                />
                Enable Google Drive Snapshot Sync
              </label>
              <label className="flex items-center gap-2 text-main">
                <input
                  type="checkbox"
                  checked={cloudCfg.auto_mirror_backups}
                  onChange={(e) =>
                    setCloudCfg({ ...cloudCfg, auto_mirror_backups: e.target.checked })
                  }
                />
                Auto-mirror local backups to Google Drive (keeps latest {cloudCfg.max_cloud_snapshots})
              </label>
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <button
              type="submit"
              disabled={busyAction === "save_cfg"}
              className="btn-secondary w-full text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              Save Drive Preferences
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handlePushDrive()}
                className="btn-primary text-xs"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                {busyAction === "push" ? "Pushing..." : "Push Snapshot"}
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction) || cloudSnaps.length === 0}
                onClick={() => void handlePullLatestDrive()}
                className="btn-secondary text-xs"
              >
                <CloudDownload className="h-3.5 w-3.5" />
                Pull Latest
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Historical Google Drive Snapshots & Local Backup Audit Trail */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Cloud Snapshots */}
        <div className="card-panel overflow-hidden">
          <div className="border-b border-border bg-subtle px-4 py-3 text-xs font-bold text-main">
            Google Drive Historical Snapshots ({cloudSnaps.length})
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-border text-xs">
            {cloudSnaps.length === 0 ? (
              <p className="p-6 text-center text-muted">
                No snapshots found in your Google Drive folder yet.
              </p>
            ) : (
              cloudSnaps.map((snap) => (
                <div
                  key={snap.path}
                  className="flex items-center justify-between gap-2 px-4 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-semibold text-main">{snap.filename}</p>
                    <p className="text-[11px] text-muted">
                      {formatDateTime(snap.modified_at)} • {formatBytes(snap.size_bytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleRestorePath(snap.path, snap.filename)}
                    className="btn-secondary shrink-0 px-2.5 py-1 text-[11px]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Local Backup Logs */}
        <div className="card-panel overflow-hidden">
          <div className="border-b border-border bg-subtle px-4 py-3 text-xs font-bold text-main">
            Backup Audit Log ({logs.length})
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-border text-xs">
            {logs.length === 0 ? (
              <p className="p-6 text-center text-muted">No backups created yet.</p>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-mono font-semibold text-main">{log.filename}</p>
                    <p className="text-[11px] text-muted">
                      <span className="uppercase font-semibold">{log.backup_type}</span> •{" "}
                      {formatDateTime(log.created_at)} • {formatBytes(log.size_bytes)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void downloadProtectedFile(`/backups/download/${log.id}`, log.filename)
                      }
                      className="rounded border border-border p-1 text-muted hover:text-main"
                      title="Download snapshot"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleRestorePath(log.path, log.filename)}
                      className="btn-secondary px-2 py-1 text-[11px]"
                    >
                      Restore
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Danger Zone: Tiered Resets behind Explicit RESET Confirmation */}
      <form
        onSubmit={handleTieredReset}
        className="card-panel border-rose-500/30 bg-rose-500/5 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-rose-600">
          <ShieldAlert className="h-5 w-5" />
          <div>
            <h3 className="text-sm font-bold">Danger Zone — Tiered Database Reset</h3>
            <p className="text-xs text-muted">
              A safety backup is automatically created before any reset executes.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3 text-xs">
          {(
            [
              [
                "transactions",
                "Transactions Only",
                "Clears invoices, payments, notes, job cards, purchases & expenses. Keeps customers, vehicles, parts & settings.",
              ],
              [
                "business_data",
                "All Business Data",
                "Clears all transactions + customers, vehicles, spare parts & service kits. Keeps shop settings & Admin lock.",
              ],
              [
                "factory",
                "Factory Reset",
                "Wipes every table including business settings, Admin password lock & cloud sync config.",
              ],
            ] as const
          ).map(([tier, title, desc]) => (
            <label
              key={tier}
              className={`cursor-pointer rounded-xl border p-3 transition ${
                resetTier === tier
                  ? "border-rose-500 bg-card shadow-sm"
                  : "border-border bg-card/60 hover:bg-card"
              }`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="radio"
                  name="resetTier"
                  checked={resetTier === tier}
                  onChange={() => setResetTier(tier)}
                />
                <span className="font-bold text-main">{title}</span>
              </div>
              <p className="mt-1.5 text-[11px] text-muted">{desc}</p>
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <AlertTriangle className="h-4 w-4 text-rose-500" />
          <input
            value={resetConfirm}
            onChange={(e) => setResetConfirm(e.target.value)}
            placeholder="Type RESET to confirm"
            className="input-field w-56 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={resetConfirm.trim() !== "RESET" || busyAction === "reset"}
            className="btn-danger text-xs"
          >
            {busyAction === "reset" ? "Resetting..." : "Execute Database Reset"}
          </button>
        </div>
      </form>
    </div>
  );
};

export default BackupSync;