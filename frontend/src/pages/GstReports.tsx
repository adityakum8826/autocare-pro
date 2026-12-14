import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Circle,
  FileDown,
  FileJson,
  FileSpreadsheet,
  RefreshCw,
} from "lucide-react";
import { api, downloadProtectedFile } from "../api/client";
import type { Gstr2bReport, Gstr3bSummary } from "../types";
import { formatINR } from "../utils/format";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

interface Gstr1Preview {
  gstin: string;
  fp: string;
  b2b: { ctin: string; inv: unknown[] }[];
  b2cl: { pos: string; inv: unknown[] }[];
  b2cs: { sply_ty: string; pos: string; rt: number; txval: number; camt?: number; samt?: number; iamt?: number }[];
  cdnr: { ctin: string; nt: unknown[] }[];
  hsn: { data: { hsn_sc: string; desc: string; uqc: string; qty: number; rt: number; txval: number; camt: number; samt: number; iamt: number }[] };
}

export const GstReports: React.FC = () => {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [tab, setTab] = useState<"gstr3b" | "gstr1" | "gstr2b">("gstr3b");

  const [gstr3b, setGstr3b] = useState<Gstr3bSummary | null>(null);
  const [gstr1, setGstr1] = useState<Gstr1Preview | null>(null);
  const [gstr2b, setGstr2b] = useState<Gstr2bReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = `month=${month}&year=${year}`;
      const [r3b, r1, r2b] = await Promise.all([
        api.get<Gstr3bSummary>(`/gst/gstr3b?${qs}`),
        api.get<Gstr1Preview>(`/gst/gstr1?${qs}`),
        api.get<Gstr2bReport>(`/gst/gstr2b?${qs}`),
      ]);
      setGstr3b(r3b);
      setGstr1(r1);
      setGstr2b(r2b);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load GST compliance data.");
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const periodTag = `${MONTHS[month - 1].slice(0, 3)}-${year}`;
  const qs = `month=${month}&year=${year}`;

  return (
    <div className="space-y-4">
      {/* Period Selector & CA Export Bar */}
      <div className="card-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="input-field w-40 text-xs"
          >
            {MONTHS.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="input-field w-28 text-xs"
          >
            {[year - 2, year - 1, year, year + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="btn-secondary px-2.5 py-2"
            title="Refresh GST Data"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              void downloadProtectedFile(`/gst/gstr1?${qs}&download=true`, `GSTR1_${periodTag}.json`)
            }
            className="btn-secondary text-xs"
          >
            <FileJson className="h-3.5 w-3.5" />
            GSTR-1 JSON
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadProtectedFile(`/gst/sales-report.pdf?${qs}`, `Sales_Report_${periodTag}.pdf`, true)
            }
            className="btn-secondary text-xs"
          >
            <FileDown className="h-3.5 w-3.5" />
            Sales PDF
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadProtectedFile(`/gst/sales-report.xlsx?${qs}`, `GST_Register_${periodTag}.xlsx`)
            }
            className="btn-secondary text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel Register
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadProtectedFile(`/gst/ca-bundle.zip?${qs}`, `CA_GST_Bundle_${periodTag}.zip`)
            }
            className="btn-primary text-xs"
          >
            <Archive className="h-3.5 w-3.5" />
            Monthly CA ZIP Bundle
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* Sub-Navigation */}
      <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab("gstr3b")}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === "gstr3b" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
          }`}
        >
          GSTR-3B (Rule 88A Set-Off)
        </button>
        <button
          type="button"
          onClick={() => setTab("gstr1")}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === "gstr1" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
          }`}
        >
          GSTR-1 Preview &amp; HSN
        </button>
        <button
          type="button"
          onClick={() => setTab("gstr2b")}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === "gstr2b" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
          }`}
        >
          GSTR-2B ITC Reconciliation
        </button>
      </div>

      {/* TAB 1: GSTR-3B & Rule 88A */}
      {tab === "gstr3b" && gstr3b && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card-panel p-4">
              <p className="text-xs text-muted">Taxable Outward Supplies</p>
              <p className="mt-1 text-xl font-bold text-main">
                {formatINR(gstr3b.taxable_outward_supplies)}
              </p>
            </div>
            <div className="card-panel p-4">
              <p className="text-xs text-muted">Total Output GST Liability</p>
              <p className="mt-1 text-xl font-bold text-amber-600">
                {formatINR(gstr3b.output_igst + gstr3b.output_cgst + gstr3b.output_sgst)}
              </p>
            </div>
            <div className="card-panel p-4">
              <p className="text-xs text-muted">Available Eligible ITC</p>
              <p className="mt-1 text-xl font-bold text-emerald-600">
                {formatINR(gstr3b.itc_igst + gstr3b.itc_cgst + gstr3b.itc_sgst)}
              </p>
            </div>
            <div className="card-panel p-4">
              <p className="text-xs text-muted">Net GST Payable in Cash</p>
              <p className="mt-1 text-xl font-bold text-rose-500">
                {formatINR(gstr3b.total_net_cash_payable)}
              </p>
            </div>
          </div>

          <div className="card-panel overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
                <tr>
                  <th className="px-4 py-3">Tax Head</th>
                  <th className="px-4 py-3 text-right">Output Liability</th>
                  <th className="px-4 py-3 text-right">Available ITC</th>
                  <th className="px-4 py-3 text-right">Net Cash Payable (Rule 88A)</th>
                  <th className="px-4 py-3 text-right">Closing ITC Carry-Forward</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <td className="px-4 py-3 font-semibold text-main">IGST</td>
                  <td className="px-4 py-3 text-right">{formatINR(gstr3b.output_igst)}</td>
                  <td className="px-4 py-3 text-right text-emerald-600">
                    {formatINR(gstr3b.itc_igst)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-rose-500">
                    {formatINR(gstr3b.net_cash_igst)}
                  </td>
                  <td className="px-4 py-3 text-right text-muted">
                    {formatINR(gstr3b.closing_itc_igst)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-main">CGST</td>
                  <td className="px-4 py-3 text-right">{formatINR(gstr3b.output_cgst)}</td>
                  <td className="px-4 py-3 text-right text-emerald-600">
                    {formatINR(gstr3b.itc_cgst)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-rose-500">
                    {formatINR(gstr3b.net_cash_cgst)}
                  </td>
                  <td className="px-4 py-3 text-right text-muted">
                    {formatINR(gstr3b.closing_itc_cgst)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-main">SGST</td>
                  <td className="px-4 py-3 text-right">{formatINR(gstr3b.output_sgst)}</td>
                  <td className="px-4 py-3 text-right text-emerald-600">
                    {formatINR(gstr3b.itc_sgst)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-rose-500">
                    {formatINR(gstr3b.net_cash_sgst)}
                  </td>
                  <td className="px-4 py-3 text-right text-muted">
                    {formatINR(gstr3b.closing_itc_sgst)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: GSTR-1 Preview & HSN Summary */}
      {tab === "gstr1" && gstr1 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="card-panel p-3.5">
              <p className="text-xs text-muted">B2B GSTIN Buyers</p>
              <p className="mt-1 text-lg font-bold text-main">{gstr1.b2b.length}</p>
            </div>
            <div className="card-panel p-3.5">
              <p className="text-xs text-muted">B2CL Large Inter-State</p>
              <p className="mt-1 text-lg font-bold text-main">{gstr1.b2cl.length}</p>
            </div>
            <div className="card-panel p-3.5">
              <p className="text-xs text-muted">B2CS Summary Buckets</p>
              <p className="mt-1 text-lg font-bold text-main">{gstr1.b2cs.length}</p>
            </div>
            <div className="card-panel p-3.5">
              <p className="text-xs text-muted">CDNR (B2B Notes)</p>
              <p className="mt-1 text-lg font-bold text-main">{gstr1.cdnr.length}</p>
            </div>
          </div>

          <div className="card-panel overflow-x-auto">
            <div className="border-b border-border bg-subtle px-4 py-2.5 text-xs font-bold text-main">
              HSN / SAC Summary ({gstr1.hsn.data.length} groups)
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-subtle/60 text-[11px] uppercase text-muted">
                <tr>
                  <th className="px-4 py-2.5">HSN/SAC</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Rate</th>
                  <th className="px-4 py-2.5 text-right">Taxable</th>
                  <th className="px-4 py-2.5 text-right">CGST</th>
                  <th className="px-4 py-2.5 text-right">SGST</th>
                  <th className="px-4 py-2.5 text-right">IGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {gstr1.hsn.data.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-muted">
                      No outward taxable supplies for {periodTag}.
                    </td>
                  </tr>
                ) : (
                  gstr1.hsn.data.map((row, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-main">{row.hsn_sc}</td>
                      <td className="px-4 py-2.5">{row.desc}</td>
                      <td className="px-4 py-2.5 text-right">
                        {row.qty} {row.uqc}
                      </td>
                      <td className="px-4 py-2.5 text-right">{row.rt}%</td>
                      <td className="px-4 py-2.5 text-right">{formatINR(row.txval)}</td>
                      <td className="px-4 py-2.5 text-right">{formatINR(row.camt)}</td>
                      <td className="px-4 py-2.5 text-right">{formatINR(row.samt)}</td>
                      <td className="px-4 py-2.5 text-right">{formatINR(row.iamt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: GSTR-2B Reconciliation */}
      {tab === "gstr2b" && gstr2b && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card-panel p-3.5">
              <p className="text-xs text-muted">Eligible ITC Total</p>
              <p className="mt-1 text-lg font-bold text-main">
                {formatINR(gstr2b.eligible_itc_total)}
              </p>
            </div>
            <div className="card-panel p-3.5">
              <p className="text-xs text-muted">Matched in GSTR-2B ({gstr2b.reconciled_count})</p>
              <p className="mt-1 text-lg font-bold text-emerald-600">
                {formatINR(gstr2b.reconciled_itc_total)}
              </p>
            </div>
            <div className="card-panel p-3.5">
              <p className="text-xs text-muted">Pending Match ({gstr2b.unreconciled_count})</p>
              <p className="mt-1 text-lg font-bold text-amber-600">
                {formatINR(gstr2b.pending_itc_total)}
              </p>
            </div>
          </div>

          <div className="card-panel overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
                <tr>
                  <th className="px-4 py-3">Bill Date &amp; No</th>
                  <th className="px-4 py-3">Supplier &amp; GSTIN</th>
                  <th className="px-4 py-3 text-right">Taxable</th>
                  <th className="px-4 py-3 text-right">ITC Tax</th>
                  <th className="px-4 py-3 text-center">GSTR-2B Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {gstr2b.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted">
                      No supplier bills recorded for {periodTag}.
                    </td>
                  </tr>
                ) : (
                  gstr2b.items.map((row) => (
                    <tr key={row.purchase_id}>
                      <td className="px-4 py-2.5">
                        <p className="font-mono font-semibold text-main">{row.bill_no}</p>
                        <p className="text-[11px] text-muted">{row.bill_date}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-main">{row.supplier_name}</p>
                        <p className="font-mono text-[11px] text-muted">
                          {row.supplier_gstin || "No GSTIN"}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-right">{formatINR(row.taxable_amount)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-emerald-600">
                        {formatINR(row.total_tax)}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.patch(`/purchases/${row.purchase_id}/reconcile`);
                            await loadReports();
                          }}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            row.reconciled_gstr2b
                              ? "bg-emerald-500/15 text-emerald-600"
                              : "bg-amber-500/15 text-amber-600"
                          }`}
                        >
                          {row.reconciled_gstr2b ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Circle className="h-3 w-3" />
                          )}
                          {row.reconciled_gstr2b ? "Reconciled" : "Mark Matched"}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default GstReports;