import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  DatabaseBackup,
  FileWarning,
  PackageX,
  RefreshCw,
} from "lucide-react";
import { api } from "../api/client";
import type { NotificationItem } from "../types";

interface NotificationsResponse {
  unread_count: number;
  items: NotificationItem[];
}

export const NotificationBell: React.FC = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.get<NotificationsResponse>("/reports/notifications");
      setItems(data.items || []);
    } catch {
      // Ignore transient poll errors while offline/reloading
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + 30-second auto-poll per SRS FR-01
  useEffect(() => {
    void fetchNotifications();
    const intervalId = window.setInterval(() => {
      void fetchNotifications();
    }, 30_000);
    return () => window.clearInterval(intervalId);
  }, [fetchNotifications]);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  const renderIcon = (cat: NotificationItem["category"]) => {
    switch (cat) {
      case "overdue":
        return <FileWarning className="h-4 w-4 shrink-0 text-rose-500" />;
      case "low_stock":
        return <PackageX className="h-4 w-4 shrink-0 text-amber-500" />;
      case "service_due":
        return <CalendarClock className="h-4 w-4 shrink-0 text-sky-500" />;
      case "gst":
        return <AlertTriangle className="h-4 w-4 shrink-0 text-indigo-500" />;
      case "backup":
        return <DatabaseBackup className="h-4 w-4 shrink-0 text-emerald-500" />;
      default:
        return <Bell className="h-4 w-4 shrink-0 text-primary-500" />;
    }
  };

  const severityBadge = (severity: NotificationItem["severity"]) => {
    if (severity === "danger") return "border-l-rose-500";
    if (severity === "warning") return "border-l-amber-500";
    return "border-l-primary-500";
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-main transition hover:bg-subtle"
        title="Live Workshop & GST Alerts"
      >
        <Bell className="h-4 w-4" />
        {items.length > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {items.length > 99 ? "99+" : items.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-96 overflow-hidden rounded-xl border border-border bg-card shadow-xl">
          <div className="flex items-center justify-between border-b border-border bg-subtle px-4 py-2.5">
            <div>
              <p className="text-sm font-semibold text-main">Live Alerts</p>
              <p className="text-[11px] text-muted">Auto-refreshes every 30s</p>
            </div>
            <button
              type="button"
              onClick={() => void fetchNotifications()}
              className="rounded-md p-1.5 text-muted transition hover:bg-card hover:text-main"
              title="Refresh alerts"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-border">
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                <p className="text-sm font-medium text-main">All clear!</p>
                <p className="text-xs text-muted">
                  No overdue dues, low-stock parts, pending service reminders, or backup alerts.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate(item.link);
                  }}
                  className={`flex w-full items-start gap-3 border-l-4 px-4 py-3 text-left transition hover:bg-subtle ${severityBadge(
                    item.severity
                  )}`}
                >
                  <div className="mt-0.5">{renderIcon(item.category)}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-main">{item.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{item.message}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};