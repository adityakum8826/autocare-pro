import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRightCircle,
  Edit3,
  FileText,
  Layers,
  Plus,
  Printer,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { api, downloadProtectedFile } from "../api/client";
import type { CatalogItem, Customer, JobCard, JobCardItem, ProductBundle, Vehicle } from "../types";
import { formatDate, formatINR } from "../utils/format";

const JOB_STATUSES = [
  "Checked-In",
  "Diagnosing",
  "Waiting for Parts",
  "In Repair",
  "Washing/QC",
  "Ready for Delivery",
  "Delivered",
  "Cancelled",
];

const STATUS_STYLE: Record<string, string> = {
  "Checked-In": "bg-slate-500/15 text-slate-600",
  Diagnosing: "bg-sky-500/15 text-sky-600",
  "Waiting for Parts": "bg-amber-500/15 text-amber-600",
  "In Repair": "bg-indigo-500/15 text-indigo-600",
  "Washing/QC": "bg-cyan-500/15 text-cyan-600",
  "Ready for Delivery": "bg-emerald-500/15 text-emerald-600",
  Delivered: "bg-emerald-600/20 text-emerald-700",
  Cancelled: "bg-rose-500/15 text-rose-600",
};

const EMPTY_JOB_FORM = {
  customer_id: 0,
  vehicle_id: 0,
  odometer_in: 0,
  fuel_level: "Half",
  reported_complaints: "",
  mechanic_assigned: "",
  accessories_received: "",
  estimated_cost: 0,
  advance_paid: 0,
  status: "Checked-In",
  next_service_due_date: "",
  next_service_due_km: "",
  notes: "",
  items: [] as JobCardItem[],
};

