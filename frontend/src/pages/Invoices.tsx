import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRightCircle,
  Ban,
  Edit3,
  FileDown,
  FileText,
  Mail,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { api, downloadProtectedFile } from "../api/client";
import { PaymentQRModal } from "../components/PaymentQRModal";
import type { CreditDebitNote, Invoice } from "../types";
import { formatDate, formatINR, todayISO } from "../utils/format";

const STATUS_BADGE: Record<string, string> = {
  paid: "bg-emerald-500/15 text-emerald-600",
  partial: "bg-amber-500/15 text-amber-600",
  unpaid: "bg-rose-500/15 text-rose-600",
  draft: "bg-sky-500/15 text-sky-600",
  converted: "bg-indigo-500/15 text-indigo-600",
  cancelled: "bg-slate-500/15 text-slate-500",
};

export const Invoices: React.FC = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"tax_invoice" | "quotation" | "notes">("tax_invoice");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [notes, setNotes] = useState<CreditDebitNote[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Modals
  const [qrInvoice, setQrInvoice] = useState<Invoice | null>(null);
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payForm, setPayForm] = useState({
    amount: 0,
    payment_method: "Cash",
    reference_no: "",
    notes: "",
  });

  const [emailInvoice, setEmailInvoice] = useState<Invoice | null>(null);
  const [emailForm, setEmailForm] = useState({
    recipient_email: "",
    subject: "",
    message: "",
    color_mode: "color" as "color" | "bw",
  });
  const [sendingEmail, setSendingEmail] = useState(false);

  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteForm, setNoteForm] = useState({
    note_type: "credit_note" as "credit_note" | "debit_note",
    original_invoice_id: 0,
    issue_date: todayISO(),
    reason: "",
    taxable_amount: 0,
    gst_rate: 18,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (tab !== "notes") qs.set("doc_type", tab);
      if (statusFilter && tab !== "notes") qs.set("status", statusFilter);
      if (search.trim() && tab !== "notes") qs.set("q", search.trim());

      const [invData, notesData] = await Promise.all([
        api.get<Invoice[]>(`/invoices?${qs.toString()}`),
        api.get<CreditDebitNote[]>("/invoices/notes"),
      ]);
      setInvoices(invData);
      setNotes(notesData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load invoices.");
    } finally {
      setLoading(false);
    }
  }, [tab, statusFilter, search]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadData(), 180);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const handleConvertQuotation = async (inv: Invoice) => {
    if (
      !window.confirm(
        `Convert Quotation ${inv.invoice_no} into a finalized Tax Invoice and deduct spare part stock?`
      )
    ) {
      return;
    }
    setError("");
    try {
      const created = await api.post<Invoice>(`/invoices/${inv.id}/convert`);
      setNotice(`Converted ${inv.invoice_no} into Tax Invoice ${created.invoice_no}!`);
      setTab("tax_invoice");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion failed.");
    }
  };

  const handleCancelInvoice = async (inv: Invoice) => {
    if (
      !window.confirm(
        `Cancel ${inv.invoice_no}? Any deducted spare part quantities will be restored to stock.`
      )
    ) {
      return;
    }
    try {
      await api.post(`/invoices/${inv.id}/cancel`);
      setNotice(`Cancelled ${inv.invoice_no} and restored inventory.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel invoice.");
    }
  };

  const handleLogPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice || payForm.amount <= 0) return;
    setError("");
    try {
      const updated = await api.post<Invoice>(`/invoices/${payInvoice.id}/payments`, payForm);
      setPayInvoice(updated);
      setPayForm({
        amount: updated.balance_due,
        payment_method: "Cash",
        reference_no: "",
        notes: "",
      });
      setNotice(`Recorded ${formatINR(payForm.amount)} payment on ${updated.invoice_no}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record payment.");
    }
  };

  const handleDeletePayment = async (invoiceId: number, paymentId: number) => {
    if (!window.confirm("Remove this payment entry?")) return;
    try {
      const updated = await api.delete<Invoice>(`/invoices/${invoiceId}/payments/${paymentId}`);
      setPayInvoice(updated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete payment.");
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInvoice) return;
    setSendingEmail(true);
    setError("");
    try {
      await api.post(`/invoices/${emailInvoice.id}/email`, {
        recipient_email: emailForm.recipient_email,
        subject: emailForm.subject || undefined,
        message: emailForm.message || undefined,
        color_mode: emailForm.color_mode,
      });
      setNotice(`PDF invoice sent via Gmail to ${emailForm.recipient_email}`);
      setEmailInvoice(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email delivery failed.");
    } finally {
      setSendingEmail(false);
    }
  };

  const handleWhatsAppShare = async (inv: Invoice) => {
    try {
      const res = await api.get<{ url: string }>(`/invoices/${inv.id}/whatsapp-link`);
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare WhatsApp link.");
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteForm.original_invoice_id) {
      setError("Select an original Tax Invoice.");
      return;
    }
    setError("");
    try {
      await api.post("/invoices/notes", noteForm);
      setNoteModalOpen(false);
      setNotice("Credit/Debit Note created.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create note.");
    }
  };

  const taxInvoicesList = invoices.filter(
    (i) => i.doc_type === "tax_invoice" && i.status !== "cancelled"
  );

  return (
    <div className="space-y-4">
      {/* Header Tabs & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => {
              setTab("tax_invoice");
              setStatusFilter("");
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              tab === "tax_invoice" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Tax Invoices
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("quotation");
              setStatusFilter("");
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              tab === "quotation" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Quotations / Estimates
          </button>
          <button
            type="button"
            onClick={() => setTab("notes")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              tab === "notes" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Credit / Debit Notes ({notes.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab !== "notes" && (
            <>
              <div className="relative w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search invoice #, customer, plate..."
                  className="input-field pl-9"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="input-field w-36 text-xs"
              >
                <option value="">All Status</option>
                {tab === "tax_invoice" ? (
                  <>
                    <option value="unpaid">Unpaid</option>
                    <option value="partial">Partial</option>
                    <option value="paid">Paid</option>
                    <option value="cancelled">Cancelled</option>
                  </>
                ) : (
                  <>
                    <option value="draft">Open Estimate</option>
                    <option value="converted">Converted</option>
                  </>
                )}
              </select>
            </>
          )}

          {tab === "notes" ? (
            <button
              type="button"
              onClick={() => {
                setNoteForm({
                  note_type: "credit_note",
                  original_invoice_id: taxInvoicesList[0]?.id || 0,
                  issue_date: todayISO(),
                  reason: "",
                  taxable_amount: 0,
                  gst_rate: 18,
                });
                setNoteModalOpen(true);
              }}
              className="btn-primary text-xs"
            >
              <Plus className="h-4 w-4" />
              New Credit / Debit Note
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate("/invoices/new")}
              className="btn-primary text-xs"
            >
              <Plus className="h-4 w-4" />
              New {tab === "quotation" ? "Quotation" : "Tax Invoice"}
            </button>
          )}
        </div>
      </div>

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

      {/* Invoices / Quotations Table */}
      {tab !== "notes" ? (
        <div className="card-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Document #</th>
                <th className="px-4 py-3">Customer &amp; Vehicle</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Grand Total</th>
                <th className="px-4 py-3 text-right">Balance Due</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Actions &amp; Exports</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    Loading documents...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    No {tab === "quotation" ? "quotations" : "tax invoices"} found.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-subtle/60">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-primary-600">{inv.invoice_no}</p>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {inv.tax_inclusive && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-600">
                            Incl. GST
                          </span>
                        )}
                        {inv.source_job_card_no && (
                          <span className="text-[10px] text-muted">From {inv.source_job_card_no}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-main">{inv.customer_name}</p>
                      <p className="text-[11px] text-muted">
                        {inv.vehicle_reg_no
                          ? `${inv.vehicle_reg_no} (${inv.vehicle_make_model || "Vehicle"})`
                          : inv.customer_phone || "-"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-main">{formatDate(inv.issue_date)}</p>
                      {inv.due_date && (
                        <p className="text-[10px] text-muted">Due: {formatDate(inv.due_date)}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-main">
                      {formatINR(inv.grand_total)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {inv.doc_type === "tax_invoice" ? (
                        <span className={inv.balance_due > 0 ? "text-rose-500" : "text-emerald-600"}>
                          {formatINR(inv.balance_due)}
                        </span>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                          STATUS_BADGE[inv.status] || "bg-subtle text-muted"
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1">
                        {/* A4 Color PDF, A4 Black & White PDF, 80mm Thermal, Word .docx */}
                        <button
                          type="button"
                          onClick={() =>
                            void downloadProtectedFile(
                              `/invoices/${inv.id}/pdf?color_mode=color`,
                              `${inv.invoice_no}.pdf`,
                              true
                            )
                          }
                          className="rounded border border-primary-500/40 bg-primary-500/10 px-2 py-1 text-[11px] font-medium text-primary-600 hover:bg-primary-500/20"
                          title="Colorful Branded A4 PDF"
                        >
                          <FileDown className="inline h-3.5 w-3.5 mr-0.5" />
                          Color
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadProtectedFile(
                              `/invoices/${inv.id}/pdf?color_mode=bw`,
                              `${inv.invoice_no}_BW.pdf`,
                              true
                            )
                          }
                          className="rounded border border-border px-2 py-1 text-[11px] font-medium text-main hover:bg-subtle"
                          title="Black & White Ink-Saving A4 PDF"
                        >
                          B&amp;W
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadProtectedFile(
                              `/invoices/${inv.id}/thermal.pdf`,
                              `${inv.invoice_no}_80mm.pdf`,
                              true
                            )
                          }
                          className="rounded border border-border px-1.5 py-1 text-[11px] text-muted hover:bg-subtle hover:text-main"
                          title="80mm Thermal POS Receipt"
                        >
                          <Printer className="inline h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadProtectedFile(
                              `/invoices/${inv.id}/docx`,
                              `${inv.invoice_no}.docx`
                            )
                          }
                          className="rounded border border-border px-1.5 py-1 text-[11px] text-muted hover:bg-subtle hover:text-main"
                          title="Download Editable Word (.docx)"
                        >
                          <FileText className="inline h-3.5 w-3.5" />
                        </button>

                        {/* Separate Payment QR Popup & Payment Log */}
                        {inv.doc_type === "tax_invoice" && inv.status !== "cancelled" && (
                          <>
                            {inv.balance_due > 0 && (
                              <button
                                type="button"
                                onClick={() => setQrInvoice(inv)}
                                className="rounded border border-primary-500/40 bg-primary-500/10 px-2 py-1 text-[11px] font-semibold text-primary-600 hover:bg-primary-500/20"
                                title="Show UPI / Razorpay Payment QR Popup"
                              >
                                <QrCode className="inline h-3.5 w-3.5 mr-0.5" />
                                QR
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setPayInvoice(inv);
                                setPayForm({
                                  amount: inv.balance_due,
                                  payment_method: "Cash",
                                  reference_no: "",
                                  notes: "",
                                });
                              }}
                              className="rounded border border-border px-2 py-1 text-[11px] font-medium text-emerald-600 hover:bg-emerald-500/10"
                              title="Log Cash / UPI / Split Payment"
                            >
                              <Wallet className="inline h-3.5 w-3.5 mr-0.5" />
                              Pay
                            </button>
                          </>
                        )}

                        {/* 1-Click Quotation -> Tax Invoice */}
                        {inv.doc_type === "quotation" && inv.status !== "converted" && (
                          <button
                            type="button"
                            onClick={() => void handleConvertQuotation(inv)}
                            className="rounded bg-primary-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-primary-700"
                            title="Convert to Tax Invoice"
                          >
                            <ArrowRightCircle className="inline h-3.5 w-3.5 mr-0.5" />
                            Convert
                          </button>
                        )}

                        {/* Gmail & WhatsApp */}
                        <button
                          type="button"
                          onClick={() => {
                            setEmailInvoice(inv);
                            setEmailForm({
                              recipient_email: inv.customer_email || "",
                              subject: `Invoice ${inv.invoice_no}`,
                              message: "",
                              color_mode: inv.color_mode || "color",
                            });
                          }}
                          className="rounded border border-border p-1 text-muted hover:bg-subtle hover:text-main"
                          title="Send PDF via Gmail SMTP"
                        >
                          <Mail className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleWhatsAppShare(inv)}
                          className="rounded border border-border p-1 text-emerald-600 hover:bg-emerald-500/10"
                          title="Share on WhatsApp"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </button>

                        {/* Edit / Cancel */}
                        {inv.status !== "cancelled" && (
                          <>
                            <button
                              type="button"
                              onClick={() => navigate(`/invoices/${inv.id}/edit`)}
                              className="rounded border border-border p-1 text-muted hover:bg-subtle hover:text-main"
                              title="Edit"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            {inv.doc_type === "tax_invoice" && (
                              <button
                                type="button"
                                onClick={() => void handleCancelInvoice(inv)}
                                className="rounded border border-border p-1 text-rose-500 hover:bg-rose-500/10"
                                title="Cancel Invoice & Restore Stock"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* Credit / Debit Notes Table */
        <div className="card-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Note #</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Original Invoice</th>
                <th className="px-4 py-3">Date &amp; Reason</th>
                <th className="px-4 py-3 text-right">Taxable</th>
                <th className="px-4 py-3 text-right">Grand Total</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {notes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    No Credit or Debit Notes recorded yet.
                  </td>
                </tr>
              ) : (
                notes.map((n) => (
                  <tr key={n.id}>
                    <td className="px-4 py-3 font-mono font-bold text-primary-600">{n.note_no}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          n.note_type === "credit_note"
                            ? "bg-emerald-500/15 text-emerald-600"
                            : "bg-amber-500/15 text-amber-600"
                        }`}
                      >
                        {n.note_type === "credit_note" ? "Credit Note" : "Debit Note"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-main">{n.original_invoice_no}</p>
                      <p className="text-[11px] text-muted">{n.customer_name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-main">{formatDate(n.issue_date)}</p>
                      <p className="text-[11px] text-muted">{n.reason}</p>
                    </td>
                    <td className="px-4 py-3 text-right">{formatINR(n.taxable_amount)}</td>
                    <td className="px-4 py-3 text-right font-bold text-main">
                      {formatINR(n.grand_total)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Delete note ${n.note_no}?`)) return;
                          await api.delete(`/invoices/notes/${n.id}`);
                          await loadData();
                        }}
                        className="rounded border border-border p-1 text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Separate Payment QR Popup */}
      {qrInvoice && (
        <PaymentQRModal
          invoice={qrInvoice}
          onClose={() => setQrInvoice(null)}
          onPaymentConfirmed={() => void loadData()}
        />
      )}

      {/* Payment Logging Modal */}
      {payInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="card-panel w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-main">
                  Payments — {payInvoice.invoice_no}
                </h3>
                <p className="text-xs text-muted">
                  Total: {formatINR(payInvoice.grand_total)} • Balance Due:{" "}
                  <strong className="text-rose-500">{formatINR(payInvoice.balance_due)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setPayInvoice(null)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <div>
                <p className="mb-1.5 font-semibold text-main">Payment History</p>
                {payInvoice.payments.length === 0 ? (
                  <p className="text-muted">No payments logged yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {payInvoice.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-border bg-subtle px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-main">
                            {formatINR(p.amount)} — {p.payment_method}
                          </p>
                          <p className="text-[11px] text-muted">
                            {formatDate(p.paid_at)} {p.reference_no ? `• Ref: ${p.reference_no}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeletePayment(payInvoice.id, p.id)}
                          className="text-rose-500 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {payInvoice.balance_due > 0 && (
                <form onSubmit={handleLogPayment} className="space-y-3 border-t border-border pt-3">
                  <p className="font-semibold text-main">Add Payment</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-muted">Amount (₹) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min={1}
                        required
                        value={payForm.amount}
                        onChange={(e) =>
                          setPayForm({ ...payForm, amount: Number(e.target.value) || 0 })
                        }
                        className="input-field"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-muted">Method</label>
                      <select
                        value={payForm.payment_method}
                        onChange={(e) =>
                          setPayForm({ ...payForm, payment_method: e.target.value })
                        }
                        className="input-field"
                      >
                        <option value="Cash">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Card">Card</option>
                      </select>
                    </div>
                  </div>
                  <input
                    value={payForm.reference_no}
                    onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })}
                    placeholder="Optional UTR / Cheque / Reference No."
                    className="input-field"
                  />
                  <button type="submit" className="btn-primary w-full">
                    Record Payment
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Email PDF Modal */}
      {emailInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleSendEmail} className="card-panel w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                Email PDF — {emailInvoice.invoice_no}
              </h3>
              <button type="button" onClick={() => setEmailInvoice(null)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div>
                <label className="mb-1 block font-medium text-muted">Recipient Email *</label>
                <input
                  type="email"
                  required
                  value={emailForm.recipient_email}
                  onChange={(e) =>
                    setEmailForm({ ...emailForm, recipient_email: e.target.value })
                  }
                  placeholder="customer@example.com"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">PDF Attachment Style</label>
                <select
                  value={emailForm.color_mode}
                  onChange={(e) =>
                    setEmailForm({
                      ...emailForm,
                      color_mode: e.target.value as "color" | "bw",
                    })
                  }
                  className="input-field"
                >
                  <option value="color">Colorful Branded PDF</option>
                  <option value="bw">Black &amp; White PDF</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Subject</label>
                <input
                  value={emailForm.subject}
                  onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Message (Optional)</label>
                <textarea
                  rows={3}
                  value={emailForm.message}
                  onChange={(e) => setEmailForm({ ...emailForm, message: e.target.value })}
                  placeholder="Leave blank for default greeting."
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setEmailInvoice(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={sendingEmail} className="btn-primary">
                {sendingEmail ? "Sending..." : "Send PDF via Gmail"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Credit / Debit Note Modal */}
      {noteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleCreateNote} className="card-panel w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">New Credit / Debit Note</h3>
              <button type="button" onClick={() => setNoteModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="grid gap-3 p-5 text-xs sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-muted">Note Type</label>
                <select
                  value={noteForm.note_type}
                  onChange={(e) =>
                    setNoteForm({
                      ...noteForm,
                      note_type: e.target.value as "credit_note" | "debit_note",
                    })
                  }
                  className="input-field"
                >
                  <option value="credit_note">Credit Note (Sales Return / Discount)</option>
                  <option value="debit_note">Debit Note (Additional Charge)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Issue Date</label>
                <input
                  type="date"
                  required
                  value={noteForm.issue_date}
                  onChange={(e) => setNoteForm({ ...noteForm, issue_date: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-medium text-muted">Original Tax Invoice *</label>
                <select
                  required
                  value={noteForm.original_invoice_id}
                  onChange={(e) =>
                    setNoteForm({ ...noteForm, original_invoice_id: Number(e.target.value) })
                  }
                  className="input-field"
                >
                  <option value={0}>-- Select Invoice --</option>
                  {taxInvoicesList.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.invoice_no} — {i.customer_name} ({formatINR(i.grand_total)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">Taxable Amount (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  required
                  value={noteForm.taxable_amount}
                  onChange={(e) =>
                    setNoteForm({ ...noteForm, taxable_amount: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">GST Rate (%)</label>
                <select
                  value={noteForm.gst_rate}
                  onChange={(e) => setNoteForm({ ...noteForm, gst_rate: Number(e.target.value) })}
                  className="input-field"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>
                      {r}%
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-medium text-muted">Reason *</label>
                <input
                  required
                  value={noteForm.reason}
                  onChange={(e) => setNoteForm({ ...noteForm, reason: e.target.value })}
                  placeholder="Spare part returned / rate difference..."
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save Note
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Invoices;