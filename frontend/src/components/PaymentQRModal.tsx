import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, QrCode, RefreshCw, Smartphone, X } from "lucide-react";
import { api } from "../api/client";
import type { Invoice, PaymentQRResponse } from "../types";
import { formatINR } from "../utils/format";

interface PaymentQRModalProps {
  invoice: Invoice;
  onClose: () => void;
  onPaymentConfirmed: () => void;
}

export const PaymentQRModal: React.FC<PaymentQRModalProps> = ({
  invoice,
  onClose,
  onPaymentConfirmed,
}) => {
  const defaultAmount = invoice.balance_due > 0 ? invoice.balance_due : invoice.grand_total;
  const [provider, setProvider] = useState<"upi" | "razorpay">("upi");
  const [amount, setAmount] = useState<string>(defaultAmount.toFixed(2));
  const [qrData, setQrData] = useState<PaymentQRResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [polling, setPolling] = useState(false);
  const [paidBanner, setPaidBanner] = useState("");
  const [manualRef, setManualRef] = useState("");
  const [markingPaid, setMarkingPaid] = useState(false);

  const generateQr = async (selectedProvider: "upi" | "razorpay") => {
    setError("");
    setPaidBanner("");
    setLoading(true);
    try {
      const numericAmt = Number(amount);
      const res = await api.post<PaymentQRResponse>(`/invoices/${invoice.id}/payment-qr`, {
        provider: selectedProvider,
        amount: numericAmt > 0 ? numericAmt : undefined,
      });
      setQrData(res);
    } catch (err) {
      setQrData(null);
      setError(err instanceof Error ? err.message : "Could not generate payment QR.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void generateQr(provider);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);

  // Auto-poll Razorpay Dynamic QR every 4 seconds when active
  useEffect(() => {
    if (!qrData || qrData.provider !== "razorpay" || !qrData.razorpay_qr_id || paidBanner) {
      setPolling(false);
      return;
    }

    setPolling(true);
    const interval = window.setInterval(async () => {
      try {
        const res = await api.get<{
          paid: boolean;
          amount_received: number;
          invoice_status: string;
        }>(`/invoices/${invoice.id}/payment-qr/${qrData.razorpay_qr_id}/status`);
        if (res.paid) {
          setPolling(false);
          setPaidBanner(`Payment of ${formatINR(res.amount_received)} confirmed via Razorpay!`);
          onPaymentConfirmed();
        }
      } catch {
        // Keep polling quietly on intermittent hiccups
      }
    }, 4000);

    return () => {
      window.clearInterval(interval);
      setPolling(false);
    };
  }, [qrData, invoice.id, onPaymentConfirmed, paidBanner]);

  const handleManualUpiLog = async () => {
    const num = Number(amount);
    if (!num || num <= 0) return;
    setMarkingPaid(true);
    setError("");
    try {
      await api.post(`/invoices/${invoice.id}/payments`, {
        amount: num,
        payment_method: "UPI",
        reference_no: manualRef.trim(),
        notes: "Collected via on-screen UPI QR popup",
      });
      setPaidBanner(`UPI payment of ${formatINR(num)} recorded!`);
      onPaymentConfirmed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record payment.");
    } finally {
      setMarkingPaid(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="card-panel w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary-600" />
            <div>
              <h3 className="text-sm font-bold text-main">Collect Payment — {invoice.invoice_no}</h3>
              <p className="text-xs text-muted">{invoice.customer_name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted hover:bg-card hover:text-main"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Provider Switcher */}
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-subtle p-1">
            <button
              type="button"
              onClick={() => setProvider("upi")}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                provider === "upi"
                  ? "bg-primary-600 text-white shadow-sm"
                  : "text-muted hover:text-main"
              }`}
            >
              Free Shop UPI QR
            </button>
            <button
              type="button"
              onClick={() => setProvider("razorpay")}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                provider === "razorpay"
                  ? "bg-primary-600 text-white shadow-sm"
                  : "text-muted hover:text-main"
              }`}
            >
              Razorpay Dynamic QR
            </button>
          </div>

          {/* Amount Input */}
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-muted">
                Amount to Collect (INR)
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="input-field font-semibold"
              />
            </div>
            <button
              type="button"
              onClick={() => void generateQr(provider)}
              disabled={loading}
              className="btn-secondary"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh QR
            </button>
          </div>

          {paidBanner && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-600">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{paidBanner}</span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
              {error}
            </div>
          )}

          {/* QR Display */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-white p-5">
            {loading ? (
              <div className="flex h-56 items-center justify-center text-slate-500">
                <Loader2 className="h-8 w-8 animate-spin" />
              </div>
            ) : qrData?.qr_image_base64 ? (
              <>
                <img
                  src={qrData.qr_image_base64}
                  alt="UPI Payment QR"
                  className="h-56 w-56 object-contain"
                />
                <p className="mt-2 text-sm font-bold text-slate-900">
                  {formatINR(qrData.amount)}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-center text-xs text-slate-500">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>GPay / PhonePe / Paytm / BHIM</span>
                </p>
              </>
            ) : (
              <div className="flex h-56 items-center justify-center text-center text-xs text-slate-500">
                Configure your Shop UPI ID or Razorpay API keys in Settings to display a QR code.
              </div>
            )}
          </div>

          {polling && (
            <div className="flex items-center justify-center gap-2 text-xs text-primary-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Waiting for Razorpay payment confirmation...</span>
            </div>
          )}

          {/* Manual UPI confirmation controls */}
          {provider === "upi" && qrData && !paidBanner && (
            <div className="space-y-2 border-t border-border pt-3">
              <input
                type="text"
                value={manualRef}
                onChange={(e) => setManualRef(e.target.value)}
                placeholder="Optional UPI UTR / Transaction Ref No."
                className="input-field text-xs"
              />
              <button
                type="button"
                disabled={markingPaid}
                onClick={() => void handleManualUpiLog()}
                className="btn-primary w-full"
              >
                <CheckCircle2 className="h-4 w-4" />
                {markingPaid ? "Recording Payment..." : "Mark UPI Payment Received"}
              </button>
            </div>
          )}

          <p className="text-center text-[11px] text-muted">
            On-screen counter collection only — Payment QR is never printed inside the Tax Invoice PDF.
          </p>
        </div>
      </div>
    </div>
  );
};