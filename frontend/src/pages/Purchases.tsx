import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Circle, Edit3, Plus, Search, Trash2, X } from "lucide-react";
import { api } from "../api/client";
import type { Expense, Purchase } from "../types";
import { formatDate, formatINR, todayISO } from "../utils/format";

const EXPENSE_CATEGORIES = [
  "Workshop Rent",
  "Electricity & Water",
  "Mechanic Salaries",
  "Tools & Equipment",
  "Consumables & Cleaning",
  "Freight & Transport",
  "General",
];

const EMPTY_PURCHASE = {
  supplier_name: "",
  supplier_gstin: "",
  supplier_phone: "",
  supplier_state_code: "",
  bill_no: "",
  bill_date: todayISO(),
  taxable_amount: 0,
  gst_rate: 18,
  cgst_amount: 0,
  sgst_amount: 0,
  igst_amount: 0,
  itc_eligible: true,
  reconciled_gstr2b: false,
  payment_status: "paid" as "paid" | "unpaid" | "partial",
  notes: "",
};

const EMPTY_EXPENSE = {
  title: "",
  category: "General",
  amount: 0,
  payment_method: "Cash",
  expense_date: todayISO(),
  reference_no: "",
  notes: "",
};

export const Purchases: React.FC = () => {
  const [tab, setTab] = useState<"purchases" | "expenses">("purchases");
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Purchase modal
  const [purModalOpen, setPurModalOpen] = useState(false);
  const [editingPur, setEditingPur] = useState<Purchase | null>(null);
  const [purForm, setPurForm] = useState(EMPTY_PURCHASE);

  // Expense modal
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [editingExp, setEditingExp] = useState<Expense | null>(null);
  const [expForm, setExpForm] = useState(EMPTY_EXPENSE);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const q = encodeURIComponent(search.trim());
      const [purData, expData] = await Promise.all([
        api.get<Purchase[]>(`/purchases?q=${q}`),
        api.get<Expense[]>(`/expenses?q=${q}`),
      ]);
      setPurchases(purData);
      setExpenses(expData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load purchases & expenses.");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadData(), 180);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const totalPurchaseVal = purchases.reduce((sum, p) => sum + p.total_amount, 0);
  const totalItc = purchases
    .filter((p) => p.itc_eligible)
    .reduce((sum, p) => sum + p.cgst_amount + p.sgst_amount + p.igst_amount, 0);
  const totalExpensesVal = expenses.reduce((sum, e) => sum + e.amount, 0);

  const savePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      if (editingPur) {
        await api.put(`/purchases/${editingPur.id}`, {
          supplier_name: purForm.supplier_name,
          supplier_gstin: purForm.supplier_gstin,
          supplier_phone: purForm.supplier_phone,
          supplier_state_code: purForm.supplier_state_code,
          bill_no: purForm.bill_no,
          bill_date: purForm.bill_date,
          taxable_amount: purForm.taxable_amount,
          cgst_amount: purForm.cgst_amount,
          sgst_amount: purForm.sgst_amount,
          igst_amount: purForm.igst_amount,
          itc_eligible: purForm.itc_eligible,
          reconciled_gstr2b: purForm.reconciled_gstr2b,
          payment_status: purForm.payment_status,
          notes: purForm.notes,
        });
      } else {
        await api.post("/purchases", purForm);
      }
      setPurModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save purchase bill.");
    }
  };

  const saveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      if (editingExp) {
        await api.put(`/expenses/${editingExp.id}`, expForm);
      } else {
        await api.post("/expenses", expForm);
      }
      setExpModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save expense.");
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card-panel p-3.5">
          <p className="text-xs text-muted">Total Supplier Purchases</p>
          <p className="mt-1 text-xl font-bold text-main">{formatINR(totalPurchaseVal)}</p>
        </div>
        <div className="card-panel p-3.5">
          <p className="text-xs text-muted">Eligible Input Tax Credit (ITC)</p>
          <p className="mt-1 text-xl font-bold text-emerald-600">{formatINR(totalItc)}</p>
        </div>
        <div className="card-panel p-3.5">
          <p className="text-xs text-muted">Total Operating Expenses</p>
          <p className="mt-1 text-xl font-bold text-rose-500">{formatINR(totalExpensesVal)}</p>
        </div>
      </div>

      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setTab("purchases")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "purchases" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Supplier Bills / ITC ({purchases.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("expenses")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "expenses" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Operating Expenses ({expenses.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === "purchases" ? "Search supplier, GSTIN, bill #..." : "Search expenses..."
              }
              className="input-field pl-9"
            />
          </div>
          {tab === "purchases" ? (
            <button
              type="button"
              onClick={() => {
                setEditingPur(null);
                setPurForm(EMPTY_PURCHASE);
                setPurModalOpen(true);
              }}
              className="btn-primary text-xs"
            >
              <Plus className="h-4 w-4" />
              Add Supplier Bill
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingExp(null);
                setExpForm(EMPTY_EXPENSE);
                setExpModalOpen(true);
              }}
              className="btn-primary text-xs"
            >
              <Plus className="h-4 w-4" />
              Add Expense
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* Tables */}
      {tab === "purchases" ? (
        <div className="card-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Bill Date &amp; No</th>
                <th className="px-4 py-3">Supplier &amp; GSTIN</th>
                <th className="px-4 py-3 text-right">Taxable</th>
                <th className="px-4 py-3 text-right">GST (ITC)</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-center">GSTR-2B</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    Loading purchases...
                  </td>
                </tr>
              ) : purchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    No supplier purchase bills recorded yet.
                  </td>
                </tr>
              ) : (
                purchases.map((p) => {
                  const tax = p.cgst_amount + p.sgst_amount + p.igst_amount;
                  return (
                    <tr key={p.id} className="hover:bg-subtle/60">
                      <td className="px-4 py-3">
                        <p className="font-mono font-bold text-main">{p.bill_no}</p>
                        <p className="text-[11px] text-muted">{formatDate(p.bill_date)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-main">{p.supplier_name}</p>
                        <p className="font-mono text-[11px] text-muted">
                          {p.supplier_gstin || "Unregistered"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">{formatINR(p.taxable_amount)}</td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-semibold text-emerald-600">{formatINR(tax)}</p>
                        <p className="text-[10px] text-muted">
                          {p.itc_eligible ? "ITC Eligible" : "Ineligible"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-main">
                        {formatINR(p.total_amount)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.patch(`/purchases/${p.id}/reconcile`);
                            await loadData();
                          }}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            p.reconciled_gstr2b
                              ? "bg-emerald-500/15 text-emerald-600"
                              : "bg-amber-500/15 text-amber-600"
                          }`}
                        >
                          {p.reconciled_gstr2b ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Circle className="h-3 w-3" />
                          )}
                          {p.reconciled_gstr2b ? "Matched" : "Pending"}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPur(p);
                              setPurForm({
                                supplier_name: p.supplier_name,
                                supplier_gstin: p.supplier_gstin,
                                supplier_phone: p.supplier_phone,
                                supplier_state_code: p.supplier_state_code,
                                bill_no: p.bill_no,
                                bill_date: p.bill_date,
                                taxable_amount: p.taxable_amount,
                                gst_rate: 0,
                                cgst_amount: p.cgst_amount,
                                sgst_amount: p.sgst_amount,
                                igst_amount: p.igst_amount,
                                itc_eligible: p.itc_eligible,
                                reconciled_gstr2b: p.reconciled_gstr2b,
                                payment_status: p.payment_status,
                                notes: p.notes,
                              });
                              setPurModalOpen(true);
                            }}
                            className="rounded border border-border p-1 text-muted hover:text-main"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm(`Delete bill ${p.bill_no}?`)) return;
                              await api.delete(`/purchases/${p.id}`);
                              await loadData();
                            }}
                            className="rounded border border-border p-1 text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Expense Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Method &amp; Ref</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {expenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    No shop operating expenses recorded yet.
                  </td>
                </tr>
              ) : (
                expenses.map((ex) => (
                  <tr key={ex.id} className="hover:bg-subtle/60">
                    <td className="px-4 py-3">{formatDate(ex.expense_date)}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-main">{ex.title}</p>
                      {ex.notes && <p className="text-[11px] text-muted">{ex.notes}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-subtle px-2 py-0.5 text-[11px] font-medium text-main">
                        {ex.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {ex.payment_method} {ex.reference_no ? `• ${ex.reference_no}` : ""}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-rose-500">
                      {formatINR(ex.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExp(ex);
                            setExpForm({
                              title: ex.title,
                              category: ex.category,
                              amount: ex.amount,
                              payment_method: ex.payment_method,
                              expense_date: ex.expense_date,
                              reference_no: ex.reference_no,
                              notes: ex.notes,
                            });
                            setExpModalOpen(true);
                          }}
                          className="rounded border border-border p-1 text-muted hover:text-main"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`Delete expense "${ex.title}"?`)) return;
                            await api.delete(`/expenses/${ex.id}`);
                            await loadData();
                          }}
                          className="rounded border border-border p-1 text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Supplier Purchase Modal */}
      {purModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={savePurchase}
            className="card-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                {editingPur ? "Edit Supplier Purchase Bill" : "Record Supplier Purchase Bill (ITC)"}
              </h3>
              <button type="button" onClick={() => setPurModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="grid gap-3 p-5 text-xs sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-muted">Supplier Name *</label>
                <input
                  required
                  value={purForm.supplier_name}
                  onChange={(e) => setPurForm({ ...purForm, supplier_name: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Supplier GSTIN</label>
                <input
                  value={purForm.supplier_gstin}
                  onChange={(e) =>
                    setPurForm({ ...purForm, supplier_gstin: e.target.value.toUpperCase() })
                  }
                  placeholder="15-char GSTIN"
                  className="input-field font-mono uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Invoice / Bill No. *</label>
                <input
                  required
                  value={purForm.bill_no}
                  onChange={(e) => setPurForm({ ...purForm, bill_no: e.target.value })}
                  className="input-field font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Bill Date *</label>
                <input
                  type="date"
                  required
                  value={purForm.bill_date}
                  onChange={(e) => setPurForm({ ...purForm, bill_date: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Taxable Value (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={purForm.taxable_amount}
                  onChange={(e) =>
                    setPurForm({ ...purForm, taxable_amount: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              {!editingPur && (
                <div>
                  <label className="mb-1 block font-medium text-muted">
                    Auto-Calculate GST Rate (%)
                  </label>
                  <select
                    value={purForm.gst_rate}
                    onChange={(e) => setPurForm({ ...purForm, gst_rate: Number(e.target.value) })}
                    className="input-field"
                  >
                    {[0, 5, 12, 18, 28].map((r) => (
                      <option key={r} value={r}>
                        {r}% (auto-splits CGST+SGST or IGST)
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium text-muted">Manual CGST (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={purForm.cgst_amount}
                  onChange={(e) =>
                    setPurForm({ ...purForm, cgst_amount: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Manual SGST (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={purForm.sgst_amount}
                  onChange={(e) =>
                    setPurForm({ ...purForm, sgst_amount: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Manual IGST (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={purForm.igst_amount}
                  onChange={(e) =>
                    setPurForm({ ...purForm, igst_amount: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Payment Status</label>
                <select
                  value={purForm.payment_status}
                  onChange={(e) =>
                    setPurForm({
                      ...purForm,
                      payment_status: e.target.value as "paid" | "unpaid" | "partial",
                    })
                  }
                  className="input-field"
                >
                  <option value="paid">Paid</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="partial">Partial</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex gap-6 pt-1">
                <label className="flex items-center gap-2 text-main">
                  <input
                    type="checkbox"
                    checked={purForm.itc_eligible}
                    onChange={(e) => setPurForm({ ...purForm, itc_eligible: e.target.checked })}
                  />
                  Eligible for Input Tax Credit (ITC)
                </label>
                <label className="flex items-center gap-2 text-main">
                  <input
                    type="checkbox"
                    checked={purForm.reconciled_gstr2b}
                    onChange={(e) =>
                      setPurForm({ ...purForm, reconciled_gstr2b: e.target.checked })
                    }
                  />
                  Reconciled in GSTR-2B
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-medium text-muted">Notes</label>
                <input
                  value={purForm.notes}
                  onChange={(e) => setPurForm({ ...purForm, notes: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setPurModalOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save Purchase Bill
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Expense Modal */}
      {expModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form onSubmit={saveExpense} className="card-panel w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                {editingExp ? "Edit Expense" : "Record Operating Expense"}
              </h3>
              <button type="button" onClick={() => setExpModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="grid gap-3 p-5 text-xs sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-medium text-muted">Expense Title *</label>
                <input
                  required
                  value={expForm.title}
                  onChange={(e) => setExpForm({ ...expForm, title: e.target.value })}
                  placeholder="e.g., Monthly Workshop Electricity Bill"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Category</label>
                <select
                  value={expForm.category}
                  onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                  className="input-field"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Amount (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  required
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) || 0 })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Date *</label>
                <input
                  type="date"
                  required
                  value={expForm.expense_date}
                  onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Payment Method</label>
                <select
                  value={expForm.payment_method}
                  onChange={(e) => setExpForm({ ...expForm, payment_method: e.target.value })}
                  className="input-field"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Card">Card</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-medium text-muted">Notes / Reference</label>
                <input
                  value={expForm.notes}
                  onChange={(e) => setExpForm({ ...expForm, notes: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setExpModalOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save Expense
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Purchases;