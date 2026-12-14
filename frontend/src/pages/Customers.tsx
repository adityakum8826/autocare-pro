import React, { useCallback, useEffect, useState } from "react";
import {
  Bike,
  BookOpen,
  Car,
  Edit3,
  FileDown,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { api, downloadProtectedFile } from "../api/client";
import type { Customer, CustomerLedger, Vehicle } from "../types";
import { formatDate, formatINR, normalizeVehicleReg } from "../utils/format";

const EMPTY_CUSTOMER = {
  name: "",
  phone: "",
  email: "",
  gstin: "",
  billing_address: "",
  shipping_address: "",
  state_name: "",
  state_code: "",
  opening_balance: 0,
  notes: "",
};

const EMPTY_VEHICLE = {
  customer_id: 0,
  registration_no: "",
  vehicle_type: "Bike",
  make_model: "",
  fuel_type: "Petrol",
  color: "",
  chassis_no: "",
  engine_no: "",
  last_odometer_km: 0,
  next_service_due_date: "",
  next_service_due_km: "",
  notes: "",
};

export const Customers: React.FC = () => {
  const [tab, setTab] = useState<"customers" | "vehicles">("customers");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [search, setSearch] = useState("");
  const [serviceDueOnly, setServiceDueOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Customer modal
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [custForm, setCustForm] = useState(EMPTY_CUSTOMER);
  const [saving, setSaving] = useState(false);

  // Vehicle modal
  const [vehModalOpen, setVehModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vehForm, setVehForm] = useState(EMPTY_VEHICLE);

  // Ledger modal
  const [ledger, setLedger] = useState<CustomerLedger | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [custData, vehData] = await Promise.all([
        api.get<Customer[]>(`/customers?q=${encodeURIComponent(search)}`),
        api.get<Vehicle[]>(
          `/vehicles?q=${encodeURIComponent(search)}&service_due_only=${serviceDueOnly}`
        ),
      ]);
      setCustomers(custData);
      setVehicles(vehData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load customers & vehicles.");
    } finally {
      setLoading(false);
    }
  }, [search, serviceDueOnly]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadData(), 200);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const openNewCustomer = () => {
    setEditingCustomer(null);
    setCustForm(EMPTY_CUSTOMER);
    setCustModalOpen(true);
  };

  const openEditCustomer = (c: Customer) => {
    setEditingCustomer(c);
    setCustForm({
      name: c.name,
      phone: c.phone,
      email: c.email,
      gstin: c.gstin,
      billing_address: c.billing_address,
      shipping_address: c.shipping_address,
      state_name: c.state_name,
      state_code: c.state_code,
      opening_balance: c.opening_balance,
      notes: c.notes,
    });
    setCustModalOpen(true);
  };

  const saveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (editingCustomer) {
        await api.put(`/customers/${editingCustomer.id}`, custForm);
      } else {
        await api.post("/customers", custForm);
      }
      setCustModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save customer.");
    } finally {
      setSaving(false);
    }
  };

  const deleteCustomer = async (c: Customer) => {
    if (!window.confirm(`Deactivate customer "${c.name}"?`)) return;
    try {
      await api.delete(`/customers/${c.id}`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete customer.");
    }
  };

  const openNewVehicle = (preselectedCustomerId?: number) => {
    setEditingVehicle(null);
    setVehForm({
      ...EMPTY_VEHICLE,
      customer_id: preselectedCustomerId || customers[0]?.id || 0,
    });
    setVehModalOpen(true);
  };

  const openEditVehicle = (v: Vehicle) => {
    setEditingVehicle(v);
    setVehForm({
      customer_id: v.customer_id,
      registration_no: v.registration_no,
      vehicle_type: v.vehicle_type,
      make_model: v.make_model,
      fuel_type: v.fuel_type,
      color: v.color,
      chassis_no: v.chassis_no,
      engine_no: v.engine_no,
      last_odometer_km: v.last_odometer_km,
      next_service_due_date: v.next_service_due_date || "",
      next_service_due_km: v.next_service_due_km != null ? String(v.next_service_due_km) : "",
      notes: v.notes,
    });
    setVehModalOpen(true);
  };

  const saveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehForm.customer_id) {
      setError("Please select a customer first.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...vehForm,
        registration_no: normalizeVehicleReg(vehForm.registration_no),
        last_odometer_km: Number(vehForm.last_odometer_km) || 0,
        next_service_due_date: vehForm.next_service_due_date || null,
        next_service_due_km: vehForm.next_service_due_km ? Number(vehForm.next_service_due_km) : null,
      };
      if (editingVehicle) {
        await api.put(`/vehicles/${editingVehicle.id}`, payload);
      } else {
        await api.post("/vehicles", payload);
      }
      setVehModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save vehicle.");
    } finally {
      setSaving(false);
    }
  };

  const deleteVehicle = async (v: Vehicle) => {
    if (!window.confirm(`Remove vehicle "${v.registration_no}"?`)) return;
    try {
      await api.delete(`/vehicles/${v.id}`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove vehicle.");
    }
  };

  const openLedger = async (customerId: number) => {
    setLedgerLoading(true);
    setError("");
    try {
      const data = await api.get<CustomerLedger>(`/customers/${customerId}/ledger`);
      setLedger(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load account ledger.");
    } finally {
      setLedgerLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setTab("customers")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "customers" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Customers ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("vehicles")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === "vehicles" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Registered Vehicles ({vehicles.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === "customers"
                  ? "Search name, phone, GSTIN..."
                  : "Search plate (e.g. UP16 AB 1234)..."
              }
              className="input-field pl-9"
            />
          </div>
          {tab === "vehicles" && (
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs text-main">
              <input
                type="checkbox"
                checked={serviceDueOnly}
                onChange={(e) => setServiceDueOnly(e.target.checked)}
              />
              Service Due Only
            </label>
          )}
          <button type="button" onClick={openNewCustomer} className="btn-secondary text-xs">
            <UserPlus className="h-4 w-4" />
            Add Customer
          </button>
          <button type="button" onClick={() => openNewVehicle()} className="btn-primary text-xs">
            <Plus className="h-4 w-4" />
            Register Vehicle
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* Customers Table */}
      {tab === "customers" ? (
        <div className="card-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Contact &amp; GSTIN</th>
                <th className="px-4 py-3 text-center">Vehicles</th>
                <th className="px-4 py-3 text-right">Total Billed</th>
                <th className="px-4 py-3 text-right">Total Paid</th>
                <th className="px-4 py-3 text-right">Pending Due</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    Loading customers...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    No customers found. Add your first workshop customer to begin.
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-subtle/60">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-main">{c.name}</p>
                      <p className="text-[11px] text-muted">
                        {c.state_name ? `${c.state_name} (${c.state_code || "-"})` : c.billing_address || "-"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-main">{c.phone || "-"}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {c.gstin ? `GSTIN: ${c.gstin}` : c.email || "Unregistered"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => openNewVehicle(c.id)}
                        className="rounded-md bg-subtle px-2 py-1 font-semibold text-primary-600 hover:bg-primary-500/15"
                        title="Add vehicle for this customer"
                      >
                        {c.vehicle_count} + Add
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-main">
                      {formatINR(c.total_billed)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-emerald-600">
                      {formatINR(c.total_paid)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      <span className={c.pending_balance > 0 ? "text-rose-500" : "text-muted"}>
                        {formatINR(c.pending_balance)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openLedger(c.id)}
                          className="rounded-md border border-border px-2 py-1 text-[11px] font-medium text-main hover:bg-subtle"
                          title="View Account Ledger"
                        >
                          <BookOpen className="inline h-3.5 w-3.5 mr-1" />
                          Ledger
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadProtectedFile(
                              `/customers/${c.id}/statement.pdf`,
                              `Statement_${c.name}.pdf`,
                              true
                            )
                          }
                          className="rounded-md border border-border p-1 text-muted hover:bg-subtle hover:text-main"
                          title="Export Statement PDF"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditCustomer(c)}
                          className="rounded-md border border-border p-1 text-muted hover:bg-subtle hover:text-main"
                          title="Edit Customer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteCustomer(c)}
                          className="rounded-md border border-border p-1 text-rose-500 hover:bg-rose-500/10"
                          title="Deactivate Customer"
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
      ) : (
        /* Vehicles Table */
        <div className="card-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Reg. Number</th>
                <th className="px-4 py-3">Vehicle Details</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3 text-right">Last Odometer</th>
                <th className="px-4 py-3">Next Service Due</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {vehicles.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    No registered vehicles found.
                  </td>
                </tr>
              ) : (
                vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-subtle/60">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-subtle px-2.5 py-1 font-mono text-xs font-bold text-main">
                        {v.vehicle_type === "Car" || v.vehicle_type === "Commercial" ? (
                          <Car className="h-3.5 w-3.5 text-primary-600" />
                        ) : (
                          <Bike className="h-3.5 w-3.5 text-primary-600" />
                        )}
                        {v.registration_no}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-main">{v.make_model || v.vehicle_type}</p>
                      <p className="text-[11px] text-muted">
                        {v.vehicle_type} • {v.fuel_type} {v.color ? `• ${v.color}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-main">{v.customer_name}</p>
                      <p className="text-[11px] text-muted">{v.customer_phone || "-"}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-main">
                      {v.last_odometer_km.toLocaleString("en-IN")} km
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-main">{formatDate(v.next_service_due_date)}</p>
                      {v.next_service_due_km && (
                        <p className="text-[11px] text-muted">
                          or {v.next_service_due_km.toLocaleString("en-IN")} km
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditVehicle(v)}
                          className="rounded-md border border-border p-1 text-muted hover:bg-subtle hover:text-main"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteVehicle(v)}
                          className="rounded-md border border-border p-1 text-rose-500 hover:bg-rose-500/10"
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

      {/* Customer Form Modal */}
      {custModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveCustomer}
            className="card-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                {editingCustomer ? "Edit Customer" : "Add New Customer"}
              </h3>
              <button type="button" onClick={() => setCustModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted">Customer Name *</label>
                <input
                  required
                  value={custForm.name}
                  onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Phone</label>
                <input
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Email</label>
                <input
                  type="email"
                  value={custForm.email}
                  onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Customer GSTIN</label>
                <input
                  value={custForm.gstin}
                  onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value.toUpperCase() })}
                  placeholder="Optional 15-char GSTIN"
                  className="input-field font-mono uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Opening Balance (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={custForm.opening_balance}
                  onChange={(e) =>
                    setCustForm({ ...custForm, opening_balance: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">State Name</label>
                <input
                  value={custForm.state_name}
                  onChange={(e) => setCustForm({ ...custForm, state_name: e.target.value })}
                  placeholder="e.g., Uttar Pradesh"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  State Code (2-digit)
                </label>
                <input
                  value={custForm.state_code}
                  onChange={(e) => setCustForm({ ...custForm, state_code: e.target.value })}
                  placeholder="e.g., 09"
                  className="input-field font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted">Billing Address</label>
                <textarea
                  rows={2}
                  value={custForm.billing_address}
                  onChange={(e) => setCustForm({ ...custForm, billing_address: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted">Notes</label>
                <input
                  value={custForm.notes}
                  onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setCustModalOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? "Saving..." : "Save Customer"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Vehicle Form Modal */}
      {vehModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveVehicle}
            className="card-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                {editingVehicle ? "Edit Vehicle" : "Register Vehicle"}
              </h3>
              <button type="button" onClick={() => setVehModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted">Customer *</label>
                <select
                  required
                  value={vehForm.customer_id}
                  onChange={(e) => setVehForm({ ...vehForm, customer_id: Number(e.target.value) })}
                  className="input-field"
                >
                  <option value={0}>-- Select Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Registration No. *
                </label>
                <input
                  required
                  value={vehForm.registration_no}
                  onChange={(e) =>
                    setVehForm({ ...vehForm, registration_no: e.target.value.toUpperCase() })
                  }
                  placeholder="UP16 AB 1234"
                  className="input-field font-mono uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Vehicle Type</label>
                <select
                  value={vehForm.vehicle_type}
                  onChange={(e) => setVehForm({ ...vehForm, vehicle_type: e.target.value })}
                  className="input-field"
                >
                  <option value="Bike">Bike</option>
                  <option value="Scooter">Scooter</option>
                  <option value="Car">Car</option>
                  <option value="Commercial">Commercial</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Make &amp; Model</label>
                <input
                  value={vehForm.make_model}
                  onChange={(e) => setVehForm({ ...vehForm, make_model: e.target.value })}
                  placeholder="e.g., Royal Enfield Classic 350 / Activa 6G"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Fuel Type</label>
                <select
                  value={vehForm.fuel_type}
                  onChange={(e) => setVehForm({ ...vehForm, fuel_type: e.target.value })}
                  className="input-field"
                >
                  <option value="Petrol">Petrol</option>
                  <option value="Diesel">Diesel</option>
                  <option value="CNG">CNG</option>
                  <option value="Electric">Electric</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Last Odometer (KM)
                </label>
                <input
                  type="number"
                  min={0}
                  value={vehForm.last_odometer_km}
                  onChange={(e) =>
                    setVehForm({ ...vehForm, last_odometer_km: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Color</label>
                <input
                  value={vehForm.color}
                  onChange={(e) => setVehForm({ ...vehForm, color: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Chassis No.</label>
                <input
                  value={vehForm.chassis_no}
                  onChange={(e) => setVehForm({ ...vehForm, chassis_no: e.target.value })}
                  className="input-field font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Engine No.</label>
                <input
                  value={vehForm.engine_no}
                  onChange={(e) => setVehForm({ ...vehForm, engine_no: e.target.value })}
                  className="input-field font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Next Service Due Date
                </label>
                <input
                  type="date"
                  value={vehForm.next_service_due_date}
                  onChange={(e) =>
                    setVehForm({ ...vehForm, next_service_due_date: e.target.value })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Next Service Due KM
                </label>
                <input
                  type="number"
                  min={0}
                  value={vehForm.next_service_due_km}
                  onChange={(e) => setVehForm({ ...vehForm, next_service_due_km: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setVehModalOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? "Saving..." : "Save Vehicle"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Account Ledger Modal */}
      {(ledger || ledgerLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="card-panel flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-main">
                  Account Ledger — {ledger?.customer.name || "Loading..."}
                </h3>
                <p className="text-xs text-muted">{ledger?.customer.phone}</p>
              </div>
              <div className="flex items-center gap-2">
                {ledger && (
                  <button
                    type="button"
                    onClick={() =>
                      void downloadProtectedFile(
                        `/customers/${ledger.customer.id}/statement.pdf`,
                        `Statement_${ledger.customer.name}.pdf`,
                        true
                      )
                    }
                    className="btn-primary py-1.5 text-xs"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Statement PDF
                  </button>
                )}
                <button type="button" onClick={() => setLedger(null)}>
                  <X className="h-4 w-4 text-muted" />
                </button>
              </div>
            </div>

            {ledgerLoading || !ledger ? (
              <div className="p-10 text-center text-xs text-muted">Loading ledger...</div>
            ) : (
              <div className="flex-1 overflow-y-auto p-5">
                <div className="mb-4 grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-border bg-subtle p-3">
                    <p className="text-[11px] text-muted">Total Billed</p>
                    <p className="text-base font-bold text-main">
                      {formatINR(ledger.total_billed)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-subtle p-3">
                    <p className="text-[11px] text-muted">Total Paid</p>
                    <p className="text-base font-bold text-emerald-600">
                      {formatINR(ledger.total_paid)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-subtle p-3">
                    <p className="text-[11px] text-muted">Pending Balance</p>
                    <p className="text-base font-bold text-rose-500">
                      {formatINR(ledger.pending_balance)}
                    </p>
                  </div>
                </div>

                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Ref</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2 text-right">Debit</th>
                      <th className="px-3 py-2 text-right">Credit</th>
                      <th className="px-3 py-2 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {ledger.entries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-muted">
                          No transactions recorded for this customer yet.
                        </td>
                      </tr>
                    ) : (
                      ledger.entries.map((e, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2">{formatDate(e.entry_date)}</td>
                          <td className="px-3 py-2 font-mono">{e.reference_no}</td>
                          <td className="px-3 py-2">{e.description}</td>
                          <td className="px-3 py-2 text-right">
                            {e.debit > 0 ? formatINR(e.debit) : "-"}
                          </td>
                          <td className="px-3 py-2 text-right text-emerald-600">
                            {e.credit > 0 ? formatINR(e.credit) : "-"}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold">
                            {formatINR(e.running_balance)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Customers;