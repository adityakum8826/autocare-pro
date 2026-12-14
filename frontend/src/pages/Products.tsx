import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Barcode,
  Boxes,
  CheckSquare,
  Download,
  Edit3,
  Grid3X3,
  Layers,
  List,
  PackagePlus,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, downloadProtectedFile } from "../api/client";
import { BarcodePrintModal } from "../components/BarcodePrintModal";
import type { CatalogItem, CatalogPresets, ProductBundle } from "../types";
import { formatINR } from "../utils/format";

const PAGE_SIZE = 50;

const CATEGORY_META = [
  { code: "ALL", label: "All" },
  { code: "ENG", label: "Engine" },
  { code: "OIL", label: "Oils & Lubes" },
  { code: "BRK", label: "Brakes & Clutch" },
  { code: "TYR", label: "Tyres & Tubes" },
  { code: "ELC", label: "Battery & Elec." },
  { code: "FLT", label: "Filters & Cables" },
  { code: "BDY", label: "Body & Lights" },
  { code: "SRV", label: "Labour / Service" },
];

const EMPTY_ITEM = {
  name: "",
  sku: "",
  hsn_sac: "87141090",
  item_type: "part" as "part" | "service",
  category: "ENG",
  unit: "PCS",
  purchase_price: 0,
  selling_price: 0,
  gst_rate: 18,
  warranty_months: 0,
  stock_qty: 0,
  low_stock_threshold: 5,
  description: "",
};