export const JobCards: React.FC = () => {
  const navigate = useNavigate();
  const [cards, setCards] = useState<JobCard[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [bundles, setBundles] = useState<ProductBundle[]>([]);

  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Job Card Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<JobCard | null>(null);
  const [form, setForm] = useState(EMPTY_JOB_FORM);
  const [plateLookup, setPlateLookup] = useState("");
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());

      const [jcRes, custRes, vehRes, catRes, bunRes] = await Promise.all([
        api.get<JobCard[]>(`/job-cards?${qs.toString()}`),
        api.get<Customer[]>("/customers"),
        api.get<Vehicle[]>("/vehicles"),
        api.get<CatalogItem[]>("/catalog/items"),
        api.get<ProductBundle[]>("/catalog/bundles"),
      ]);
      setCards(jcRes);
      setCustomers(custRes);
      setVehicles(vehRes);
      setCatalog(catRes);
      setBundles(bunRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load job cards.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadAll(), 180);
    return () => window.clearTimeout(t);
  }, [loadAll]);

  const handlePlateLookup = async () => {
    if (!plateLookup.trim()) return;
    setError("");
    try {
      const veh = await api.get<Vehicle>(
        `/vehicles/lookup/${encodeURIComponent(plateLookup.trim())}`
      );
      setForm((prev) => ({
        ...prev,
        customer_id: veh.customer_id,
        vehicle_id: veh.id,
        odometer_in: veh.last_odometer_km || prev.odometer_in,
      }));
      setNotice(`Matched ${veh.registration_no} — ${veh.customer_name} (${veh.make_model})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Vehicle not found.");
    }
  };

  const openNewCard = () => {
    setEditingCard(null);
    setPlateLookup("");
    setForm(EMPTY_JOB_FORM);
    setModalOpen(true);
  };

  const openEditCard = (jc: JobCard) => {
    setEditingCard(jc);
    setPlateLookup(jc.vehicle_reg_no);
    setForm({
      customer_id: jc.customer_id,
      vehicle_id: jc.vehicle_id,
      odometer_in: jc.odometer_in,
      fuel_level: jc.fuel_level,
      reported_complaints: jc.reported_complaints,
      mechanic_assigned: jc.mechanic_assigned,
      accessories_received: jc.accessories_received,
      estimated_cost: jc.estimated_cost,
      advance_paid: jc.advance_paid,
      status: jc.status,
      next_service_due_date: jc.next_service_due_date || "",
      next_service_due_km: jc.next_service_due_km != null ? String(jc.next_service_due_km) : "",
      notes: jc.notes,
      items: jc.items.map((i) => ({ ...i })),
    });
    setModalOpen(true);
  };

  const addCatalogItemToJob = (itemId: number) => {
    const found = catalog.find((c) => c.id === itemId);
    if (!found) return;
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          catalog_item_id: found.id,
          item_name: found.name,
          sku: found.sku,
          hsn_sac: found.hsn_sac,
          unit: found.unit,
          quantity: 1,
          unit_price: found.selling_price,
          gst_rate: found.gst_rate,
          serial_no: "",
          warranty_months: found.warranty_months,
        },
      ],
    }));
  };

  const addBundleToJob = (bundleId: number) => {
    const bundle = bundles.find((b) => b.id === bundleId);
    if (!bundle) return;
    const mapped: JobCardItem[] = bundle.items.map((bi) => ({
      catalog_item_id: bi.catalog_item_id,
      item_name: bi.item_name,
      sku: bi.sku,
      hsn_sac: bi.hsn_sac,
      unit: bi.unit,
      quantity: bi.quantity,
      unit_price: bi.selling_price,
      gst_rate: bi.gst_rate,
      serial_no: "",
      warranty_months: bi.warranty_months,
    }));
    setForm((prev) => ({ ...prev, items: [...prev.items, ...mapped] }));
  };

  const addManualLabourRow = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          catalog_item_id: null,
          item_name: "Repair / Service Labour",
          sku: "",
          hsn_sac: "998729",
          unit: "UNT",
          quantity: 1,
          unit_price: 0,
          gst_rate: 18,
          serial_no: "",
          warranty_months: 0,
        },
      ],
    }));
  };

  const saveJobCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id || !form.vehicle_id) {
      setError("Select a customer and registered vehicle (or use Number Plate Lookup).");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...form,
        odometer_in: Number(form.odometer_in) || 0,
        estimated_cost: Number(form.estimated_cost) || 0,
        advance_paid: Number(form.advance_paid) || 0,
        next_service_due_date: form.next_service_due_date || null,
        next_service_due_km: form.next_service_due_km ? Number(form.next_service_due_km) : null,
      };
      if (editingCard) {
        await api.put(`/job-cards/${editingCard.id}`, payload);
      } else {
        await api.post("/job-cards", payload);
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save Job Card.");
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (jc: JobCard, nextStatus: string) => {
    try {
      await api.patch(`/job-cards/${jc.id}/status`, { status: nextStatus });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status.");
    }
  };

  const convertToInvoice = async (jc: JobCard) => {
    if (
      !window.confirm(
        `Convert ${jc.job_card_no} (${jc.vehicle_reg_no}) into a finalized GST Tax Invoice? Advance of ${formatINR(
          jc.advance_paid
        )} will be carried forward and spare parts stock will be deducted.`
      )
    ) {
      return;
    }
    setError("");
    try {
      const inv = await api.post<{ invoice_no: string }>(`/job-cards/${jc.id}/convert-to-invoice`, {
        mark_delivered: true,
      });
      setNotice(`Converted ${jc.job_card_no} to Tax Invoice ${inv.invoice_no}!`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion failed.");
    }
  };

  const filteredVehiclesForCustomer = form.customer_id
    ? vehicles.filter((v) => v.customer_id === form.customer_id)
    : vehicles;

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search JC #, plate, customer, mechanic..."
              className="input-field pl-9"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field w-44 text-xs"
          >
            <option value="">All Statuses</option>
            {JOB_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <button type="button" onClick={openNewCard} className="btn-primary text-xs">
          <Plus className="h-4 w-4" />
          New Vehicle Check-In (Job Card)
        </button>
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

      {/* Job Cards Grid */}
      {loading ? (
        <div className="card-panel p-10 text-center text-xs text-muted">Loading job cards...</div>
      ) : cards.length === 0 ? (
        <div className="card-panel p-10 text-center">
          <Wrench className="mx-auto h-8 w-8 text-muted" />
          <p className="mt-2 text-sm font-semibold text-main">No Workshop Job Cards</p>
          <p className="mt-1 text-xs text-muted">
            Check in a bike, scooter, or car to track repairs, print claim slips, and convert to GST
            invoice in 1 click.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {cards.map((jc) => (
            <div key={jc.id} className="card-panel flex flex-col justify-between p-4">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-primary-600">
                        {jc.job_card_no}
                      </span>
                      <span className="rounded-md border border-border bg-subtle px-2 py-0.5 font-mono text-xs font-bold text-main">
                        {jc.vehicle_reg_no}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-main">
                      {jc.customer_name}{" "}
                      <span className="font-normal text-muted">({jc.customer_phone || "-"})</span>
                    </p>
                    <p className="text-[11px] text-muted">
                      {jc.vehicle_type} {jc.vehicle_make_model} • Odo:{" "}
                      {jc.odometer_in.toLocaleString("en-IN")} km • Fuel: {jc.fuel_level}
                    </p>
                  </div>

                  <select
                    value={jc.status}
                    onChange={(e) => void changeStatus(jc, e.target.value)}
                    className={`rounded-full border border-transparent px-2.5 py-1 text-[11px] font-semibold focus:outline-none ${
                      STATUS_STYLE[jc.status] || "bg-subtle text-main"
                    }`}
                  >
                    {JOB_STATUSES.map((s) => (
                      <option key={s} value={s} className="bg-card text-main">
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                {jc.reported_complaints && (
                  <p className="mt-3 rounded-lg bg-subtle p-2.5 text-xs text-main">
                    <span className="font-semibold text-muted">Complaints: </span>
                    {jc.reported_complaints}
                  </p>
                )}

                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg border border-border px-2.5 py-1.5">
                    <p className="text-[10px] text-muted">Mechanic</p>
                    <p className="truncate font-semibold text-main">
                      {jc.mechanic_assigned || "Unassigned"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-1.5">
                    <p className="text-[10px] text-muted">Items / Est.</p>
                    <p className="font-semibold text-main">
                      {formatINR(jc.items_estimated_total || jc.estimated_cost)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-1.5">
                    <p className="text-[10px] text-muted">Advance Paid</p>
                    <p className="font-semibold text-emerald-600">{formatINR(jc.advance_paid)}</p>
                  </div>
                </div>

                {jc.items.length > 0 && (
                  <p className="mt-2 text-[11px] text-muted">
                    Staged parts/labour: <strong>{jc.items.length}</strong> line item(s) • Created{" "}
                    {formatDate(jc.created_at)}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void downloadProtectedFile(
                        `/job-cards/${jc.id}/claim-slip.pdf?thermal=false`,
                        `${jc.job_card_no}_A4.pdf`,
                        true
                      )
                    }
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                    title="Print A4 Drop-Off Claim Slip"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    A4 Slip
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void downloadProtectedFile(
                        `/job-cards/${jc.id}/claim-slip.pdf?thermal=true`,
                        `${jc.job_card_no}_80mm.pdf`,
                        true
                      )
                    }
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                    title="Print 80mm Thermal Slip"
                  >
                    80mm
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditCard(jc)}
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  {!jc.linked_invoice_id && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete Job Card ${jc.job_card_no}?`)) return;
                        await api.delete(`/job-cards/${jc.id}`);
                        await loadAll();
                      }}
                      className="rounded-lg border border-border p-1 text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {jc.linked_invoice_id ? (
                  <button
                    type="button"
                    onClick={() => navigate("/invoices")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-600"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Billed: {jc.linked_invoice_no}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void convertToInvoice(jc)}
                    className="btn-primary py-1.5 text-xs"
                  >
                    <ArrowRightCircle className="h-3.5 w-3.5" />
                    Convert to Tax Invoice
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Job Card Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveJobCard}
            className="card-panel flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                {editingCard ? `Edit ${editingCard.job_card_no}` : "New Workshop Job Card"}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Instant Number Plate Lookup */}
              {!editingCard && (
                <div className="flex flex-wrap items-end gap-2 rounded-xl border border-primary-500/30 bg-primary-500/5 p-3">
                  <div className="flex-1">
                    <label className="mb-1 block text-xs font-semibold text-primary-700">
                      Instant Number Plate Lookup
                    </label>
                    <input
                      value={plateLookup}
                      onChange={(e) => setPlateLookup(e.target.value.toUpperCase())}
                      placeholder="Type registration no. (e.g., UP16 AB 1234) and click Lookup"
                      className="input-field font-mono uppercase"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePlateLookup()}
                    className="btn-primary text-xs"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Lookup Vehicle
                  </button>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Customer *</label>
                  <select
                    required
                    disabled={Boolean(editingCard)}
                    value={form.customer_id}
                    onChange={(e) => {
                      const cid = Number(e.target.value);
                      const firstVeh = vehicles.find((v) => v.customer_id === cid);
                      setForm({
                        ...form,
                        customer_id: cid,
                        vehicle_id: firstVeh?.id || 0,
                        odometer_in: firstVeh?.last_odometer_km || 0,
                      });
                    }}
                    className="input-field"
                  >
                    <option value={0}>-- Select Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Vehicle *</label>
                  <select
                    required
                    disabled={Boolean(editingCard)}
                    value={form.vehicle_id}
                    onChange={(e) => {
                      const vid = Number(e.target.value);
                      const veh = vehicles.find((v) => v.id === vid);
                      setForm({
                        ...form,
                        vehicle_id: vid,
                        customer_id: veh?.customer_id || form.customer_id,
                        odometer_in: veh?.last_odometer_km || form.odometer_in,
                      });
                    }}
                    className="input-field"
                  >
                    <option value={0}>-- Select Vehicle --</option>
                    {filteredVehiclesForCustomer.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.registration_no} — {v.make_model || v.vehicle_type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="input-field"
                  >
                    {JOB_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Odometer In (KM)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.odometer_in}
                    onChange={(e) =>
                      setForm({ ...form, odometer_in: Number(e.target.value) || 0 })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Fuel Level</label>
                  <select
                    value={form.fuel_level}
                    onChange={(e) => setForm({ ...form, fuel_level: e.target.value })}
                    className="input-field"
                  >
                    {["Reserve", "Quarter", "Half", "Three-Quarter", "Full"].map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Mechanic Assigned
                  </label>
                  <input
                    value={form.mechanic_assigned}
                    onChange={(e) => setForm({ ...form, mechanic_assigned: e.target.value })}
                    placeholder="Technician name"
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Estimated Cost (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.estimated_cost}
                    onChange={(e) =>
                      setForm({ ...form, estimated_cost: Number(e.target.value) || 0 })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Advance Paid (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.advance_paid}
                    onChange={(e) =>
                      setForm({ ...form, advance_paid: Number(e.target.value) || 0 })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Next Service Due Date
                  </label>
                  <input
                    type="date"
                    value={form.next_service_due_date}
                    onChange={(e) => setForm({ ...form, next_service_due_date: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Reported Complaints
                  </label>
                  <textarea
                    rows={2}
                    value={form.reported_complaints}
                    onChange={(e) => setForm({ ...form, reported_complaints: e.target.value })}
                    placeholder="Brake noise, oil change, chain loose, starting issue..."
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Accessories Received
                  </label>
                  <textarea
                    rows={2}
                    value={form.accessories_received}
                    onChange={(e) => setForm({ ...form, accessories_received: e.target.value })}
                    placeholder="Helmet, RC copy, tool kit, spare key..."
                    className="input-field"
                  />
                </div>
              </div>

              {/* Staged Parts & Labour for 1-Click Invoice Conversion */}
              <div className="space-y-2 rounded-xl border border-border p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-main">
                    Spare Parts &amp; Labour (SAC 998729)
                  </h4>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          addCatalogItemToJob(Number(e.target.value));
                          e.target.value = "";
                        }
                      }}
                      className="input-field w-48 py-1 text-xs"
                    >
                      <option value="">+ Add Part from Catalog</option>
                      {catalog.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({formatINR(c.selling_price)})
                        </option>
                      ))}
                    </select>
                    {bundles.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            addBundleToJob(Number(e.target.value));
                            e.target.value = "";
                          }
                        }}
                        className="input-field w-48 py-1 text-xs"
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
                      onClick={addManualLabourRow}
                      className="btn-secondary py-1 text-xs"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      + Labour
                    </button>
                  </div>
                </div>

                {form.items.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted">
                    No spare parts or labour staged yet. Add items now or later before converting to
                    Tax Invoice.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {form.items.map((line, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 items-center gap-2 rounded-lg bg-subtle p-2 text-xs"
                      >
                        <input
                          value={line.item_name}
                          onChange={(e) => {
                            const next = [...form.items];
                            next[idx] = { ...next[idx], item_name: e.target.value };
                            setForm({ ...form, items: next });
                          }}
                          className="input-field col-span-4 py-1 text-xs"
                          placeholder="Part or Labour"
                        />
                        <input
                          value={line.hsn_sac}
                          onChange={(e) => {
                            const next = [...form.items];
                            next[idx] = { ...next[idx], hsn_sac: e.target.value };
                            setForm({ ...form, items: next });
                          }}
                          className="input-field col-span-2 py-1 font-mono text-xs"
                          placeholder="HSN/SAC"
                        />
                        <input
                          type="number"
                          step="0.5"
                          min={0.5}
                          value={line.quantity}
                          onChange={(e) => {
                            const next = [...form.items];
                            next[idx] = { ...next[idx], quantity: Number(e.target.value) || 1 };
                            setForm({ ...form, items: next });
                          }}
                          className="input-field col-span-1 py-1 text-xs"
                          title="Qty"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={line.unit_price}
                          onChange={(e) => {
                            const next = [...form.items];
                            next[idx] = { ...next[idx], unit_price: Number(e.target.value) || 0 };
                            setForm({ ...form, items: next });
                          }}
                          className="input-field col-span-2 py-1 text-xs"
                          placeholder="Rate"
                        />
                        <select
                          value={line.gst_rate}
                          onChange={(e) => {
                            const next = [...form.items];
                            next[idx] = { ...next[idx], gst_rate: Number(e.target.value) };
                            setForm({ ...form, items: next });
                          }}
                          className="input-field col-span-2 py-1 text-xs"
                        >
                          {[0, 5, 12, 18, 28].map((r) => (
                            <option key={r} value={r}>
                              {r}% GST
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              items: prev.items.filter((_, i) => i !== idx),
                            }))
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
            </div>

            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? "Saving..." : "Save Job Card"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default JobCards;