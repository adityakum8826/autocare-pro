"""Endpoints: spare parts catalog, fast pricing grid, bulk ops, Excel sync, and service kits."""

from __future__ import annotations

import math
from datetime import date

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from backend.core.database import get_db
from backend.models.catalog import CatalogItem, ProductBundle, ProductBundleItem
from backend.schemas.catalog import (
    BulkCatalogActionIn,
    BundleItemOut,
    CatalogItemCreate,
    CatalogItemOut,
    CatalogItemUpdate,
    FastGridBatchUpdateIn,
    ProductBundleCreate,
    ProductBundleOut,
    ProductBundleUpdate,
    QuickRestockIn,
)
from backend.services.excel_service import (
    detect_category_and_hsn,
    export_catalog_csv,
    export_catalog_excel,
    parse_catalog_upload,
)
from backend.services.gst_calculator import round2

router = APIRouter(prefix="/catalog", tags=["Inventory & Service Kits"])

AUTO_CATEGORY_META = [
    {"code": "ENG", "label": "Engine & Transmission"},
    {"code": "OIL", "label": "Oils & Lubricants"},
    {"code": "BRK", "label": "Brakes & Clutch"},
    {"code": "TYR", "label": "Tyres & Tubes"},
    {"code": "ELC", "label": "Battery & Electrical"},
    {"code": "FLT", "label": "Filters & Cables"},
    {"code": "BDY", "label": "Body & Lights"},
    {"code": "SRV", "label": "Labour & Service"},
]

AUTO_HSN_PRESETS = [
    {"code": "87141090", "label": "Two-Wheeler Spare Parts", "gst_rate": 18.0},
    {"code": "87089900", "label": "Four-Wheeler / Auto Parts", "gst_rate": 28.0},
    {"code": "27101980", "label": "Engine Oil & Lubricants", "gst_rate": 18.0},
    {"code": "40114010", "label": "Motorcycle / Scooter Tyres", "gst_rate": 28.0},
    {"code": "85071000", "label": "Vehicle Batteries", "gst_rate": 28.0},
    {"code": "998729", "label": "Vehicle Repair & Maintenance Labour (SAC)", "gst_rate": 18.0},
]

UQC_OPTIONS = ["PCS", "NOS", "SET", "BOX", "UNT", "LTR", "KGS", "MTR", "OTH"]


def _serialize_bundle(bundle: ProductBundle) -> ProductBundleOut:
    items_out: list[BundleItemOut] = []
    subtotal = 0.0
    cost_total = 0.0
    part_capacities: list[int] = []

    for bi in bundle.items:
        cat = bi.catalog_item
        if not cat:
            continue
        subtotal = round2(subtotal + cat.selling_price * bi.quantity)
        cost_total = round2(cost_total + cat.purchase_price * bi.quantity)
        if cat.item_type == "part" and bi.quantity > 0:
            part_capacities.append(math.floor(max(cat.stock_qty, 0.0) / bi.quantity))

        items_out.append(
            BundleItemOut(
                id=bi.id,
                catalog_item_id=bi.catalog_item_id,
                quantity=bi.quantity,
                item_name=cat.name,
                sku=cat.sku,
                hsn_sac=cat.hsn_sac,
                unit=cat.unit,
                item_type=cat.item_type,
                purchase_price=cat.purchase_price,
                selling_price=cat.selling_price,
                gst_rate=cat.gst_rate,
                stock_qty=cat.stock_qty,
                warranty_months=cat.warranty_months,
            )
        )

    buildable = min(part_capacities) if part_capacities else 999
    return ProductBundleOut(
        id=bundle.id,
        name=bundle.name,
        code=bundle.code,
        description=bundle.description,
        is_active=bundle.is_active,
        items=items_out,
        buildable_qty=max(buildable, 0),
        subtotal=subtotal,
        cost_total=cost_total,
        estimated_profit=round2(subtotal - cost_total),
        created_at=bundle.created_at,
        updated_at=bundle.updated_at,
    )


@router.get("/presets")
def get_catalog_presets() -> dict:
    """Return automobile/bike spare part categories, HSN/SAC presets, and UQC units."""
    return {
        "categories": AUTO_CATEGORY_META,
        "hsn_presets": AUTO_HSN_PRESETS,
        "uqc_options": UQC_OPTIONS,
        "gst_rates": [0, 5, 12, 18, 28],
    }