export const Products: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"catalog" | "fast_grid" | "bundles">("catalog");
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [bundles, setBundles] = useState<ProductBundle[]>([]);
  const [presets, setPresets] = useState<CatalogPresets | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Discovery, Filters, Sort & Pagination (SRS FR-03: memoized client filtering + 50/page)
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [quickFilter, setQuickFilter] = useState<"all" | "ready" | "low" | "unpriced">("all");
  const [sortBy, setSortBy] = useState<"name" | "price_asc" | "price_desc" | "stock_asc">("name");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [page, setPage] = useState(1);

  // Selection, Bulk Ops & Barcode Modal
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [barcodeModalOpen, setBarcodeModalOpen] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    markup_percent: "",
    gst_rate: "",
    warranty_months: "",
    hsn_sac: "",
  });

  // Fast Pricing & Stock Grid dirty map
  const [gridEdits, setGridEdits] = useState<
    Record<
      number,
      { purchase_price: number; selling_price: number; stock_qty: number; warranty_months: number }
    >
  >({});
  const [savingGrid, setSavingGrid] = useState(false);

  // Add/Edit Part Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [itemForm, setItemForm] = useState(EMPTY_ITEM);

  // Quick Restock Modal
  const [restockItem, setRestockItem] = useState<CatalogItem | null>(null);
  const [restockForm, setRestockForm] = useState({
    add_qty: 1,
    new_purchase_price: "",
    new_selling_price: "",
  });

  // Service Kit / Bundle Modal
  const [bundleModalOpen, setBundleModalOpen] = useState(false);
  const [editingBundle, setEditingBundle] = useState<ProductBundle | null>(null);
  const [bundleForm, setBundleForm] = useState<{
    name: string;
    code: string;
    description: string;
    items: { catalog_item_id: number; quantity: number }[];
  }>({ name: "", code: "", description: "", items: [] });

  const importInputRef = useRef<HTMLInputElement>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [itemsRes, bundlesRes, presetsRes] = await Promise.all([
        api.get<CatalogItem[]>("/catalog/items"),
        api.get<ProductBundle[]>("/catalog/bundles"),
        api.get<CatalogPresets>("/catalog/presets"),
      ]);
      setItems(itemsRes);
      setBundles(bundlesRes);
      setPresets(presetsRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inventory catalog.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Fast memoized filtering & sorting (<100ms for 5,000 items)
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (category !== "ALL" && item.category !== category) return false;
      if (quickFilter === "ready") {
        if (item.selling_price <= 0) return false;
        if (item.item_type === "part" && item.stock_qty <= 0) return false;
      } else if (quickFilter === "low") {
        if (item.item_type !== "part" || item.stock_qty > item.low_stock_threshold) return false;
      } else if (quickFilter === "unpriced") {
        if (item.selling_price > 0) return false;
      }

      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.hsn_sac.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === "price_asc") return a.selling_price - b.selling_price;
      if (sortBy === "price_desc") return b.selling_price - a.selling_price;
      if (sortBy === "stock_asc") return a.stock_qty - b.stock_qty;
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [items, search, category, quickFilter, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [search, category, quickFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const pagedItems = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, page]);

  const selectedItems = useMemo(
    () => items.filter((i) => selectedIds.includes(i.id)),
    [items, selectedIds]
  );

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectPage = () => {
    const pageIds = pagedItems.map((i) => i.id);
    const allSelected = pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const openNewItem = () => {
    setEditingItem(null);
    setItemForm(EMPTY_ITEM);
    setItemModalOpen(true);
  };

  const openEditItem = (item: CatalogItem) => {
    setEditingItem(item);
    setItemForm({
      name: item.name,
      sku: item.sku,
      hsn_sac: item.hsn_sac,
      item_type: item.item_type,
      category: item.category,
      unit: item.unit,
      purchase_price: item.purchase_price,
      selling_price: item.selling_price,
      gst_rate: item.gst_rate,
      warranty_months: item.warranty_months,
      stock_qty: item.stock_qty,
      low_stock_threshold: item.low_stock_threshold,
      description: item.description,
    });
    setItemModalOpen(true);
  };

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      if (editingItem) {
        await api.put(`/catalog/items/${editingItem.id}`, itemForm);
      } else {
        await api.post("/catalog/items", itemForm);
      }
      setItemModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save item.");
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockItem) return;
    setError("");
    try {
      await api.post(`/catalog/items/${restockItem.id}/restock`, {
        add_qty: Number(restockForm.add_qty),
        new_purchase_price: restockForm.new_purchase_price
          ? Number(restockForm.new_purchase_price)
          : undefined,
        new_selling_price: restockForm.new_selling_price
          ? Number(restockForm.new_selling_price)
          : undefined,
      });
      setRestockItem(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restock failed.");
    }
  };

  const handleFastGridChange = (
    item: CatalogItem,
    field: "purchase_price" | "selling_price" | "stock_qty" | "warranty_months",
    value: number
  ) => {
    setGridEdits((prev) => {
      const existing = prev[item.id] || {
        purchase_price: item.purchase_price,
        selling_price: item.selling_price,
        stock_qty: item.stock_qty,
        warranty_months: item.warranty_months,
      };
      return {
        ...prev,
        [item.id]: { ...existing, [field]: value },
      };
    });
  };

  const saveFastGrid = async () => {
    const rows = Object.entries(gridEdits).map(([idStr, vals]) => ({
      id: Number(idStr),
      ...vals,
    }));
    if (rows.length === 0) return;
    setSavingGrid(true);
    setError("");
    try {
      const res = await api.post<{ updated_count: number }>("/catalog/fast-grid", { rows });
      setGridEdits({});
      setNotice(`Batch saved ${res.updated_count} item(s).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch save failed.");
    } finally {
      setSavingGrid(false);
    }
  };

  const applyBulkAction = async (softDelete = false) => {
    if (selectedIds.length === 0) return;
    if (softDelete && !window.confirm(`Soft-delete ${selectedIds.length} selected item(s)?`)) {
      return;
    }
    setError("");
    try {
      const payload: Record<string, unknown> = {
        ids: selectedIds,
        soft_delete: softDelete,
      };
      if (!softDelete) {
        if (bulkForm.markup_percent !== "") payload.markup_percent = Number(bulkForm.markup_percent);
        if (bulkForm.gst_rate !== "") payload.gst_rate = Number(bulkForm.gst_rate);
        if (bulkForm.warranty_months !== "") payload.warranty_months = Number(bulkForm.warranty_months);
        if (bulkForm.hsn_sac.trim()) payload.hsn_sac = bulkForm.hsn_sac.trim();
      }
      const res = await api.post<{ affected_count: number }>("/catalog/bulk-action", payload);
      setBulkModalOpen(false);
      setSelectedIds([]);
      setBulkForm({ markup_percent: "", gst_rate: "", warranty_months: "", hsn_sac: "" });
      setNotice(`Bulk updated ${res.affected_count} item(s).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk update failed.");
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      const res = await api.upload<{ created: number; updated: number }>("/catalog/import", file);
      setNotice(`Imported ${res.created} new and updated ${res.updated} existing catalog items.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      e.target.value = "";
    }
  };

  // Service Kit CRUD
  const openNewBundle = () => {
    setEditingBundle(null);
    setBundleForm({
      name: "",
      code: "",
      description: "",
      items: items[0] ? [{ catalog_item_id: items[0].id, quantity: 1 }] : [],
    });
    setBundleModalOpen(true);
  };

  const openEditBundle = (b: ProductBundle) => {
    setEditingBundle(b);
    setBundleForm({
      name: b.name,
      code: b.code,
      description: b.description,
      items: b.items.map((bi) => ({ catalog_item_id: bi.catalog_item_id, quantity: bi.quantity })),
    });
    setBundleModalOpen(true);
  };

  const saveBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bundleForm.items.length === 0) {
      setError("Add at least one spare part or labour item to the Service Kit.");
      return;
    }
    setError("");
    try {
      if (editingBundle) {
        await api.put(`/catalog/bundles/${editingBundle.id}`, bundleForm);
      } else {
        await api.post("/catalog/bundles", bundleForm);
      }
      setBundleModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save service kit.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Tabs & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setActiveTab("catalog")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "catalog" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Parts &amp; Labour ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("fast_grid")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "fast_grid" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            Fast Price &amp; Stock Grid
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("bundles")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "bundles" ? "bg-primary-600 text-white" : "text-muted hover:text-main"
            }`}
          >
            <Layers className="mr-1 inline h-3.5 w-3.5" />
            Service Kits ({bundles.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="btn-secondary text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Excel/CSV
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadProtectedFile("/catalog/export/excel", "SpareParts_Catalog.xlsx")
            }
            className="btn-secondary text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>
          {activeTab === "bundles" ? (
            <button type="button" onClick={openNewBundle} className="btn-primary text-xs">
              <Plus className="h-4 w-4" />
              New Service Kit
            </button>
          ) : (
            <button type="button" onClick={openNewItem} className="btn-primary text-xs">
              <Plus className="h-4 w-4" />
              Add Part / Labour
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

      {/* Search & Category Filter Bar for Catalog and Fast Grid */}
      {activeTab !== "bundles" && (
        <div className="card-panel space-y-3 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by part name, SKU, HSN/SAC, description..."
                className="input-field pl-9"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-border bg-app p-1 text-xs">
              {(
                [
                  ["all", "All"],
                  ["ready", "Ready to Sell"],
                  ["low", "Low Stock"],
                  ["unpriced", "Unpriced ₹0"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setQuickFilter(key)}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    quickFilter === key
                      ? "bg-primary-600 text-white"
                      : "text-muted hover:text-main"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="input-field w-40 text-xs"
            >
              <option value="name">Sort: Name (A-Z)</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="stock_asc">Stock: Lowest First</option>
            </select>

            {activeTab === "catalog" && (
              <div className="flex rounded-lg border border-border bg-app p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`rounded-md p-1.5 ${
                    viewMode === "table" ? "bg-primary-600 text-white" : "text-muted"
                  }`}
                  title="Table View"
                >
                  <List className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("cards")}
                  className={`rounded-md p-1.5 ${
                    viewMode === "cards" ? "bg-primary-600 text-white" : "text-muted"
                  }`}
                  title="Card Grid View"
                >
                  <Grid3X3 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_META.map((cat) => (
              <button
                key={cat.code}
                type="button"
                onClick={() => setCategory(cat.code)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  category === cat.code
                    ? "bg-primary-600 text-white"
                    : "border border-border bg-subtle text-muted hover:text-main"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Multi-Select Bulk Action Toolbar */}
          {activeTab === "catalog" && selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary-500/40 bg-primary-500/10 px-3 py-2 text-xs">
              <span className="font-semibold text-main">
                <CheckSquare className="mr-1.5 inline h-4 w-4 text-primary-600" />
                {selectedIds.length} item(s) selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(true)}
                  className="btn-secondary py-1 text-xs"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Bulk Markup / GST / HSN
                </button>
                <button
                  type="button"
                  onClick={() => setBarcodeModalOpen(true)}
                  className="btn-primary py-1 text-xs"
                >
                  <Barcode className="h-3.5 w-3.5" />
                  Print Code-39 Barcodes
                </button>
                <button
                  type="button"
                  onClick={() => void applyBulkAction(true)}
                  className="btn-danger py-1 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Selected
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: Catalog View (Table or Card Grid) */}
      {activeTab === "catalog" && (
        <>
          {viewMode === "table" ? (
            <div className="card-panel overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
                  <tr>
                    <th className="w-8 px-3 py-3">
                      <input
                        type="checkbox"
                        checked={
                          pagedItems.length > 0 &&
                          pagedItems.every((i) => selectedIds.includes(i.id))
                        }
                        onChange={toggleSelectPage}
                      />
                    </th>
                    <th className="px-3 py-3">Part / Service</th>
                    <th className="px-3 py-3">SKU / HSN</th>
                    <th className="px-3 py-3">Cat.</th>
                    <th className="px-3 py-3 text-right">Purchase Cost</th>
                    <th className="px-3 py-3 text-right">Selling Price</th>
                    <th className="px-3 py-3 text-right">GST</th>
                    <th className="px-3 py-3 text-right">Stock</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-muted">
                        Loading catalog...
                      </td>
                    </tr>
                  ) : pagedItems.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-muted">
                        No matching spare parts or labour entries found.
                      </td>
                    </tr>
                  ) : (
                    pagedItems.map((item) => {
                      const isLow =
                        item.item_type === "part" && item.stock_qty <= item.low_stock_threshold;
                      return (
                        <tr key={item.id} className="hover:bg-subtle/60">
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(item.id)}
                              onChange={() => toggleSelect(item.id)}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-main">{item.name}</p>
                            <p className="text-[11px] text-muted">
                              {item.item_type === "service" ? "Labour/Service" : item.unit}
                              {item.warranty_months > 0
                                ? ` • ${item.warranty_months} mo warranty`
                                : ""}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">
                            <p className="text-main">{item.sku}</p>
                            <p className="text-muted">HSN: {item.hsn_sac}</p>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="rounded bg-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-main">
                              {item.category}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right text-muted">
                            {formatINR(item.purchase_price)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-main">
                            {formatINR(item.selling_price)}
                          </td>
                          <td className="px-3 py-2.5 text-right">{item.gst_rate}%</td>
                          <td className="px-3 py-2.5 text-right">
                            {item.item_type === "service" ? (
                              <span className="text-muted">Service</span>
                            ) : (
                              <span
                                className={`rounded-full px-2 py-0.5 font-semibold ${
                                  item.stock_qty <= 0
                                    ? "bg-rose-500/15 text-rose-600"
                                    : isLow
                                    ? "bg-amber-500/15 text-amber-600"
                                    : "bg-emerald-500/15 text-emerald-600"
                                }`}
                              >
                                {item.stock_qty} {item.unit}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {item.item_type === "part" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRestockItem(item);
                                    setRestockForm({
                                      add_qty: 5,
                                      new_purchase_price: String(item.purchase_price),
                                      new_selling_price: String(item.selling_price),
                                    });
                                  }}
                                  className="rounded-md border border-border px-2 py-1 text-[11px] font-semibold text-emerald-600 hover:bg-emerald-500/10"
                                  title="Quick +Stock"
                                >
                                  <PackagePlus className="inline h-3.5 w-3.5 mr-0.5" />
                                  +Stock
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditItem(item)}
                                className="rounded-md border border-border p-1 text-muted hover:bg-subtle hover:text-main"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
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
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {pagedItems.map((item) => (
                <div key={item.id} className="card-panel flex flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded bg-subtle px-2 py-0.5 font-mono text-[10px] font-semibold text-primary-600">
                        {item.category} • {item.sku}
                      </span>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleSelect(item.id)}
                      />
                    </div>
                    <h4 className="mt-2 text-sm font-bold text-main">{item.name}</h4>
                    <p className="mt-0.5 text-[11px] text-muted">
                      HSN {item.hsn_sac} • GST {item.gst_rate}%
                    </p>
                  </div>
                  <div className="mt-4 flex items-end justify-between border-t border-border pt-3">
                    <div>
                      <p className="text-[11px] text-muted">
                        Cost: {formatINR(item.purchase_price)}
                      </p>
                      <p className="text-base font-bold text-main">
                        {formatINR(item.selling_price)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-main">
                        {item.item_type === "service"
                          ? "Labour"
                          : `${item.stock_qty} ${item.unit}`}
                      </p>
                      <button
                        type="button"
                        onClick={() => openEditItem(item)}
                        className="mt-1 text-[11px] font-semibold text-primary-600 hover:underline"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination (50/page) */}
          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              Showing {pagedItems.length} of {filteredItems.length} items (Page {page} of{" "}
              {totalPages})
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="btn-secondary py-1 text-xs"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="btn-secondary py-1 text-xs"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: Fast Price & Stock Grid (Inline Batch Save) */}
      {activeTab === "fast_grid" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
            <p className="text-xs text-muted">
              Edit purchase cost, selling price, stock quantity, and warranty inline across rows,
              then save all changes in a single batch.
            </p>
            <button
              type="button"
              disabled={Object.keys(gridEdits).length === 0 || savingGrid}
              onClick={() => void saveFastGrid()}
              className="btn-primary text-xs"
            >
              <Save className="h-4 w-4" />
              {savingGrid
                ? "Saving..."
                : `Batch Save (${Object.keys(gridEdits).length} modified)`}
            </button>
          </div>

          <div className="card-panel overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-subtle text-[11px] uppercase text-muted">
                <tr>
                  <th className="px-3 py-2.5">Part / SKU</th>
                  <th className="px-3 py-2.5 w-36">Purchase Cost (₹)</th>
                  <th className="px-3 py-2.5 w-36">Selling Price (₹)</th>
                  <th className="px-3 py-2.5 w-32">Stock Qty</th>
                  <th className="px-3 py-2.5 w-32">Warranty (Mo)</th>
                  <th className="px-3 py-2.5 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pagedItems.map((item) => {
                  const row = gridEdits[item.id] || {
                    purchase_price: item.purchase_price,
                    selling_price: item.selling_price,
                    stock_qty: item.stock_qty,
                    warranty_months: item.warranty_months,
                  };
                  const dirty = Boolean(gridEdits[item.id]);
                  const margin = row.selling_price - row.purchase_price;
                  return (
                    <tr key={item.id} className={dirty ? "bg-primary-500/5" : ""}>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-main">{item.name}</p>
                        <p className="font-mono text-[11px] text-muted">{item.sku}</p>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.purchase_price}
                          onChange={(e) =>
                            handleFastGridChange(item, "purchase_price", Number(e.target.value) || 0)
                          }
                          className="input-field py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.selling_price}
                          onChange={(e) =>
                            handleFastGridChange(item, "selling_price", Number(e.target.value) || 0)
                          }
                          className="input-field py-1 text-xs font-semibold"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={row.stock_qty}
                          onChange={(e) =>
                            handleFastGridChange(item, "stock_qty", Number(e.target.value) || 0)
                          }
                          className="input-field py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={row.warranty_months}
                          onChange={(e) =>
                            handleFastGridChange(
                              item,
                              "warranty_months",
                              Math.max(0, Number(e.target.value) || 0)
                            )
                          }
                          className="input-field py-1 text-xs"
                        />
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-semibold ${
                          margin >= 0 ? "text-emerald-600" : "text-rose-500"
                        }`}
                      >
                        {formatINR(margin)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Service Kits / Multi-Item Bundles */}
      {activeTab === "bundles" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {bundles.length === 0 ? (
            <div className="card-panel col-span-full p-10 text-center">
              <Boxes className="mx-auto h-8 w-8 text-muted" />
              <p className="mt-2 text-sm font-semibold text-main">No Periodic Service Kits yet</p>
              <p className="mt-1 text-xs text-muted">
                Bundle common oil, filters, spark plugs, and labour into 1-click Service Kits for
                rapid invoicing.
              </p>
              <button type="button" onClick={openNewBundle} className="btn-primary mt-4 text-xs">
                <Plus className="h-4 w-4" />
                Create First Service Kit
              </button>
            </div>
          ) : (
            bundles.map((b) => (
              <div key={b.id} className="card-panel flex flex-col justify-between p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-main">{b.name}</h3>
                      {b.code && <p className="font-mono text-[11px] text-muted">{b.code}</p>}
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        b.buildable_qty > 0
                          ? "bg-emerald-500/15 text-emerald-600"
                          : "bg-rose-500/15 text-rose-600"
                      }`}
                    >
                      {b.buildable_qty >= 999 ? "Service Only" : `${b.buildable_qty} Kits Ready`}
                    </span>
                  </div>
                  {b.description && <p className="mt-1.5 text-xs text-muted">{b.description}</p>}

                  <ul className="mt-3 space-y-1 border-t border-border pt-2.5 text-xs">
                    {b.items.map((bi) => (
                      <li key={bi.id} className="flex justify-between text-muted">
                        <span className="truncate pr-2">
                          {bi.quantity}× {bi.item_name}
                        </span>
                        <span className="font-medium text-main">
                          {formatINR(bi.selling_price * bi.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 border-t border-border pt-3">
                  <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                    <div className="rounded bg-subtle p-1.5">
                      <p className="text-muted">Subtotal</p>
                      <p className="font-bold text-main">{formatINR(b.subtotal)}</p>
                    </div>
                    <div className="rounded bg-subtle p-1.5">
                      <p className="text-muted">Cost</p>
                      <p className="font-semibold text-muted">{formatINR(b.cost_total)}</p>
                    </div>
                    <div className="rounded bg-subtle p-1.5">
                      <p className="text-muted">Est. Profit</p>
                      <p className="font-bold text-emerald-600">{formatINR(b.estimated_profit)}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEditBundle(b)}
                      className="btn-secondary py-1 text-xs"
                    >
                      Edit Kit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete Service Kit "${b.name}"?`)) return;
                        await api.delete(`/catalog/bundles/${b.id}`);
                        await loadAll();
                      }}
                      className="rounded-lg border border-border px-2.5 py-1 text-xs text-rose-500 hover:bg-rose-500/10"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Add / Edit Item Modal */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveItem}
            className="card-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                {editingItem ? "Edit Spare Part / Labour" : "Add Spare Part / Labour"}
              </h3>
              <button type="button" onClick={() => setItemModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted">Item Name *</label>
                <input
                  required
                  value={itemForm.name}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  placeholder="e.g., Castrol Power1 10W-40 1L / General 2W Service Labour"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">SKU / Code *</label>
                <input
                  required
                  value={itemForm.sku}
                  onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value.toUpperCase() })}
                  placeholder="OIL-CAS-10W40"
                  className="input-field font-mono uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Type</label>
                <select
                  value={itemForm.item_type}
                  onChange={(e) => {
                    const nextType = e.target.value as "part" | "service";
                    setItemForm({
                      ...itemForm,
                      item_type: nextType,
                      category: nextType === "service" ? "SRV" : itemForm.category,
                      hsn_sac: nextType === "service" ? "998729" : itemForm.hsn_sac,
                    });
                  }}
                  className="input-field"
                >
                  <option value="part">Spare Part / Consumable (Tracks Stock)</option>
                  <option value="service">Labour / Repair Service (No Stock)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Category</label>
                <select
                  value={itemForm.category}
                  onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                  className="input-field"
                >
                  {(presets?.categories || []).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  HSN / SAC Code (Quick Presets Below)
                </label>
                <input
                  value={itemForm.hsn_sac}
                  onChange={(e) => setItemForm({ ...itemForm, hsn_sac: e.target.value })}
                  className="input-field font-mono"
                />
              </div>

              {/* Automotive HSN Quick-Fill Presets */}
              {presets && (
                <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                  {presets.hsn_presets.map((p) => (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() =>
                        setItemForm({ ...itemForm, hsn_sac: p.code, gst_rate: p.gst_rate })
                      }
                      className="rounded-md border border-border bg-subtle px-2 py-1 text-[11px] text-muted hover:border-primary-500 hover:text-main"
                    >
                      {p.code} ({p.label} • {p.gst_rate}%)
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Purchase Cost (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={itemForm.purchase_price}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, purchase_price: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Selling Price (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={itemForm.selling_price}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, selling_price: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">GST Rate (%)</label>
                <select
                  value={itemForm.gst_rate}
                  onChange={(e) => setItemForm({ ...itemForm, gst_rate: Number(e.target.value) })}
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
                <label className="mb-1 block text-xs font-medium text-muted">Unit (UQC)</label>
                <select
                  value={itemForm.unit}
                  onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
                  className="input-field"
                >
                  {(presets?.uqc_options || ["PCS", "NOS", "SET", "LTR", "UNT"]).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Stock Quantity</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={itemForm.stock_qty}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, stock_qty: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Low-Stock Alert Threshold
                </label>
                <input
                  type="number"
                  min={0}
                  value={itemForm.low_stock_threshold}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, low_stock_threshold: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Warranty (Months)
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={itemForm.warranty_months}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, warranty_months: Number(e.target.value) || 0 })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Description</label>
                <input
                  value={itemForm.description}
                  onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save Item
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick +Stock Modal */}
      {restockItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleRestock} className="card-panel w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">Quick Restock — {restockItem.name}</h3>
              <button type="button" onClick={() => setRestockItem(null)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-xs text-muted">
                Current Stock:{" "}
                <strong className="text-main">
                  {restockItem.stock_qty} {restockItem.unit}
                </strong>
              </p>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Quantity to Add *</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  required
                  value={restockForm.add_qty}
                  onChange={(e) =>
                    setRestockForm({ ...restockForm, add_qty: Number(e.target.value) || 1 })
                  }
                  className="input-field"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Update Purchase Cost
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={restockForm.new_purchase_price}
                    onChange={(e) =>
                      setRestockForm({ ...restockForm, new_purchase_price: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Update Selling Price
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={restockForm.new_selling_price}
                    onChange={(e) =>
                      setRestockForm({ ...restockForm, new_selling_price: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button type="button" onClick={() => setRestockItem(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Add Stock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Update Modal */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="card-panel w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                Bulk Update ({selectedIds.length} items)
              </h3>
              <button type="button" onClick={() => setBulkModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <p className="text-muted">Leave any field blank to keep its existing value.</p>
              <div>
                <label className="mb-1 block font-medium text-muted">
                  Markup % Over Purchase Cost
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={bulkForm.markup_percent}
                  onChange={(e) => setBulkForm({ ...bulkForm, markup_percent: e.target.value })}
                  placeholder="e.g., 25 for +25% over purchase cost"
                  className="input-field"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-muted">GST Rate (%)</label>
                  <select
                    value={bulkForm.gst_rate}
                    onChange={(e) => setBulkForm({ ...bulkForm, gst_rate: e.target.value })}
                    className="input-field"
                  >
                    <option value="">No Change</option>
                    {[0, 5, 12, 18, 28].map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-muted">Warranty (Months)</label>
                  <input
                    type="number"
                    min={0}
                    value={bulkForm.warranty_months}
                    onChange={(e) => setBulkForm({ ...bulkForm, warranty_months: e.target.value })}
                    placeholder="No change"
                    className="input-field"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">HSN / SAC Code</label>
                <input
                  value={bulkForm.hsn_sac}
                  onChange={(e) => setBulkForm({ ...bulkForm, hsn_sac: e.target.value })}
                  placeholder="No change"
                  className="input-field font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="button" onClick={() => void applyBulkAction(false)} className="btn-primary">
                Apply Bulk Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Service Kit Modal */}
      {bundleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={saveBundle}
            className="card-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
              <h3 className="text-sm font-bold text-main">
                {editingBundle ? "Edit Service Kit" : "New Periodic Service Kit"}
              </h3>
              <button type="button" onClick={() => setBundleModalOpen(false)}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Kit Name *</label>
                  <input
                    required
                    value={bundleForm.name}
                    onChange={(e) => setBundleForm({ ...bundleForm, name: e.target.value })}
                    placeholder="e.g., General 2-Wheeler Periodic Service"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Kit Code</label>
                  <input
                    value={bundleForm.code}
                    onChange={(e) =>
                      setBundleForm({ ...bundleForm, code: e.target.value.toUpperCase() })
                    }
                    placeholder="KIT-2W-GEN"
                    className="input-field font-mono uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Description</label>
                <input
                  value={bundleForm.description}
                  onChange={(e) => setBundleForm({ ...bundleForm, description: e.target.value })}
                  className="input-field"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-main">Included Parts &amp; Labour</label>
                  <button
                    type="button"
                    onClick={() =>
                      setBundleForm((prev) => ({
                        ...prev,
                        items: [
                          ...prev.items,
                          { catalog_item_id: items[0]?.id || 0, quantity: 1 },
                        ],
                      }))
                    }
                    className="text-xs font-semibold text-primary-600 hover:underline"
                  >
                    + Add Item
                  </button>
                </div>

                {bundleForm.items.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={row.catalog_item_id}
                      onChange={(e) => {
                        const next = [...bundleForm.items];
                        next[idx] = { ...next[idx], catalog_item_id: Number(e.target.value) };
                        setBundleForm({ ...bundleForm, items: next });
                      }}
                      className="input-field flex-1 text-xs"
                    >
                      {items.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.sku}) — {formatINR(i.selling_price)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      value={row.quantity}
                      onChange={(e) => {
                        const next = [...bundleForm.items];
                        next[idx] = { ...next[idx], quantity: Number(e.target.value) || 1 };
                        setBundleForm({ ...bundleForm, items: next });
                      }}
                      className="input-field w-20 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBundleForm((prev) => ({
                          ...prev,
                          items: prev.items.filter((_, i) => i !== idx),
                        }))
                      }
                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
              <button
                type="button"
                onClick={() => setBundleModalOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save Service Kit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Barcode Print Modal */}
      {barcodeModalOpen && selectedItems.length > 0 && (
        <BarcodePrintModal
          items={selectedItems}
          onClose={() => setBarcodeModalOpen(false)}
        />
      )}
    </div>
  );
};

export default Products;