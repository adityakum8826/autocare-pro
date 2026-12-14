import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Barcode,
  Palette,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type {
  BusinessSettings,
  CatalogItem,
  Customer,
  Invoice,
  InvoiceItem,
  ProductBundle,
  Vehicle,
} from "../types";
import { formatINR, todayISO } from "../utils/format";

interface DraftPayment {
  amount: number;
  payment_method: string;
  reference_no: string;
}

const EMPTY_LINE: InvoiceItem = {
  catalog_item_id: null,
  item_name: "",
  sku: "",
  hsn_sac: "87141090",
  unit: "PCS",
  quantity: 1,
  unit_price: 0,
  discount_percent: 0,
  gst_rate: 18,
  serial_no: "",
  warranty_months: 0,
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function resolveStateCode(gstin: string, explicitCode: string): string {
  const g = (gstin || "").trim().toUpperCase();
  if (g.length >= 2 && /^\d{2}/.test(g)) return g.slice(0, 2);
  const c = (explicitCode || "").trim();
  if (/^\d+$/.test(c)) return c.padStart(2, "0").slice(0, 2);
  return "";
}

export const InvoiceCreate: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const navigate = useNavigate();

  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [bundles, setBundles] = useState<ProductBundle[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Document Metadata, Tax Mode & Print Color Mode
  const [docType, setDocType] = useState<"tax_invoice" | "quotation">("tax_invoice");
  const [taxInclusive, setTaxInclusive] = useState<boolean>(false);
  const [colorMode, setColorMode] = useState<"color" | "bw">("color");
  const [issueDate, setIssueDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState("");

  // Party & Vehicle
  const [plateSearch, setPlateSearch] = useState("");
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [vehicleId, setVehicleId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerGstin, setCustomerGstin] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerStateCode, setCustomerStateCode] = useState("");
  const [vehicleRegNo, setVehicleRegNo] = useState("");
  const [vehicleMakeModel, setVehicleMakeModel] = useState("");
  const [odometerKm, setOdometerKm] = useState<string>("");

  // Items, Quick Barcode Input, Totals & Initial Payments
  const [skuScan, setSkuScan] = useState("");
  const [items, setItems] = useState<InvoiceItem[]>([{ ...EMPTY_LINE }]);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
  const [initialPayments, setInitialPayments] = useState<DraftPayment[]>([]);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [setRes, custRes, vehRes, catRes, bunRes] = await Promise.all([
        api.get<BusinessSettings>("/settings"),
        api.get<Customer[]>("/customers"),
        api.get<Vehicle[]>("/vehicles"),
        api.get<CatalogItem[]>("/catalog/items"),
        api.get<ProductBundle[]>("/catalog/bundles"),
      ]);
      setSettings(setRes);
      setCustomers(custRes);
      setVehicles(vehRes);
      setCatalog(catRes);
      setBundles(bunRes);
      setTerms(setRes.invoice_terms || "");

      if (id) {
        const inv = await api.get<Invoice>(`/invoices/${id}`);
        setDocType(inv.doc_type);
        setTaxInclusive(Boolean(inv.tax_inclusive));
        setColorMode(inv.color_mode || "color");
        setIssueDate(inv.issue_date);
        setDueDate(inv.due_date || "");
        setCustomerId(inv.customer_id);
        setVehicleId(inv.vehicle_id);
        setCustomerName(inv.customer_name);
        setCustomerPhone(inv.customer_phone);
        setCustomerEmail(inv.customer_email);
        setCustomerGstin(inv.customer_gstin);
        setCustomerAddress(inv.customer_address);
        setCustomerStateCode(inv.customer_state_code);
        setVehicleRegNo(inv.vehicle_reg_no);
        setVehicleMakeModel(inv.vehicle_make_model);
        setOdometerKm(inv.odometer_km != null ? String(inv.odometer_km) : "");
        setDiscountAmount(inv.discount_amount);
        setNotes(inv.notes);
        setTerms(inv.terms);
        setItems(
          inv.items.length > 0
            ? inv.items.map((line) => ({
                catalog_item_id: line.catalog_item_id,
                item_name: line.item_name,
                sku: line.sku,
                hsn_sac: line.hsn_sac,
                unit: line.unit,
                quantity: line.quantity,
                unit_price: line.unit_price,
                discount_percent: line.discount_percent,
                gst_rate: line.gst_rate,
                serial_no: line.serial_no,
                warranty_months: line.warranty_months,
              }))
            : [{ ...EMPTY_LINE }]
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load billing form data.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const applyCustomer = (cid: number | null) => {
    setCustomerId(cid);
    const found = customers.find((c) => c.id === cid);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
      setCustomerEmail(found.email);
      setCustomerGstin(found.gstin);
      setCustomerAddress(found.billing_address);
      setCustomerStateCode(found.state_code);
      const custVehicles = vehicles.filter((v) => v.customer_id === found.id);
      if (custVehicles.length === 1) {
        applyVehicle(custVehicles[0]);
      } else if (!custVehicles.some((v) => v.id === vehicleId)) {
        setVehicleId(null);
      }
    }
  };

  const applyVehicle = (veh: Vehicle | null) => {
    if (!veh) {
      setVehicleId(null);
      return;
    }
    setVehicleId(veh.id);
    setVehicleRegNo(veh.registration_no);
    setVehicleMakeModel(veh.make_model || veh.vehicle_type);
    setOdometerKm(veh.last_odometer_km ? String(veh.last_odometer_km) : "");
  };

  const handlePlateLookup = async () => {
    if (!plateSearch.trim()) return;
    setError("");
    try {
      const veh = await api.get<Vehicle>(
        `/vehicles/lookup/${encodeURIComponent(plateSearch.trim())}`
      );
      applyCustomer(veh.customer_id);
      applyVehicle(veh);
      setNotice(`Loaded ${veh.registration_no} — ${veh.customer_name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No vehicle found for that plate.");
    }
  };

  const appendOrIncrementItem = (cat: CatalogItem, qty = 1) => {
    setItems((prev) => {
      const nonEmpty = prev.filter((line) => line.item_name.trim() !== "" || line.unit_price > 0);
      const existingIdx = nonEmpty.findIndex(
        (line) => line.catalog_item_id === cat.id && !line.serial_no
      );
      if (existingIdx >= 0) {
        const next = [...nonEmpty];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: round2(next[existingIdx].quantity + qty),
        };
        return next;
      }
      return [
        ...nonEmpty,
        {
          catalog_item_id: cat.id,
          item_name: cat.name,
          sku: cat.sku,
          hsn_sac: cat.hsn_sac,
          unit: cat.unit,
          quantity: qty,
          unit_price: cat.selling_price,
          discount_percent: 0,
          gst_rate: cat.gst_rate,
          serial_no: "",
          warranty_months: cat.warranty_months,
        },
      ];
    });
  };

  const handleSkuBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = skuScan.trim().toUpperCase();
    if (!q) return;
    const match =
      catalog.find((c) => c.sku.toUpperCase() === q) ||
      catalog.find((c) => c.name.toUpperCase().includes(q));
    if (match) {
      appendOrIncrementItem(match, 1);
      setSkuScan("");
      setNotice(`Added ${match.name} (${match.sku})`);
    } else {
      setError(`No catalog item matched SKU "${q}".`);
    }
  };

  const dropServiceKit = (bundleId: number) => {
    const kit = bundles.find((b) => b.id === bundleId);
    if (!kit) return;
    setItems((prev) => {
      const nonEmpty = prev.filter((line) => line.item_name.trim() !== "" || line.unit_price > 0);
      const kitLines: InvoiceItem[] = kit.items.map((bi) => ({
        catalog_item_id: bi.catalog_item_id,
        item_name: bi.item_name,
        sku: bi.sku,
        hsn_sac: bi.hsn_sac,
        unit: bi.unit,
        quantity: bi.quantity,
        unit_price: bi.selling_price,
        discount_percent: 0,
        gst_rate: bi.gst_rate,
        serial_no: "",
        warranty_months: bi.warranty_months,
      }));
      return [...nonEmpty, ...kitLines];
    });
    setNotice(`Dropped Service Kit "${kit.name}" (${kit.items.length} items)`);
  };

  const updateLine = (index: number, patch: Partial<InvoiceItem>) => {
    setItems((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };

  const removeLine = (index: number) => {
    setItems((prev) => (prev.length <= 1 ? [{ ...EMPTY_LINE }] : prev.filter((_, i) => i !== index)));
  };

  // Live GST Auto-Detection & Totals Preview (supports Exclusive & Inclusive GST)
  const preview = useMemo(() => {
    const shopState = resolveStateCode(settings?.gstin || "", settings?.state_code || "");
    const custState = resolveStateCode(customerGstin, customerStateCode);
    const isInterState = Boolean(shopState && custState && shopState !== custState);

    let subtotal = 0;
    const lineBases = items.map((line) => {
      const gross = round2(Math.max(line.quantity, 0) * Math.max(line.unit_price, 0));
      const disc = Math.min(Math.max(line.discount_percent, 0), 100);
      const afterDisc = round2(gross * (1 - disc / 100));
      subtotal = round2(subtotal + afterDisc);
      return afterDisc;
    });

    const clampedDiscount = round2(Math.min(Math.max(discountAmount || 0, 0), subtotal));
    let taxableTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;

    const lineTotals = items.map((line, idx) => {
      const base = lineBases[idx];
      const share = subtotal > 0 && clampedDiscount > 0 ? round2((clampedDiscount * base) / subtotal) : 0;
      const netAmt = round2(Math.max(base - share, 0));
      const rate = Math.max(line.gst_rate, 0);

      let taxable = 0;
      let tax = 0;
      if (taxInclusive) {
        const divisor = 1 + rate / 100;
        taxable = divisor > 0 ? round2(netAmt / divisor) : netAmt;
        tax = round2(Math.max(netAmt - taxable, 0));
      } else {
        taxable = netAmt;
        tax = round2((taxable * rate) / 100);
      }

      const cgst = isInterState ? 0 : round2(tax / 2);
      const sgst = isInterState ? 0 : round2(tax - cgst);
      const igst = isInterState ? tax : 0;

      taxableTotal = round2(taxableTotal + taxable);
      cgstTotal = round2(cgstTotal + cgst);
      sgstTotal = round2(sgstTotal + sgst);
      igstTotal = round2(igstTotal + igst);
      return taxInclusive ? netAmt : round2(taxable + cgst + sgst + igst);
    });

    const rawTotal = round2(taxableTotal + cgstTotal + sgstTotal + igstTotal);
    const grandTotal = Math.round(rawTotal);
    const roundOff = round2(grandTotal - rawTotal);
    const totalInitialPaid = round2(initialPayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0));

    return {
      isInterState,
      shopState,
      custState,
      subtotal,
      clampedDiscount,
      taxableTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      roundOff,
      grandTotal,
      lineTotals,
      totalInitialPaid,
      balanceDue: round2(Math.max(grandTotal - totalInitialPaid, 0)),
    };
  }, [settings, customerGstin, customerStateCode, items, discountAmount, taxInclusive, initialPayments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const validItems = items.filter((l) => l.item_name.trim().length > 0 && l.quantity > 0);
    if (validItems.length === 0) {
      setError("Add at least one spare part or service line item.");
      return;
    }
    if (!customerName.trim()) {
      setError("Select a customer or enter a walk-in customer name.");
      return;
    }

    setSaving(true);
    try {
      const basePayload = {
        issue_date: issueDate || todayISO(),
        due_date: dueDate || null,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        customer_email: customerEmail.trim(),
        customer_gstin: customerGstin.trim().toUpperCase(),
        customer_address: customerAddress.trim(),
        customer_state_code: customerStateCode.trim(),
        vehicle_reg_no: vehicleRegNo.trim().toUpperCase(),
        vehicle_make_model: vehicleMakeModel.trim(),
        odometer_km: odometerKm ? Number(odometerKm) : null,
        tax_inclusive: taxInclusive,
        color_mode: colorMode,
        discount_amount: Number(discountAmount) || 0,
        notes: notes.trim(),
        terms: terms.trim(),
        items: validItems,
      };

      if (isEditing && id) {
        await api.put(`/invoices/${id}`, basePayload);
      } else {
        await api.post("/invoices", {
          ...basePayload,
          doc_type: docType,
          customer_id: customerId,
          vehicle_id: vehicleId,
          initial_payments:
            docType === "tax_invoice"
              ? initialPayments
                  .filter((p) => Number(p.amount) > 0)
                  .map((p) => ({
                    amount: Number(p.amount),
                    payment_method: p.payment_method,
                    reference_no: p.reference_no.trim(),
                  }))
              : [],
        });
      }
      navigate("/invoices");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save invoice.");
    } finally {
      setSaving(false);
    }
  };

  const customerVehicles = customerId
    ? vehicles.filter((v) => v.customer_id === customerId)
    : vehicles;

  if (loading) {
    return <div className="p-8 text-center text-xs text-muted">Loading billing editor...</div>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/invoices")}
            className="btn-secondary px-2.5 py-1.5 text-xs"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>

          {!isEditing && (
            <div className="flex rounded-lg border border-border bg-card p-1 text-xs">
              <button
                type="button"
                onClick={() => setDocType("tax_invoice")}
                className={`rounded-md px-3 py-1 font-semibold ${
                  docType === "tax_invoice"
                    ? "bg-primary-600 text-white"
                    : "text-muted hover:text-main"
                }`}
              >
                GST Tax Invoice
              </button>
              <button
                type="button"
                onClick={() => setDocType("quotation")}
                className={`rounded-md px-3 py-1 font-semibold ${
                  docType === "quotation"
                    ? "bg-primary-600 text-white"
                    : "text-muted hover:text-main"
                }`}
              >
                Quotation / Estimate
              </button>
            </div>
          )}

          {/* GST Pricing Mode Toggle: Exclusive vs Already Includes GST */}
          <div className="flex rounded-lg border border-border bg-card p-1 text-xs">
            <button
              type="button"
              onClick={() => setTaxInclusive(false)}
              className={`rounded-md px-3 py-1 font-semibold ${
                !taxInclusive ? "bg-primary-600 text-white" : "text-muted hover:text-main"
              }`}
            >
              Exclusive of GST (+Tax)
            </button>
            <button
              type="button"
              onClick={() => setTaxInclusive(true)}
              className={`rounded-md px-3 py-1 font-semibold ${
                taxInclusive ? "bg-emerald-600 text-white" : "text-muted hover:text-main"
              }`}
            >
              Already Includes GST (MRP)
            </button>
          </div>

          {/* Invoice Print Style Toggle: Colorful vs Black & White */}
          <div className="flex rounded-lg border border-border bg-card p-1 text-xs">
            <button
              type="button"
              onClick={() => setColorMode("color")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ${
                colorMode === "color" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
              }`}
              title="Colorful branded A4 PDF"
            >
              <Palette className="h-3.5 w-3.5" />
              Colorful PDF
            </button>
            <button
              type="button"
              onClick={() => setColorMode("bw")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ${
                colorMode === "bw" ? "bg-slate-800 text-white" : "text-muted hover:text-main"
              }`}
              title="Monochrome Black & White A4 PDF"
            >
              <Printer className="h-3.5 w-3.5" />
              Black &amp; White
            </button>
          </div>
        </div>

        <button type="submit" disabled={saving} className="btn-primary text-xs">
          <Save className="h-4 w-4" />
          {saving
            ? "Saving..."
            : isEditing
            ? "Save Changes"
            : docType === "quotation"
            ? "Save Quotation"
            : "Finalize Tax Invoice"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-600">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Customer, Vehicle & Dates Panel */}
      <div className="card-panel space-y-4 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3">
          <div className="flex flex-1 flex-wrap items-end gap-2">
            <div className="w-60">
              <label className="mb-1 block text-xs font-medium text-muted">
                Quick Number Plate Lookup
              </label>
              <input
                value={plateSearch}
                onChange={(e) => setPlateSearch(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handlePlateLookup();
                  }
                }}
                placeholder="UP16 AB 1234"
                className="input-field font-mono uppercase"
              />
            </div>
            <button
              type="button"
              onClick={() => void handlePlateLookup()}
              className="btn-secondary text-xs"
            >
              <Search className="h-3.5 w-3.5" />
              Find Vehicle
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`rounded-full px-3 py-1 font-semibold ${
                taxInclusive
                  ? "bg-emerald-500/15 text-emerald-600"
                  : "bg-amber-500/15 text-amber-600"
              }`}
            >
              {taxInclusive ? "Rates Already Include GST" : "GST Added Extra on Rate"}
            </span>
            <span
              className={`rounded-full px-3 py-1 font-semibold ${
                preview.isInterState
                  ? "bg-indigo-500/15 text-indigo-600"
                  : "bg-sky-500/15 text-sky-600"
              }`}
            >
              {preview.isInterState ? "Inter-State: IGST" : "Intra-State: CGST + SGST"}
            </span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Select Saved Customer</label>
            <select
              value={customerId ?? ""}
              onChange={(e) => applyCustomer(e.target.value ? Number(e.target.value) : null)}
              className="input-field"
            >
              <option value="">-- Walk-In / Manual --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Customer Name *</label>
            <input
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer full name"
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Phone</label>
            <input
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Customer GSTIN / State Code
            </label>
            <div className="flex gap-1.5">
              <input
                value={customerGstin}
                onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                placeholder="15-char GSTIN"
                className="input-field flex-1 font-mono uppercase"
              />
              <input
                value={customerStateCode}
                onChange={(e) => setCustomerStateCode(e.target.value)}
                placeholder="09"
                title="2-digit State Code"
                className="input-field w-14 text-center font-mono"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Saved Vehicle</label>
            <select
              value={vehicleId ?? ""}
              onChange={(e) => {
                const v = vehicles.find((x) => x.id === Number(e.target.value)) || null;
                applyVehicle(v);
              }}
              className="input-field"
            >
              <option value="">-- Manual / None --</option>
              {customerVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registration_no} — {v.make_model || v.vehicle_type}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Vehicle Reg. No.</label>
            <input
              value={vehicleRegNo}
              onChange={(e) => setVehicleRegNo(e.target.value.toUpperCase())}
              placeholder="UP16 AB 1234"
              className="input-field font-mono uppercase"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Vehicle Model &amp; Odometer
            </label>
            <div className="flex gap-1.5">
              <input
                value={vehicleMakeModel}
                onChange={(e) => setVehicleMakeModel(e.target.value)}
                placeholder="Model"
                className="input-field flex-1"
              />
              <input
                type="number"
                min={0}
                value={odometerKm}
                onChange={(e) => setOdometerKm(e.target.value)}
                placeholder="KM"
                className="input-field w-20"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Issue &amp; Due Date</label>
            <div className="flex gap-1.5">
              <input
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="input-field flex-1 text-xs"
              />
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                title="Due Date"
                className="input-field flex-1 text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Line Items Panel */}
      <div className="card-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-main">Spare Parts, Service Kits &amp; Labour</h3>
          <div className="flex flex-wrap items-center gap-2">
            {/* USB Barcode Scanner Input */}
            <div className="relative w-52">
              <Barcode className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted" />
              <input
                value={skuScan}
                onChange={(e) => setSkuScan(e.target.value)}
                onKeyDown={handleSkuBarcodeEnter}
                placeholder="Scan SKU barcode + Enter"
                className="input-field py-1.5 pl-8 text-xs"
              />
            </div>

            <select
              defaultValue=""
              onChange={(e) => {
                const cat = catalog.find((c) => c.id === Number(e.target.value));
                if (cat) appendOrIncrementItem(cat, 1);
                e.target.value = "";
              }}
              className="input-field w-52 py-1.5 text-xs"
            >
              <option value="">+ Add Catalog Part / Labour</option>
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatINR(c.selling_price)} •{" "}
                  {c.item_type === "service" ? "SRV" : `${c.stock_qty} left`})
                </option>
              ))}
            </select>

            {bundles.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) dropServiceKit(Number(e.target.value));
                  e.target.value = "";
                }}
                className="input-field w-48 py-1.5 text-xs"
              >
                <option value="">+ Drop Service Kit</option>
                {bundles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({formatINR(b.subtotal)})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, { ...EMPTY_LINE }])}
              className="btn-secondary py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Blank Row
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
              <tr>
                <th className="px-2 py-2">Description / Serial &amp; Warranty</th>
                <th className="w-24 px-2 py-2">HSN/SAC</th>
                <th className="w-16 px-2 py-2">Qty</th>
                <th className="w-28 px-2 py-2">
                  {taxInclusive ? "Rate (Incl. GST)" : "Rate (Excl. GST)"}
                </th>
                <th className="w-16 px-2 py-2">Disc %</th>
                <th className="w-20 px-2 py-2">GST %</th>
                <th className="w-24 px-2 py-2 text-right">Line Total</th>
                <th className="w-9 px-2 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((line, idx) => (
                <tr key={idx} className="align-top">
                  <td className="px-2 py-2">
                    <input
                      required
                      value={line.item_name}
                      onChange={(e) => updateLine(idx, { item_name: e.target.value })}
                      placeholder="Spare part or labour description"
                      className="input-field py-1.5 text-xs"
                    />
                    <div className="mt-1.5 flex gap-2">
                      <input
                        value={line.serial_no}
                        onChange={(e) => updateLine(idx, { serial_no: e.target.value })}
                        placeholder="Battery/Tyre Serial No."
                        className="input-field flex-1 py-1 font-mono text-[11px]"
                      />
                      <input
                        type="number"
                        min={0}
                        max={120}
                        value={line.warranty_months}
                        onChange={(e) =>
                          updateLine(idx, { warranty_months: Number(e.target.value) || 0 })
                        }
                        placeholder="Warr. mo"
                        title="Warranty Months"
                        className="input-field w-24 py-1 text-[11px]"
                      />
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      value={line.hsn_sac}
                      onChange={(e) => updateLine(idx, { hsn_sac: e.target.value })}
                      className="input-field py-1.5 font-mono text-xs"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      value={line.quantity}
                      onChange={(e) =>
                        updateLine(idx, { quantity: Math.max(0.5, Number(e.target.value) || 1) })
                      }
                      className="input-field py-1.5 text-xs"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={line.unit_price}
                      onChange={(e) =>
                        updateLine(idx, { unit_price: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="input-field py-1.5 text-xs"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={100}
                      value={line.discount_percent}
                      onChange={(e) =>
                        updateLine(idx, {
                          discount_percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="input-field py-1.5 text-xs"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      value={line.gst_rate}
                      onChange={(e) => updateLine(idx, { gst_rate: Number(e.target.value) })}
                      className="input-field py-1.5 text-xs"
                    >
                      {[0, 5, 12, 18, 28].map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-3 text-right font-bold text-main">
                    {formatINR(preview.lineTotals[idx] || 0)}
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Summary: Notes + Initial Split Payments + GST Totals */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card-panel space-y-3 p-4 lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Invoice Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Next oil change due in 3,000 km..."
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Terms &amp; Conditions
              </label>
              <textarea
                rows={2}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          {/* Initial / Split Payment Logging for new Tax Invoices */}
          {!isEditing && docType === "tax_invoice" && (
            <div className="border-t border-border pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-main">
                  Log Payment Now (Full, Partial or Split)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setInitialPayments([
                        {
                          amount: preview.grandTotal,
                          payment_method: "Cash",
                          reference_no: "",
                        },
                      ])
                    }
                    className="text-xs font-semibold text-emerald-600 hover:underline"
                  >
                    Mark Full Cash ({formatINR(preview.grandTotal)})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInitialPayments((prev) => [
                        ...prev,
                        { amount: preview.balanceDue, payment_method: "UPI", reference_no: "" },
                      ])
                    }
                    className="text-xs font-semibold text-primary-600 hover:underline"
                  >
                    + Add Split Payment
                  </button>
                </div>
              </div>

              {initialPayments.length === 0 ? (
                <p className="text-xs text-muted">
                  No upfront payment logged (invoice will be saved as Unpaid; you can also collect
                  via UPI/Razorpay QR popup after saving).
                </p>
              ) : (
                <div className="space-y-2">
                  {initialPayments.map((pmt, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-center gap-2">
                      <select
                        value={pmt.payment_method}
                        onChange={(e) =>
                          setInitialPayments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, payment_method: e.target.value } : p
                            )
                          )
                        }
                        className="input-field col-span-4 py-1.5 text-xs"
                      >
                        <option value="Cash">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Card">Card</option>
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={pmt.amount}
                        onChange={(e) =>
                          setInitialPayments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, amount: Number(e.target.value) || 0 } : p
                            )
                          )
                        }
                        placeholder="Amount"
                        className="input-field col-span-3 py-1.5 text-xs"
                      />
                      <input
                        value={pmt.reference_no}
                        onChange={(e) =>
                          setInitialPayments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, reference_no: e.target.value } : p
                            )
                          )
                        }
                        placeholder="UTR / Ref No."
                        className="input-field col-span-4 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setInitialPayments((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 flex justify-center text-rose-500"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* GST & Grand Total Breakdown */}
        <div className="card-panel space-y-2.5 p-4 text-xs">
          <div className="flex justify-between text-muted">
            <span>{taxInclusive ? "Subtotal (Incl. GST)" : "Subtotal"}</span>
            <span className="font-medium text-main">{formatINR(preview.subtotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-muted">
            <span>Extra Discount (₹)</span>
            <input
              type="number"
              step="0.01"
              min={0}
              value={discountAmount}
              onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
              className="input-field w-28 py-1 text-right text-xs"
            />
          </div>
          <div className="flex justify-between text-muted">
            <span>Taxable Value</span>
            <span className="font-medium text-main">{formatINR(preview.taxableTotal)}</span>
          </div>
          {preview.isInterState ? (
            <div className="flex justify-between text-muted">
              <span>IGST</span>
              <span className="font-medium text-main">{formatINR(preview.igstTotal)}</span>
            </div>
          ) : (
            <>
              <div className="flex justify-between text-muted">
                <span>CGST</span>
                <span className="font-medium text-main">{formatINR(preview.cgstTotal)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>SGST</span>
                <span className="font-medium text-main">{formatINR(preview.sgstTotal)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between text-muted">
            <span>Round Off</span>
            <span className="font-mono">{preview.roundOff.toFixed(2)}</span>
          </div>
          <div className="flex justify-between border-t border-border pt-2.5 text-base font-bold text-main">
            <span>Grand Total</span>
            <span className="text-primary-600">{formatINR(preview.grandTotal)}</span>
          </div>
          {!isEditing && docType === "tax_invoice" && (
            <div className="space-y-1 border-t border-border pt-2 text-[11px]">
              <div className="flex justify-between text-emerald-600">
                <span>Paying Now</span>
                <span className="font-semibold">{formatINR(preview.totalInitialPaid)}</span>
              </div>
              <div className="flex justify-between text-rose-500">
                <span>Balance Due</span>
                <span className="font-semibold">{formatINR(preview.balanceDue)}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </form>
  );
};

export default InvoiceCreate;