@router.get("/items", response_model=list[CatalogItemOut])
def list_catalog_items(
    include_inactive: bool = False,
    category: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[CatalogItemOut]:
    stmt = select(CatalogItem).order_by(CatalogItem.name.asc())
    if not include_inactive:
        stmt = stmt.where(CatalogItem.is_active.is_(True))
    if category:
        stmt = stmt.where(CatalogItem.category == category.strip().upper())
    items = db.execute(stmt).scalars().all()
    return [CatalogItemOut.model_validate(item) for item in items]


@router.post("/items", response_model=CatalogItemOut, status_code=status.HTTP_201_CREATED)
def create_catalog_item(payload: CatalogItemCreate, db: Session = Depends(get_db)) -> CatalogItemOut:
    existing = db.execute(select(CatalogItem).where(CatalogItem.sku == payload.sku)).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"SKU '{payload.sku}' already exists.",
        )
    data = payload.model_dump()
    if not data.get("category") or not data.get("hsn_sac"):
        auto_cat, auto_hsn = detect_category_and_hsn(data["name"], data["item_type"])
        data["category"] = data.get("category") or auto_cat
        data["hsn_sac"] = data.get("hsn_sac") or auto_hsn

    item = CatalogItem(**data)
    db.add(item)
    db.commit()
    db.refresh(item)
    return CatalogItemOut.model_validate(item)


@router.put("/items/{item_id}", response_model=CatalogItemOut)
def update_catalog_item(
    item_id: int,
    payload: CatalogItemUpdate,
    db: Session = Depends(get_db),
) -> CatalogItemOut:
    item = db.get(CatalogItem, item_id)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Catalog item not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "sku" in updates and updates["sku"]:
        dup = db.execute(
            select(CatalogItem).where(CatalogItem.sku == updates["sku"], CatalogItem.id != item_id)
        ).scalar_one_or_none()
        if dup:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"SKU '{updates['sku']}' already exists.")

    for field, value in updates.items():
        if value is not None:
            setattr(item, field, value)

    db.commit()
    db.refresh(item)
    return CatalogItemOut.model_validate(item)


