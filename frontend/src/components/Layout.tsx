import React, { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  DownloadCloud,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Lock,
  Package,
  Palette,
  Plus,
  Receipt,
  Settings,
  Users,
  Wrench,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { NotificationBell } from "./NotificationBell";

const APP_VERSION_LABEL = "v1.0.0";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/job-cards", label: "Job Cards", icon: Wrench },
  { to: "/invoices", label: "Invoices & Estimates", icon: FileText },
  { to: "/products", label: "Parts & Service Kits", icon: Package },
  { to: "/customers", label: "Customers & Vehicles", icon: Users },
  { to: "/purchases", label: "Purchases & Expenses", icon: Receipt },
  { to: "/gst-reports", label: "GST & CA Reports", icon: FileSpreadsheet },
  { to: "/backup-sync", label: "Backup & Drive Sync", icon: CloudUpload },
  { to: "/updates", label: "Updates", icon: DownloadCloud },
  { to: "/settings", label: "Settings", icon: Settings },
];

export const Layout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, setTheme, themes } = useTheme();
  const { status, lockNow } = useAuth();

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (paletteRef.current && !paletteRef.current.contains(e.target as Node)) {
        setPaletteOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) || NAV_ITEMS[0];

  const lightThemes = themes.filter((t) => t.mode === "light");
  const darkThemes = themes.filter((t) => t.mode === "dark");

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-app text-main">
      {/* Collapsible Sidebar */}
      <aside
        className={`no-print flex shrink-0 flex-col border-r border-border bg-sidebar transition-all duration-200 ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-border px-3.5">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white shadow-sm">
              <Wrench className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight text-main">AutoCare Pro</p>
                <p className="truncate text-[11px] text-muted">Workshop &amp; GST Suite</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-muted transition hover:bg-subtle hover:text-main"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={collapsed ? label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-primary-600 text-white shadow-sm"
                    : "text-muted hover:bg-subtle hover:text-main"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* Sidebar Footer Version Label (SRS Section 7) */}
        <div className="border-t border-border px-3.5 py-3">
          {collapsed ? (
            <p className="text-center font-mono text-[10px] font-semibold text-muted">
              {APP_VERSION_LABEL}
            </p>
          ) : (
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-main">Admin Mode</span>
              <span className="rounded-md bg-subtle px-2 py-0.5 font-mono text-[11px] text-muted">
                {APP_VERSION_LABEL}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header */}
        <header className="no-print flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-5">
          <div>
            <h1 className="text-base font-bold text-main">
              {location.pathname.startsWith("/invoices/new")
                ? "Create Tax Invoice / Quotation"
                : currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate("/invoices/new")}
              className="btn-primary py-1.5 text-xs"
            >
              <Plus className="h-4 w-4" />
              New Invoice
            </button>

            {/* 8-Theme Palette Dropdown (SRS FR-07) */}
            <div ref={paletteRef} className="relative">
              <button
                type="button"
                onClick={() => setPaletteOpen((o) => !o)}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-main transition hover:bg-subtle"
                title="Switch App Theme"
              >
                <Palette className="h-4 w-4 text-primary-600" />
                <span className="hidden sm:inline">Theme</span>
              </button>

              {paletteOpen && (
                <div className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-border bg-card p-3 shadow-xl">
                  <p className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                    Light Themes
                  </p>
                  <div className="space-y-1">
                    {lightThemes.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setTheme(t.id);
                          setPaletteOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                          theme === t.id
                            ? "bg-primary-600 text-white"
                            : "text-main hover:bg-subtle"
                        }`}
                      >
                        <span>{t.name}</span>
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/50 shadow-sm"
                          style={{ backgroundColor: t.swatch }}
                        />
                      </button>
                    ))}
                  </div>

                  <p className="mb-1.5 mt-3 px-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                    Dark Themes
                  </p>
                  <div className="space-y-1">
                    {darkThemes.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setTheme(t.id);
                          setPaletteOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                          theme === t.id
                            ? "bg-primary-600 text-white"
                            : "text-main hover:bg-subtle"
                        }`}
                      >
                        <span>{t.name}</span>
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/50 shadow-sm"
                          style={{ backgroundColor: t.swatch }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <NotificationBell />

            {status?.lock_enabled && (
              <button
                type="button"
                onClick={() => void lockNow()}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-muted transition hover:bg-subtle hover:text-main"
                title="Lock Application"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 overflow-y-auto p-5">
          <Outlet />
        </main>
      </div>
    </div>
  );
};