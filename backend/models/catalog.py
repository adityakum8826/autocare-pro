"""ORM models: catalog_items, product_bundles, product_bundle_items."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class CatalogItem(Base):
    """Spare parts, consumables, and workshop labour/service catalog items."""

    __tablename__ = "catalog_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(250), index=True, nullable=False)
    sku: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    hsn_sac: Mapped[str] = mapped_column(String(20), index=True, default="87141090", nullable=False)
    item_type: Mapped[str] = mapped_column(String(20), default="part", nullable=False)  # part | service
    category: Mapped[str] = mapped_column(String(30), index=True, default="ENG", nullable=False)
    unit: Mapped[str] = mapped_column(String(15), default="PCS", nullable=False)  # UQC
    purchase_price: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    selling_price: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    gst_rate: Mapped[float] = mapped_column(Float, default=18.0, nullable=False)  # 0/5/12/18/28
    warranty_months: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    stock_qty: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    low_stock_threshold: Mapped[float] = mapped_column(Float, default=5.0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=False,
    )


class ProductBundle(Base):
    """Reusable periodic service kits and multi-item spare part combos."""

    __tablename__ = "product_bundles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), unique=True, index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(60), default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=False,
    )

    items: Mapped[list["ProductBundleItem"]] = relationship(
        back_populates="bundle",
        cascade="all, delete-orphan",
    )


class ProductBundleItem(Base):
    """Line item belonging to a ProductBundle (Service Kit)."""

    __tablename__ = "product_bundle_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    bundle_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("product_bundles.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    catalog_item_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("catalog_items.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    quantity: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)

    bundle: Mapped["ProductBundle"] = relationship(back_populates="items")
    catalog_item: Mapped["CatalogItem"] = relationship()