import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  DownloadCloud,
  GitBranch,
  History,
  RefreshCw,
  Rocket,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { UpdateCheckResult, UpdateInfo } from "../types";
import { formatDateTime } from "../utils/format";

export const Updates: React.FC = () => {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [repoInput, setRepoInput] = useState("");
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [savingRepo, setSavingRepo] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadInfo = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.get<UpdateInfo>("/updates/info");
      setInfo(data);
      setRepoInput(data.github_repo || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load update info.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const handleSaveRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRepo(true);
    setError("");
    try {
      await api.put("/settings/cloud-update", { github_repo: repoInput.trim() });
      setNotice("GitHub Releases repository saved.");
      await loadInfo();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save repository.");
    } finally {
      setSavingRepo(false);
    }
  };

  const handleCheckUpdates = async () => {
    setChecking(true);
    setError("");
    setNotice("");
    try {
      const qs = repoInput.trim() ? `?repo=${encodeURIComponent(repoInput.trim())}` : "";
      const res = await api.get<UpdateCheckResult>(`/updates/check${qs}`);
      setCheckResult(res);
      if (res.error) {
        setError(res.error);
      } else if (res.update_available) {
        setNotice(`New version v${res.latest_version} is available!`);
      } else {
        setNotice(`You are on the latest version (v${res.current_version}).`);
      }
      await loadInfo();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update check failed.");
    } finally {
      setChecking(false);
    }
  };

  const handleDownloadUpdate = async () => {
    if (!checkResult?.download_url) return;
    setDownloading(true);
    setError("");
    try {
      const res = await api.post<{ downloaded_path: string; launched: boolean }>(
        "/updates/download",
        {
          download_url: checkResult.download_url,
          asset_name: checkResult.asset_name || `AutoCarePro_v${checkResult.latest_version}.exe`,
          launch: true,
        }
      );
      setNotice(
        res.launched
          ? `Installer downloaded and launched from ${res.downloaded_path}. Your data in %APPDATA% is preserved.`
          : `Installer downloaded to ${res.downloaded_path}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download installer.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-5">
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

      {/* Installed Version & GitHub Check Panel */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card-panel space-y-4 p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-600/15 text-primary-600">
                <DownloadCloud className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-main">
                  {info?.display_name || "AutoCare Pro"}{" "}
                  <span className="ml-1 rounded-md bg-primary-600 px-2 py-0.5 font-mono text-xs text-white">
                    v{info?.version || "1.0.0"}
                  </span>
                </h2>
                <p className="text-xs text-muted">
                  Last checked: {formatDateTime(info?.last_update_check)}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={checking || loading}
              onClick={() => void handleCheckUpdates()}
              className="btn-primary text-xs"
            >
              <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
              {checking ? "Checking GitHub..." : "Check for Updates"}
            </button>
          </div>

          {/* Update Check Result Banner */}
          {checkResult && !checkResult.error && (
            <div
              className={`rounded-xl border p-4 text-xs ${
                checkResult.update_available
                  ? "border-primary-500/40 bg-primary-500/10"
                  : "border-emerald-500/30 bg-emerald-500/10"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {checkResult.update_available ? (
                    <Rocket className="h-5 w-5 text-primary-600" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  )}
                  <div>
                    <p className="text-sm font-bold text-main">
                      {checkResult.update_available
                        ? `Update Available: ${checkResult.release_name || `v${checkResult.latest_version}`}`
                        : `AutoCare Pro v${checkResult.current_version} is up to date`}
                    </p>
                    {checkResult.published_at && (
                      <p className="text-[11px] text-muted">
                        Published: {formatDateTime(checkResult.published_at)}
                      </p>
                    )}
                  </div>
                </div>

                {checkResult.update_available && checkResult.download_url && (
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={() => void handleDownloadUpdate()}
                    className="btn-primary text-xs"
                  >
                    <DownloadCloud className="h-4 w-4" />
                    {downloading
                      ? "Downloading Installer..."
                      : `Download & Upgrade (${checkResult.asset_name})`}
                  </button>
                )}
              </div>

              {checkResult.release_notes && (
                <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-border bg-card p-3 font-sans text-xs text-main">
                  {checkResult.release_notes}
                </pre>
              )}
            </div>
          )}
        </div>

        {/* GitHub Releases Repository Config */}
        <form onSubmit={handleSaveRepo} className="card-panel flex flex-col justify-between space-y-3 p-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-primary-600" />
              <h3 className="text-sm font-bold text-main">GitHub Releases Source</h3>
            </div>
            <p className="text-xs text-muted">
              Free public updates via{" "}
              <code className="rounded bg-subtle px-1 py-0.5 font-mono text-[11px]">
                api.github.com/repos/&lt;owner&gt;/&lt;repo&gt;/releases
              </code>
              . Zero server hosting fees.
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Repository (owner/repo)
              </label>
              <input
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="e.g., adityakum8826/autocare-pro"
                className="input-field font-mono text-xs"
              />
            </div>
          </div>

          <button type="submit" disabled={savingRepo} className="btn-secondary w-full text-xs">
            <Save className="h-3.5 w-3.5" />
            {savingRepo ? "Saving..." : "Save Repository"}
          </button>
        </form>
      </div>

      {/* What's New Release Timeline */}
      <div className="card-panel overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border bg-subtle px-5 py-3">
          <History className="h-4 w-4 text-primary-600" />
          <h3 className="text-sm font-bold text-main">What&apos;s New — Release Timeline</h3>
        </div>
        <div className="divide-y divide-border p-5">
          {(info?.releases || []).map((rel) => (
            <div key={rel.version} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-600/15 px-2.5 py-0.5 font-mono text-xs font-bold text-primary-600">
                  <Sparkles className="h-3 w-3" />v{rel.version}
                </span>
                <span className="text-sm font-bold text-main">{rel.title}</span>
                <span className="text-xs text-muted">• {rel.date}</span>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
                {rel.notes.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Updates;