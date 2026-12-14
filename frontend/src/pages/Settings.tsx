import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  Check,
  CreditCard,
  FileText,
  KeyRound,
  Lock,
  Mail,
  Palette,
  Save,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { API_BASE, api, getAuthToken } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import type { BusinessSettings, SecurityStatus } from "../types";

type SettingsTab = "business" | "payments_smtp" | "invoicing" | "security" | "appearance";

export const Settings: React.FC = () => {
  const [tab, setTab] = useState<SettingsTab>("business");
  const { theme, setTheme, themes } = useTheme();
  const { status: secStatus, refreshStatus, applyTokenAndStatus } = useAuth();

  const [form, setForm] = useState<BusinessSettings | null>(null);
  const [razorpaySecretInput, setRazorpaySecretInput] = useState("");
  const [gmailAppPasswordInput, setGmailAppPasswordInput] = useState("");
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Single-Admin Security Forms
  const [setupForm, setSetupForm] = useState({
    password: "",
    confirmPassword: "",
    security_question: "",
    security_answer: "",
    enable_lock: true,
    inactivity_timeout_minutes: 15,
  });
  const [changePwForm, setChangePwForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
    security_question: "",
    security_answer: "",
  });
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);

  const loadLogoPreview = useCallback(async (hasLogo: boolean) => {
    if (!hasLogo) {
      setLogoPreviewUrl(null);
      return;
    }
    try {
      const token = getAuthToken();
      const headers = new Headers();
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const resp = await fetch(`${API_BASE}/settings/logo?ts=${Date.now()}`, { headers });
      if (!resp.ok) {
        setLogoPreviewUrl(null);
        return;
      }
      const blob = await resp.blob();
      setLogoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
    } catch {
      setLogoPreviewUrl(null);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.get<BusinessSettings>("/settings");
      setForm(data);
      setRazorpaySecretInput("");
      setGmailAppPasswordInput("");
      await loadLogoPreview(Boolean(data.logo_path));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load business settings.");
    } finally {
      setLoading(false);
    }
  }, [loadLogoPreview]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload: Record<string, unknown> = {
        shop_name: form.shop_name,
        tagline: form.tagline,
        gstin: form.gstin,
        state_name: form.state_name,
        state_code: form.state_code,
        address: form.address,
        phone: form.phone,
        email: form.email,
        bank_name: form.bank_name,
        account_holder_name: form.account_holder_name,
        account_number: form.account_number,
        ifsc_code: form.ifsc_code,
        branch_name: form.branch_name,
        upi_id: form.upi_id,
        razorpay_key_id: form.razorpay_key_id,
        gmail_address: form.gmail_address,
        invoice_prefix: form.invoice_prefix,
        invoice_next_number: Number(form.invoice_next_number) || 1001,
        quotation_prefix: form.quotation_prefix,
        quotation_next_number: Number(form.quotation_next_number) || 1001,
        credit_note_prefix: form.credit_note_prefix,
        credit_note_next_number: Number(form.credit_note_next_number) || 1001,
        debit_note_prefix: form.debit_note_prefix,
        debit_note_next_number: Number(form.debit_note_next_number) || 1001,
        job_card_prefix: form.job_card_prefix,
        job_card_next_number: Number(form.job_card_next_number) || 1001,
        default_gst_rate: Number(form.default_gst_rate),
        pdf_accent_color: form.pdf_accent_color,
        invoice_terms: form.invoice_terms,
        auto_backup_enabled: form.auto_backup_enabled,
        auto_backup_interval_days: Number(form.auto_backup_interval_days) || 1,
      };
      if (razorpaySecretInput.trim()) {
        payload.razorpay_key_secret = razorpaySecretInput.trim();
      }
      if (gmailAppPasswordInput.trim()) {
        payload.gmail_app_password = gmailAppPasswordInput.trim();
      }

      const updated = await api.put<BusinessSettings>("/settings", payload);
      setForm(updated);
      setRazorpaySecretInput("");
      setGmailAppPasswordInput("");
      setNotice("Settings saved locally to %APPDATA%\\AutoCarePro\\data.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      const updated = await api.upload<BusinessSettings>("/settings/logo", file);
      setForm(updated);
      await loadLogoPreview(true);
      setNotice("Shop logo uploaded and saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Logo upload failed.");
    } finally {
      e.target.value = "";
    }
  };

  const handleFirstTimeAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (setupForm.password.length < 4) {
      setError("Admin password must be at least 4 characters.");
      return;
    }
    if (setupForm.password !== setupForm.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    try {
      const res = await api.post<{ recovery_key: string; token: string; status: SecurityStatus }>(
        "/auth/setup",
        {
          password: setupForm.password,
          security_question: setupForm.security_question.trim() || null,
          security_answer: setupForm.security_answer.trim() || null,
          enable_lock: setupForm.enable_lock,
          inactivity_timeout_minutes: setupForm.inactivity_timeout_minutes,
        }
      );
      applyTokenAndStatus(res.token, res.status);
      setNewRecoveryKey(res.recovery_key);
      setSetupForm({
        password: "",
        confirmPassword: "",
        security_question: "",
        security_answer: "",
        enable_lock: true,
        inactivity_timeout_minutes: 15,
      });
      setNotice("Single-Admin App Lock configured! Copy your 16-character Recovery Key below.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not configure Admin password.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (changePwForm.new_password.length < 4) {
      setError("New password must be at least 4 characters.");
      return;
    }
    if (changePwForm.new_password !== changePwForm.confirm_password) {
      setError("New passwords do not match.");
      return;
    }
    try {
      const res = await api.post<{ recovery_key: string; token: string; status: SecurityStatus }>(
        "/auth/change-password",
        {
          current_password: changePwForm.current_password,
          new_password: changePwForm.new_password,
          security_question: changePwForm.security_question.trim() || undefined,
          security_answer: changePwForm.security_answer.trim() || undefined,
        }
      );
      applyTokenAndStatus(res.token, res.status);
      setNewRecoveryKey(res.recovery_key);
      setChangePwForm({
        current_password: "",
        new_password: "",
        confirm_password: "",
        security_question: "",
        security_answer: "",
      });
      setNotice("Admin password updated and new Recovery Key generated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password change failed.");
    }
  };

  const handleToggleLockPrefs = async (lockEnabled: boolean, timeoutMins: number) => {
    setError("");
    try {
      await api.put<SecurityStatus>("/auth/preferences", {
        lock_enabled: lockEnabled,
        inactivity_timeout_minutes: timeoutMins,
      });
      await refreshStatus();
      setNotice("App Lock preferences updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update lock preferences.");
    }
  };

  if (loading || !form) {
    return <div className="p-8 text-center text-xs text-muted">Loading workshop settings...</div>;
  }

  return (
    <div className="space-y-4">
      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1 w-fit">
        {(
          [
            ["business", "Shop Profile", Building2],
            ["payments_smtp", "Bank, UPI & Gmail", CreditCard],
            ["invoicing", "Numbering & PDF", FileText],
            ["security", "Admin App Lock", Lock],
            ["appearance", "8 Themes", Palette],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              tab === key ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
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

      {/* Business / Payments / Invoicing shared form */}
      {(tab === "business" || tab === "payments_smtp" || tab === "invoicing") && (
        <form onSubmit={handleSaveSettings} className="card-panel space-y-5 p-5 text-xs">
          {tab === "business" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-border bg-subtle">
                    {logoPreviewUrl ? (
                      <img
                        src={logoPreviewUrl}
                        alt="Shop Logo"
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Building2 className="h-7 w-7 text-muted" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-main">Workshop / Garage Logo</p>
                    <p className="text-muted">Printed on A4 Tax Invoices and Drop-Off Slips (PNG/JPG, max 5 MB)</p>
                  </div>
                </div>
                <div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp"
                    onChange={(e) => void handleUploadLogo(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="btn-secondary text-xs"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload Logo
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-muted">Workshop / Business Name</label>
                  <input
                    value={form.shop_name}
                    onChange={(e) => setForm({ ...form, shop_name: e.target.value })}
                    placeholder="e.g., AutoCare Pro Motors & Bikes"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Tagline</label>
                  <input
                    value={form.tagline}
                    onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                    placeholder="Multi-Brand Two-Wheeler & Car Service Center"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Shop GSTIN</label>
                  <input
                    value={form.gstin}
                    onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                    placeholder="15-character GSTIN (auto-detects state code)"
                    className="input-field font-mono uppercase"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="mb-1 block font-medium text-muted">State Name</label>
                    <input
                      value={form.state_name}
                      onChange={(e) => setForm({ ...form, state_name: e.target.value })}
                      placeholder="Uttar Pradesh"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">State Code</label>
                    <input
                      value={form.state_code}
                      onChange={(e) => setForm({ ...form, state_code: e.target.value })}
                      placeholder="09"
                      className="input-field font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Phone Number</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Business Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-medium text-muted">Workshop Address</label>
                  <textarea
                    rows={2}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
            </>
          )}

          {tab === "payments_smtp" && (
            <div className="space-y-5">
              <div>
                <h3 className="mb-3 text-sm font-bold text-main">Bank Details &amp; UPI QR</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-muted">Shop UPI ID (Free Counter QR)</label>
                    <input
                      value={form.upi_id}
                      onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                      placeholder="yourshop@okaxis"
                      className="input-field font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">Bank Name</label>
                    <input
                      value={form.bank_name}
                      onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">Account Holder Name</label>
                    <input
                      value={form.account_holder_name}
                      onChange={(e) => setForm({ ...form, account_holder_name: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">Account Number</label>
                    <input
                      value={form.account_number}
                      onChange={(e) => setForm({ ...form, account_number: e.target.value })}
                      className="input-field font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">IFSC Code</label>
                    <input
                      value={form.ifsc_code}
                      onChange={(e) => setForm({ ...form, ifsc_code: e.target.value.toUpperCase() })}
                      className="input-field font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">Branch Name</label>
                    <input
                      value={form.branch_name}
                      onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-border pt-4">
                <h3 className="mb-2 text-sm font-bold text-main">Optional Razorpay Dynamic QR</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-muted">Razorpay Key ID</label>
                    <input
                      value={form.razorpay_key_id}
                      onChange={(e) => setForm({ ...form, razorpay_key_id: e.target.value })}
                      placeholder="rzp_live_..."
                      className="input-field font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">
                      Razorpay Key Secret{" "}
                      {form.has_razorpay_secret && (
                        <span className="text-emerald-600">({form.razorpay_key_secret_masked})</span>
                      )}
                    </label>
                    <input
                      type="password"
                      value={razorpaySecretInput}
                      onChange={(e) => setRazorpaySecretInput(e.target.value)}
                      placeholder="Leave blank to keep existing secret"
                      className="input-field font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-border pt-4">
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-main">
                  <Mail className="h-4 w-4 text-primary-600" />
                  Gmail SMTP Invoice Delivery (Port 465 SSL)
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-muted">Gmail Address</label>
                    <input
                      type="email"
                      value={form.gmail_address}
                      onChange={(e) => setForm({ ...form, gmail_address: e.target.value })}
                      placeholder="workshop@gmail.com"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">
                      16-Char Google App Password{" "}
                      {form.has_gmail_app_password && (
                        <span className="text-emerald-600">({form.gmail_app_password_masked})</span>
                      )}
                    </label>
                    <input
                      type="password"
                      value={gmailAppPasswordInput}
                      onChange={(e) => setGmailAppPasswordInput(e.target.value)}
                      placeholder="Leave blank to keep saved App Password"
                      className="input-field font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "invoicing" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-muted">Tax Invoice Prefix / Next #</label>
                  <div className="flex gap-2">
                    <input
                      value={form.invoice_prefix}
                      onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value })}
                      className="input-field w-24 font-mono"
                    />
                    <input
                      type="number"
                      min={1}
                      value={form.invoice_next_number}
                      onChange={(e) =>
                        setForm({ ...form, invoice_next_number: Number(e.target.value) || 1 })
                      }
                      className="input-field flex-1"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Quotation Prefix / Next #</label>
                  <div className="flex gap-2">
                    <input
                      value={form.quotation_prefix}
                      onChange={(e) => setForm({ ...form, quotation_prefix: e.target.value })}
                      className="input-field w-24 font-mono"
                    />
                    <input
                      type="number"
                      min={1}
                      value={form.quotation_next_number}
                      onChange={(e) =>
                        setForm({ ...form, quotation_next_number: Number(e.target.value) || 1 })
                      }
                      className="input-field flex-1"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Job Card Prefix / Next #</label>
                  <div className="flex gap-2">
                    <input
                      value={form.job_card_prefix}
                      onChange={(e) => setForm({ ...form, job_card_prefix: e.target.value })}
                      className="input-field w-24 font-mono"
                    />
                    <input
                      type="number"
                      min={1}
                      value={form.job_card_next_number}
                      onChange={(e) =>
                        setForm({ ...form, job_card_next_number: Number(e.target.value) || 1 })
                      }
                      className="input-field flex-1"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Default GST Rate (%)</label>
                  <select
                    value={form.default_gst_rate}
                    onChange={(e) =>
                      setForm({ ...form, default_gst_rate: Number(e.target.value) })
                    }
                    className="input-field"
                  >
                    {[0, 5, 12, 18, 28].map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">PDF Header Accent Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={form.pdf_accent_color || "#0f4c81"}
                      onChange={(e) => setForm({ ...form, pdf_accent_color: e.target.value })}
                      className="h-9 w-12 cursor-pointer rounded border border-border bg-card p-0.5"
                    />
                    <input
                      value={form.pdf_accent_color}
                      onChange={(e) => setForm({ ...form, pdf_accent_color: e.target.value })}
                      className="input-field flex-1 font-mono"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-muted">
                  Default Invoice Terms &amp; Conditions
                </label>
                <textarea
                  rows={3}
                  value={form.invoice_terms}
                  onChange={(e) => setForm({ ...form, invoice_terms: e.target.value })}
                  placeholder="Goods once sold will not be taken back. Warranty as per OEM terms..."
                  className="input-field"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end border-t border-border pt-4">
            <button type="submit" disabled={saving} className="btn-primary text-xs">
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: Single-Admin Security & App Lock */}
      {tab === "security" && (
        <div className="space-y-4">
          {newRecoveryKey && (
            <div className="card-panel border-primary-500 bg-primary-500/10 p-4">
              <div className="flex items-center gap-2 text-primary-700">
                <KeyRound className="h-5 w-5" />
                <p className="text-sm font-bold">Save Your 16-Character Offline Recovery Key</p>
              </div>
              <p className="mt-1 text-xs text-muted">
                Write this key down and store it offline. It allows resetting your Admin password
                without internet access and is shown only once.
              </p>
              <div className="mt-3 rounded-lg border border-dashed border-primary-600 bg-card p-3 text-center font-mono text-lg font-bold tracking-widest text-primary-700">
                {newRecoveryKey}
              </div>
            </div>
          )}

          {!secStatus?.password_configured ? (
            <form
              onSubmit={handleFirstTimeAdminSetup}
              className="card-panel max-w-xl space-y-3 p-5 text-xs"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary-600" />
                <div>
                  <h3 className="text-sm font-bold text-main">Configure Single-Admin Password Lock</h3>
                  <p className="text-muted">
                    Uses PBKDF2-HMAC-SHA256 (200,000 iterations) stored strictly in %APPDATA%.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-muted">Admin Password *</label>
                  <input
                    type="password"
                    required
                    value={setupForm.password}
                    onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })}
                    placeholder="Minimum 4 characters"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Confirm Password *</label>
                  <input
                    type="password"
                    required
                    value={setupForm.confirmPassword}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, confirmPassword: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">
                    Optional Security Question
                  </label>
                  <input
                    value={setupForm.security_question}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, security_question: e.target.value })
                    }
                    placeholder="e.g., First bike model you owned?"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Security Answer</label>
                  <input
                    value={setupForm.security_answer}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, security_answer: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Inactivity Auto-Lock</label>
                  <select
                    value={setupForm.inactivity_timeout_minutes}
                    onChange={(e) =>
                      setSetupForm({
                        ...setupForm,
                        inactivity_timeout_minutes: Number(e.target.value),
                      })
                    }
                    className="input-field"
                  >
                    <option value={0}>Never</option>
                    <option value={5}>5 Minutes</option>
                    <option value={15}>15 Minutes</option>
                    <option value={30}>30 Minutes</option>
                    <option value={60}>60 Minutes</option>
                  </select>
                </div>
              </div>

              <button type="submit" className="btn-primary text-xs">
                <Lock className="h-4 w-4" />
                Set Admin Password &amp; Generate Recovery Key
              </button>
            </form>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Toggle & Auto-Lock Timeout */}
              <div className="card-panel space-y-4 p-5 text-xs">
                <h3 className="text-sm font-bold text-main">App Lock &amp; Auto-Lock Timer</h3>
                <label className="flex items-center justify-between rounded-lg border border-border bg-subtle p-3">
                  <div>
                    <p className="font-semibold text-main">Require Password on Startup</p>
                    <p className="text-[11px] text-muted">
                      Toggle between open desktop access and Single-Admin lock screen.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={secStatus.lock_enabled}
                    onChange={(e) =>
                      void handleToggleLockPrefs(
                        e.target.checked,
                        secStatus.inactivity_timeout_minutes
                      )
                    }
                  />
                </label>

                <div>
                  <label className="mb-1 block font-medium text-muted">
                    Inactivity Auto-Lock Timeout
                  </label>
                  <select
                    value={secStatus.inactivity_timeout_minutes}
                    onChange={(e) =>
                      void handleToggleLockPrefs(secStatus.lock_enabled, Number(e.target.value))
                    }
                    className="input-field"
                  >
                    <option value={0}>Never</option>
                    <option value={5}>5 Minutes</option>
                    <option value={15}>15 Minutes</option>
                    <option value={30}>30 Minutes</option>
                    <option value={60}>60 Minutes</option>
                  </select>
                </div>
              </div>

              {/* Change Admin Password */}
              <form onSubmit={handleChangePassword} className="card-panel space-y-3 p-5 text-xs">
                <h3 className="text-sm font-bold text-main">Change Admin Password</h3>
                <div>
                  <label className="mb-1 block font-medium text-muted">Current Password *</label>
                  <input
                    type="password"
                    required
                    value={changePwForm.current_password}
                    onChange={(e) =>
                      setChangePwForm({ ...changePwForm, current_password: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-medium text-muted">New Password *</label>
                    <input
                      type="password"
                      required
                      value={changePwForm.new_password}
                      onChange={(e) =>
                        setChangePwForm({ ...changePwForm, new_password: e.target.value })
                      }
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-muted">Confirm New *</label>
                    <input
                      type="password"
                      required
                      value={changePwForm.confirm_password}
                      onChange={(e) =>
                        setChangePwForm({ ...changePwForm, confirm_password: e.target.value })
                      }
                      className="input-field"
                    />
                  </div>
                </div>
                <button type="submit" className="btn-primary text-xs">
                  Update Password &amp; Rotate Recovery Key
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: 8-Theme Appearance Engine */}
      {tab === "appearance" && (
        <div className="card-panel space-y-4 p-5">
          <div>
            <h3 className="text-sm font-bold text-main">8-Theme Appearance Engine</h3>
            <p className="text-xs text-muted">
              4 Light Themes and 4 Dark Themes powered by CSS variables and persisted locally.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {themes.map((t) => {
              const active = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
                    active
                      ? "border-primary-600 bg-primary-500/10 ring-2 ring-primary-500/20"
                      : "border-border bg-subtle hover:border-primary-500/40"
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold text-main">{t.name}</p>
                    <p className="text-[11px] uppercase text-muted">{t.mode} mode</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-5 w-5 rounded-full border border-white/40 shadow-sm"
                      style={{ backgroundColor: t.swatch }}
                    />
                    {active && <Check className="h-4 w-4 text-primary-600" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;