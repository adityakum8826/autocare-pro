import React, { useState } from "react";
import { Barcode, Printer, X } from "lucide-react";
import type { CatalogItem } from "../types";
import { buildCode39Bars } from "../utils/barcode";
import { formatINR } from "../utils/format";

interface BarcodePrintModalProps {
  items: CatalogItem[];
  onClose: () => void;
}

export const BarcodePrintModal: React.FC<BarcodePrintModalProps> = ({ items, onClose }) => {
  const [copiesMap, setCopiesMap] = useState<Record<number, number>>(() => {
    const initial: Record<number, number> = {};
    items.forEach((item) => {
      initial[item.id] = 1;
    });
    return initial;
  });

  const expandedLabels: CatalogItem[] = [];
  items.forEach((item) => {
    const count = Math.max(1, Math.min(copiesMap[item.id] || 1, 50));
    for (let i = 0; i < count; i += 1) {
      expandedLabels.push(item);
    }
  });

  const handlePrint = () => {
    const printWin = window.open("", "_blank", "width=900,height=700");
    if (!printWin) return;

    const stickersHtml = expandedLabels
      .map((item) => {
        const { encoded, bars, totalWidth } = buildCode39Bars(item.sku);
        const rects = bars
          .map((b) => `<rect x="${b.x}" y="0" width="${b.width}" height="42" fill="#000" />`)
          .join("");
        return `
          <div class="sticker">
            <div class="name">${item.name.replace(/</g, "&lt;")}</div>
            <svg viewBox="0 0 ${totalWidth} 42" width="100%" height="36" preserveAspectRatio="none">${rects}</svg>
            <div class="meta">
              <span>${encoded}</span>
              <strong>${formatINR(item.selling_price)}</strong>
            </div>
          </div>
        `;
      })
      .join("");

    printWin.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Code-39 Spare Part Barcode Labels</title>
          <style>
            * { box-sizing: border-box; font-family: Arial, sans-serif; }
            body { margin: 10mm; background: #fff; color: #000; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
            .sticker { border: 1px dashed #94a3b8; border-radius: 4px; padding: 6px 8px; page-break-inside: avoid; }
            .name { font-size: 10px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 4px; }
            .meta { display: flex; justify-content: space-between; font-size: 9px; margin-top: 3px; }
            @media print { body { margin: 5mm; } }
          </style>
        </head>
        <body>
          <div class="grid">${stickersHtml}</div>
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="card-panel flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Barcode className="h-5 w-5 text-primary-600" />
            <div>
              <h3 className="text-sm font-bold text-main">
                Code-39 Barcode Label Sheet ({expandedLabels.length} labels)
              </h3>
              <p className="text-xs text-muted">
                Compatible with standard USB HID keyboard-wedge barcode scanners
              </p>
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

        <div className="grid flex-1 gap-4 overflow-y-auto p-5 md:grid-cols-3">
          {/* Copies Selector */}
          <div className="space-y-2 md:col-span-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Copies per Spare Part
            </p>
            <div className="space-y-2">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-subtle px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-main">{item.name}</p>
                    <p className="font-mono text-[11px] text-muted">{item.sku}</p>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={copiesMap[item.id] ?? 1}
                    onChange={(e) =>
                      setCopiesMap((prev) => ({
                        ...prev,
                        [item.id]: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="input-field w-16 py-1 text-center text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Live Sticker Preview */}
          <div className="md:col-span-2">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
              Print Sheet Preview
            </p>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-white p-4 sm:grid-cols-3">
              {expandedLabels.slice(0, 18).map((item, idx) => {
                const { encoded, bars, totalWidth } = buildCode39Bars(item.sku);
                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className="rounded border border-dashed border-slate-300 p-2 text-slate-900"
                  >
                    <p className="truncate text-[10px] font-bold">{item.name}</p>
                    <svg
                      viewBox={`0 0 ${totalWidth} 40`}
                      className="my-1 h-8 w-full"
                      preserveAspectRatio="none"
                    >
                      {bars.map((b, bIdx) => (
                        <rect key={bIdx} x={b.x} y={0} width={b.width} height={40} fill="#000" />
                      ))}
                    </svg>
                    <div className="flex items-center justify-between text-[9px]">
                      <span className="font-mono">{encoded}</span>
                      <span className="font-bold">{formatINR(item.selling_price)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            {expandedLabels.length > 18 && (
              <p className="mt-2 text-xs text-muted">
                Showing first 18 of {expandedLabels.length} labels in preview. All labels will print.
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">
          <button type="button" onClick={onClose} className="btn-secondary">
            Close
          </button>
          <button type="button" onClick={handlePrint} className="btn-primary">
            <Printer className="h-4 w-4" />
            Print {expandedLabels.length} Barcode Labels
          </button>
        </div>
      </div>
    </div>
  );
};