@router.delete("/items/{item_id}")
def soft_delete_catalog_item(item_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    item = db.get(CatalogItem, item_id)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Catalog item not found.")
    item.is_active = False
    db.commit()
    return {"status": "deleted"}


@router.post("/items/{item_id}/restock", response_model=CatalogItemOut)
def quick_restock_item(
    item_id: int,
    payload: QuickRestockIn,
    db: Session = Depends(get_db),
) -> CatalogItemOut:
    """1-click +Stock modal update with optional refreshed purchase/selling price."""
    item = db.get(CatalogItem, item_id)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Catalog item not found.")

    item.stock_qty = round2(item.stock_qty + payload.add_qty)
    if payload.new_purchase_price is not None:
        item.purchase_price = payload.new_purchase_price
    if payload.new_selling_price is not None:
        item.selling_price = payload.new_selling_price

    db.commit()
    db.refresh(item)
    return CatalogItemOut.model_validate(item)


@router.post("/fast-grid")
def batch_save_fast_grid(payload: FastGridBatchUpdateIn, db: Session = Depends(get_db)) -> dict[str, int]:
    """Single batch save for inline spreadsheet-style price, stock, and warranty editing."""
    ids = [r.id for r in payload.rows]
    items = db.execute(select(CatalogItem).where(CatalogItem.id.in_(ids))).scalars().all()
    item_map = {item.id: item for item in items}

    updated = 0
    for row in payload.rows:
        item = item_map.get(row.id)
        if not item:
            continue
        item.purchase_price = row.purchase_price
        item.selling_price = row.selling_price
        item.stock_qty = row.stock_qty
        item.warranty_months = row.warranty_months
        updated += 1

    db.commit()
    return {"updated_count": updated}


@router.post("/bulk-action")
def bulk_catalog_action(payload: BulkCatalogActionIn, db: Session = Depends(get_db)) -> dict[str, int]:
    """Multi-select bulk Markup % over Cost, GST rate, Warranty, HSN update, or soft delete."""
    items = db.execute(select(CatalogItem).where(CatalogItem.id.in_(payload.ids))).scalars().all()
    affected = 0

    for item in items:
        if payload.soft_delete:
            item.is_active = False
        else:
            if payload.markup_percent is not None and item.purchase_price > 0:
                item.selling_price = round2(item.purchase_price * (1.0 + payload.markup_percent / 100.0))
            if payload.gst_rate is not None:
                item.gst_rate = payload.gst_rate
            if payload.warranty_months is not None:
                item.warranty_months = payload.warranty_months
            if payload.hsn_sac is not None and payload.hsn_sac.strip():
                item.hsn_sac = payload.hsn_sac.strip()
        affected += 1

    db.commit()
    return {"affected_count": affected}


@router.get("/export/excel")
def download_catalog_excel(db: Session = Depends(get_db)) -> Response:
    items = db.execute(
        select(CatalogItem).where(CatalogItem.is_active.is_(True)).order_by(CatalogItem.name.asc())
    ).scalars().all()
    data = export_catalog_excel(items)
    filename = f"SpareParts_Catalog_{date.today().isoformat()}.xlsx"
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/export/csv")
def download_catalog_csv(db: Session = Depends(get_db)) -> Response:
    items = db.execute(
        select(CatalogItem).where(CatalogItem.is_active.is_(True)).order_by(CatalogItem.name.asc())
    ).scalars().all()
    data = export_catalog_csv(items)
    filename = f"SpareParts_Catalog_{date.today().isoformat()}.csv"
    return Response(
        content=data,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/import")
async def import_catalog_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    """Bulk import/upsert spare parts & services from .xlsx or .csv."""
    content = await file.read()
    try:
        rows = parse_catalog_upload(file.filename or "catalog.xlsx", content)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    existing_items = db.execute(select(CatalogItem)).scalars().all()
    by_sku = {item.sku: item for item in existing_items}

    created = 0
    updated = 0
    for row in rows:
        existing = by_sku.get(row["sku"])
        if existing:
            for field, val in row.items():
                setattr(existing, field, val)
            existing.is_active = True
            updated += 1
        else:
            new_item = CatalogItem(**row)
            db.add(new_item)
            by_sku[row["sku"]] = new_item
            created += 1

    db.commit()
    return {"created": created, "updated": updated, "total_processed": created + updated}


# --- Service Kits / Product Bundles ---


@router.get("/bundles", response_model=list[ProductBundleOut])
def list_bundles(db: Session = Depends(get_db)) -> list[ProductBundleOut]:
    stmt = (
        select(ProductBundle)
        .options(selectinload(ProductBundle.items).selectinload(ProductBundleItem.catalog_item))
        .where(ProductBundle.is_active.is_(True))
        .order_by(ProductBundle.name.asc())
    )
    bundles = db.execute(stmt).scalars().all()
    return [_serialize_bundle(b) for b in bundles]


@router.post("/bundles", response_model=ProductBundleOut, status_code=status.HTTP_201_CREATED)
def create_bundle(payload: ProductBundleCreate, db: Session = Depends(get_db)) -> ProductBundleOut:
    dup = db.execute(select(ProductBundle).where(ProductBundle.name == payload.name)).scalar_one_or_none()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Service Kit '{payload.name}' already exists.",
        )

    bundle = ProductBundle(
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        description=payload.description.strip(),
    )
    for item_in in payload.items:
        if not db.get(CatalogItem, item_in.catalog_item_id):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Catalog item ID {item_in.catalog_item_id} not found.",
            )
        bundle.items.append(
            ProductBundleItem(
                catalog_item_id=item_in.catalog_item_id,
                quantity=item_in.quantity,
            )
        )

    db.add(bundle)
    db.commit()
    loaded = db.execute(
        select(ProductBundle)
        .options(selectinload(ProductBundle.items).selectinload(ProductBundleItem.catalog_item))
        .where(ProductBundle.id == bundle.id)
    ).scalar_one()
    return _serialize_bundle(loaded)


@router.put("/bundles/{bundle_id}", response_model=ProductBundleOut)
def update_bundle(
    bundle_id: int,
    payload: ProductBundleUpdate,
    db: Session = Depends(get_db),
) -> ProductBundleOut:
    bundle = db.execute(
        select(ProductBundle)
        .options(selectinload(ProductBundle.items))
        .where(ProductBundle.id == bundle_id)
    ).scalar_one_or_none()
    if not bundle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service Kit not found.")

    if payload.name is not None:
        bundle.name = payload.name.strip()
    if payload.code is not None:
        bundle.code = payload.code.strip().upper()
    if payload.description is not None:
        bundle.description = payload.description.strip()
    if payload.is_active is not None:
        bundle.is_active = payload.is_active

    if payload.items is not None:
        bundle.items.clear()
        for item_in in payload.items:
            if not db.get(CatalogItem, item_in.catalog_item_id):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Catalog item ID {item_in.catalog_item_id} not found.",
                )
            bundle.items.append(
                ProductBundleItem(
                    catalog_item_id=item_in.catalog_item_id,
                    quantity=item_in.quantity,
                )
            )

    db.commit()
    loaded = db.execute(
        select(ProductBundle)
        .options(selectinload(ProductBundle.items).selectinload(ProductBundleItem.catalog_item))
        .where(ProductBundle.id == bundle_id)
    ).scalar_one()
    return _serialize_bundle(loaded)


@router.delete("/bundles/{bundle_id}")
def delete_bundle(bundle_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    bundle = db.get(ProductBundle, bundle_id)
    if not bundle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service Kit not found.")
    bundle.is_active = False
    db.commit()
    return {"status": "deleted"}