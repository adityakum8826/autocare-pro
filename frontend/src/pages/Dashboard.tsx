import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CalendarClock,
  FileText,
  IndianRupee,
  PackageX,
  Plus,
  RefreshCw,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import type { DashboardSummary } from "../types";
import { formatDate, formatINR } from "../utils/format";

const CHART_COLORS = [
  "#0284c7",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ef4444",
  "#14b8a6",
  "#ec4899",
  "#6366f1",
];

const STATUS_BADGE: Record<string, string> = {
  paid: "bg-emerald-500/15 text-emerald-600",
  partial: "bg-amber-500/15 text-amber-600",
  unpaid: "bg-rose-500/15 text-rose-600",
  "Checked-In": "bg-slate-500/15 text-slate-600",
  Diagnosing: "bg-sky-500/15 text-sky-600",
  "Waiting for Parts": "bg-amber-500/15 text-amber-600",
  "In Repair": "bg-indigo-500/15 text-indigo-600",
  "Washing/QC": "bg-cyan-500/15 text-cyan-600",
  "Ready for Delivery": "bg-emerald-500/15 text-emerald-600",
  Delivered: "bg-emerald-600/15 text-emerald-700",
};

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.get<DashboardSummary>("/dashboard/summary");
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard summary.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading && !summary) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">
        Loading live workshop analytics...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-main">Workshop &amp; Financial Overview</h2>
          <p className="text-xs text-muted">
            Live metrics synced from Tax Invoices, Job Cards, Inventory, and Operating Expenses
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/job-cards")}
            className="btn-secondary text-xs"
          >
            <Wrench className="h-3.5 w-3.5" />
            New Job Card
          </button>
          <button
            type="button"
            onClick={() => navigate("/invoices/new")}
            className="btn-primary text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Invoice
          </button>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="btn-secondary px-2.5 py-2"
            title="Refresh Dashboard"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-500">
          {error}
        </div>
      )}

      {summary && (
        <>
          {/* Primary KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card-panel p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">Total Revenue</span>
                <IndianRupee className="h-4 w-4 text-primary-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-main">
                {formatINR(summary.total_revenue)}
              </p>
              <p className="mt-1 text-xs text-muted">
                This month: <strong className="text-main">{formatINR(summary.month_revenue)}</strong> ({summary.invoice_count} invoices)
              </p>
            </div>

            <div className="card-panel p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">Estimated Net Profit</span>
                <TrendingUp className="h-4 w-4 text-emerald-500" />
              </div>
              <p
                className={`mt-2 text-2xl font-bold ${
                  summary.estimated_net_profit >= 0 ? "text-emerald-600" : "text-rose-500"
                }`}
              >
                {formatINR(summary.estimated_net_profit)}
              </p>
              <p className="mt-1 text-xs text-muted">
                Operating expenses: <strong className="text-main">{formatINR(summary.total_expenses)}</strong>
              </p>
            </div>

            <div
              onClick={() => navigate("/invoices")}
              className="card-panel cursor-pointer p-4 transition hover:border-primary-500/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">Pending Receivables</span>
                <Wallet className="h-4 w-4 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-amber-600">
                {formatINR(summary.pending_receivables)}
              </p>
              <p className="mt-1 text-xs text-muted">Unpaid &amp; partial customer balances</p>
            </div>

            <div
              onClick={() => navigate("/job-cards")}
              className="card-panel cursor-pointer p-4 transition hover:border-primary-500/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">Active Workshop Bays</span>
                <Wrench className="h-4 w-4 text-sky-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-main">{summary.active_job_cards}</p>
              <p className="mt-1 text-xs text-muted">
                Vehicles due for service: <strong className="text-sky-600">{summary.service_due_count}</strong>
              </p>
            </div>
          </div>

          {/* Secondary Operational Strip */}
          <div className="grid gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => navigate("/products")}
              className="card-panel flex items-center justify-between p-3.5 text-left transition hover:border-amber-500/40"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs text-muted">Low Stock Parts</p>
                  <p className="text-base font-bold text-main">{summary.low_stock_count}</p>
                </div>
              </div>
              <span className="text-xs font-medium text-primary-600">Restock &rarr;</span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/products")}
              className="card-panel flex items-center justify-between p-3.5 text-left transition hover:border-rose-500/40"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500/15 text-rose-600">
                  <PackageX className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs text-muted">Out of Stock Parts</p>
                  <p className="text-base font-bold text-main">{summary.out_of_stock_count}</p>
                </div>
              </div>
              <span className="text-xs font-medium text-primary-600">View &rarr;</span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/customers")}
              className="card-panel flex items-center justify-between p-3.5 text-left transition hover:border-sky-500/40"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600">
                  <CalendarClock className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs text-muted">Service Due (7 Days)</p>
                  <p className="text-base font-bold text-main">{summary.service_due_count}</p>
                </div>
              </div>
              <span className="text-xs font-medium text-primary-600">Follow Up &rarr;</span>
            </button>
          </div>

          {/* Analytics Charts */}
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="card-panel p-4 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-main">6-Month Revenue, Profit &amp; Expenses</h3>
                <span className="text-xs text-muted">INR (₹)</span>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.revenue_trend}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: number) => formatINR(val)}
                      contentStyle={{
                        borderRadius: "10px",
                        border: "1px solid rgb(var(--border-color))",
                        backgroundColor: "rgb(var(--bg-card))",
                        color: "rgb(var(--text-main))",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="revenue" name="Revenue" fill="#0284c7" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="profit" name="Net Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-panel p-4">
              <h3 className="mb-3 text-sm font-bold text-main">Sales by Spare Part Category</h3>
              {summary.category_breakdown.length === 0 ? (
                <div className="flex h-72 items-center justify-center text-center text-xs text-muted">
                  Create your first Tax Invoice to visualize category revenue.
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={summary.category_breakdown}
                        dataKey="amount"
                        nameKey="category"
                        cx="50%"
                        cy="46%"
                        innerRadius={52}
                        outerRadius={84}
                        paddingAngle={2}
                      >
                        {summary.category_breakdown.map((entry, idx) => (
                          <Cell
                            key={entry.category}
                            fill={CHART_COLORS[idx % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: number) => formatINR(val)} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Recent Invoices & Active Job Cards */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card-panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-subtle px-4 py-3">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary-600" />
                  <h3 className="text-sm font-bold text-main">Recent Tax Invoices</h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/invoices")}
                  className="text-xs font-semibold text-primary-600 hover:underline"
                >
                  View All
                </button>
              </div>
              <div className="divide-y divide-border">
                {summary.recent_invoices.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-muted">
                    No invoices recorded yet.
                  </p>
                ) : (
                  summary.recent_invoices.map((inv) => (
                    <div
                      key={inv.id}
                      onClick={() => navigate("/invoices")}
                      className="flex cursor-pointer items-center justify-between px-4 py-3 text-xs transition hover:bg-subtle"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-main">
                          {inv.invoice_no}{" "}
                          {inv.vehicle_reg_no && (
                            <span className="ml-1 rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted">
                              {inv.vehicle_reg_no}
                            </span>
                          )}
                        </p>
                        <p className="truncate text-muted">
                          {inv.customer_name} • {formatDate(inv.issue_date)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-main">{formatINR(inv.grand_total)}</p>
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            STATUS_BADGE[inv.status] || "bg-subtle text-muted"
                          }`}
                        >
                          {inv.status}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="card-panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-subtle px-4 py-3">
                <div className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-primary-600" />
                  <h3 className="text-sm font-bold text-main">Recent Workshop Job Cards</h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/job-cards")}
                  className="text-xs font-semibold text-primary-600 hover:underline"
                >
                  Open Bay Board
                </button>
              </div>
              <div className="divide-y divide-border">
                {summary.recent_job_cards.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-muted">
                    No workshop job cards yet.
                  </p>
                ) : (
                  summary.recent_job_cards.map((jc) => (
                    <div
                      key={jc.id}
                      onClick={() => navigate("/job-cards")}
                      className="flex cursor-pointer items-center justify-between px-4 py-3 text-xs transition hover:bg-subtle"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-main">
                          {jc.job_card_no} —{" "}
                          <span className="font-mono text-primary-600">{jc.vehicle_reg_no}</span>
                        </p>
                        <p className="truncate text-muted">
                          {jc.customer_name} • {jc.vehicle_make_model || "Vehicle"}{" "}
                          {jc.mechanic_assigned ? `• Mech: ${jc.mechanic_assigned}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            STATUS_BADGE[jc.status] || "bg-subtle text-muted"
                          }`}
                        >
                          {jc.status}
                        </span>
                        <p className="mt-0.5 font-medium text-muted">
                          Est: {formatINR(jc.estimated_cost)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Dashboard;