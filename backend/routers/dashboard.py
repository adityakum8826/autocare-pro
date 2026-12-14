"""Endpoints: live dashboard KPIs, net profit analytics, and /reports/notifications bell."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from backend.core.database import get_db
from backend.models import (
    BackupLog,
    CatalogItem,
    Expense,
    Invoice,
    JobCard,
    Vehicle,
)
from backend.schemas.report import (
    CategoryStat,
    DashboardSummaryOut,
    NotificationItem,
    NotificationsOut,
    TrendPoint,
)
from backend.services.gst_calculator import round2

router = APIRouter(tags=["Dashboard & Alerts"])

ACTIVE_JOB_STATUSES = {
    "Checked-In",
    "Diagnosing",
    "Waiting for Parts",
    "In Repair",
    "Washing/QC",
    "Ready for Delivery",
}


def _last_n_months(n: int = 6) -> list[tuple[int, int, str]]:
    today = date.today()
    months: list[tuple[int, int, str]] = []
    year, month = today.year, today.month
    for _ in range(n):
        label = date(year, month, 1).strftime("%b %Y")
        months.append((year, month, label))
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    months.reverse()
    return months


@router.get("/dashboard/summary", response_model=DashboardSummaryOut)
def get_dashboard_summary(db: Session = Depends(get_db)) -> DashboardSummaryOut:
    """Return full Admin KPIs, net profit estimate, 6-month charts, and recent activity."""
    today = date.today()
    month_start = today.replace(day=1)

    invoices = (
        db.execute(
            select(Invoice)
            .options(selectinload(Invoice.items))
            .where(Invoice.doc_type == "tax_invoice", Invoice.status != "cancelled")
            .order_by(Invoice.issue_date.desc(), Invoice.id.desc())
        )
        .scalars()
        .all()
    )

    expenses = db.execute(select(Expense)).scalars().all()
    catalog_items = db.execute(select(CatalogItem).where(CatalogItem.is_active.is_(True))).scalars().all()
    job_cards = (
        db.execute(
            select(JobCard)
            .options(selectinload(JobCard.customer), selectinload(JobCard.vehicle))
            .order_by(JobCard.created_at.desc())
        )
        .scalars()
        .all()
    )
    vehicles = db.execute(select(Vehicle).where(Vehicle.is_active.is_(True))).scalars().all()

    total_revenue = 0.0
    month_revenue = 0.0
    pending_receivables = 0.0
    total_cogs = 0.0

    cat_map = {item.id: item.category for item in catalog_items}
    category_totals: dict[str, dict[str, float | int]] = defaultdict(lambda: {"amount": 0.0, "count": 0})

    month_buckets: dict[tuple[int, int], dict[str, float]] = defaultdict(
        lambda: {"revenue": 0.0, "cogs": 0.0, "expenses": 0.0}
    )

    for inv in invoices:
        total_revenue = round2(total_revenue + inv.grand_total)
        pending_receivables = round2(pending_receivables + inv.balance_due)
        if inv.issue_date >= month_start:
            month_revenue = round2(month_revenue + inv.grand_total)

        inv_cogs = 0.0
        for line in inv.items:
            line_cost = round2((line.purchase_price_snapshot or 0.0) * line.quantity)
            inv_cogs = round2(inv_cogs + line_cost)
            cat_code = cat_map.get(line.catalog_item_id, "SRV" if line.hsn_sac == "998729" else "OTH")
            category_totals[cat_code]["amount"] = round2(float(category_totals[cat_code]["amount"]) + line.taxable_value)
            category_totals[cat_code]["count"] = int(category_totals[cat_code]["count"]) + 1

        total_cogs = round2(total_cogs + inv_cogs)
        ym = (inv.issue_date.year, inv.issue_date.month)
        month_buckets[ym]["revenue"] = round2(month_buckets[ym]["revenue"] + inv.grand_total)
        month_buckets[ym]["cogs"] = round2(month_buckets[ym]["cogs"] + inv_cogs)

    total_expenses = 0.0
    for exp in expenses:
        total_expenses = round2(total_expenses + exp.amount)
        ym = (exp.expense_date.year, exp.expense_date.month)
        month_buckets[ym]["expenses"] = round2(month_buckets[ym]["expenses"] + exp.amount)

    estimated_net_profit = round2(total_revenue - total_cogs - total_expenses)

    parts = [i for i in catalog_items if i.item_type == "part"]
    out_of_stock_count = sum(1 for i in parts if i.stock_qty <= 0)
    low_stock_count = sum(1 for i in parts if 0 < i.stock_qty <= i.low_stock_threshold)

    active_job_cards = sum(1 for jc in job_cards if jc.status in ACTIVE_JOB_STATUSES)
    service_cutoff = today + timedelta(days=7)
    service_due_count = sum(
        1
        for v in vehicles
        if v.next_service_due_date is not None and v.next_service_due_date <= service_cutoff
    )

    revenue_trend = []
    for year, month, label in _last_n_months(6):
        bucket = month_buckets[(year, month)]
        net = round2(bucket["revenue"] - bucket["cogs"] - bucket["expenses"])
        revenue_trend.append(
            TrendPoint(
                label=label,
                revenue=bucket["revenue"],
                profit=net,
                expenses=bucket["expenses"],
            )
        )

    category_breakdown = [
        CategoryStat(
            category=code,
            amount=round2(float(vals["amount"])),
            count=int(vals["count"]),
        )
        for code, vals in sorted(category_totals.items(), key=lambda x: float(x[1]["amount"]), reverse=True)
    ]

    recent_invoices = [
        {
            "id": inv.id,
            "invoice_no": inv.invoice_no,
            "customer_name": inv.customer_name,
            "vehicle_reg_no": inv.vehicle_reg_no,
            "issue_date": inv.issue_date.isoformat(),
            "grand_total": inv.grand_total,
            "balance_due": inv.balance_due,
            "status": inv.status,
        }
        for inv in invoices[:8]
    ]

    recent_job_cards = [
        {
            "id": jc.id,
            "job_card_no": jc.job_card_no,
            "customer_name": jc.customer.name if jc.customer else "",
            "vehicle_reg_no": jc.vehicle.registration_no if jc.vehicle else "",
            "vehicle_make_model": jc.vehicle.make_model if jc.vehicle else "",
            "mechanic_assigned": jc.mechanic_assigned,
            "status": jc.status,
            "estimated_cost": jc.estimated_cost,
        }
        for jc in job_cards[:8]
    ]

    return DashboardSummaryOut(
        total_revenue=total_revenue,
        month_revenue=month_revenue,
        invoice_count=len(invoices),
        pending_receivables=pending_receivables,
        low_stock_count=low_stock_count,
        out_of_stock_count=out_of_stock_count,
        active_job_cards=active_job_cards,
        service_due_count=service_due_count,
        total_expenses=total_expenses,
        estimated_net_profit=estimated_net_profit,
        revenue_trend=revenue_trend,
        category_breakdown=category_breakdown,
        recent_invoices=recent_invoices,
        recent_job_cards=recent_job_cards,
    )


@router.get("/reports/notifications", response_model=NotificationsOut)
def get_live_notifications(db: Session = Depends(get_db)) -> NotificationsOut:
    """Auto-polled every 30s by header Notification Bell (dues, low stock, GST dates, backups, service due)."""
    today = date.today()
    items: list[NotificationItem] = []

    # 1. Overdue customer invoices
    overdue_invoices = (
        db.execute(
            select(Invoice)
            .where(
                Invoice.doc_type == "tax_invoice",
                Invoice.status.in_(["unpaid", "partial"]),
                Invoice.balance_due > 0,
                Invoice.due_date.is_not(None),
                Invoice.due_date < today,
            )
            .order_by(Invoice.due_date.asc())
            .limit(10)
        )
        .scalars()
        .all()
    )
    for inv in overdue_invoices:
        days_late = (today - inv.due_date).days if inv.due_date else 0
        items.append(
            NotificationItem(
                id=f"overdue-{inv.id}",
                category="overdue",
                severity="danger",
                title=f"Overdue Invoice: {inv.invoice_no}",
                message=f"{inv.customer_name} owes Rs. {inv.balance_due:,.2f} ({days_late}d overdue).",
                link="/invoices",
            )
        )

    # 2. Out-of-stock & low-stock spare parts
    low_parts = (
        db.execute(
            select(CatalogItem)
            .where(
                CatalogItem.is_active.is_(True),
                CatalogItem.item_type == "part",
                CatalogItem.stock_qty <= CatalogItem.low_stock_threshold,
            )
            .order_by(CatalogItem.stock_qty.asc())
            .limit(10)
        )
        .scalars()
        .all()
    )
    for part in low_parts:
        is_zero = part.stock_qty <= 0
        items.append(
            NotificationItem(
                id=f"stock-{part.id}",
                category="low_stock",
                severity="danger" if is_zero else "warning",
                title=f"{'Out of Stock' if is_zero else 'Low Stock'}: {part.name}",
                message=f"SKU {part.sku} — {part.stock_qty:g} {part.unit} left (threshold: {part.low_stock_threshold:g}).",
                link="/products",
            )
        )

    # 3. Vehicles due for periodic service within next 7 days (or overdue)
    service_cutoff = today + timedelta(days=7)
    due_vehicles = (
        db.execute(
            select(Vehicle)
            .options(selectinload(Vehicle.customer))
            .where(
                Vehicle.is_active.is_(True),
                Vehicle.next_service_due_date.is_not(None),
                Vehicle.next_service_due_date <= service_cutoff,
            )
            .order_by(Vehicle.next_service_due_date.asc())
            .limit(10)
        )
        .scalars()
        .all()
    )
    for veh in due_vehicles:
        cust_name = veh.customer.name if veh.customer else "Customer"
        due_str = veh.next_service_due_date.strftime("%d-%b-%Y") if veh.next_service_due_date else ""
        is_past = bool(veh.next_service_due_date and veh.next_service_due_date < today)
        items.append(
            NotificationItem(
                id=f"service-{veh.id}",
                category="service_due",
                severity="warning" if is_past else "info",
                title=f"Service Due: {veh.registration_no}",
                message=f"{veh.make_model or veh.vehicle_type} ({cust_name}) due on {due_str}.",
                link="/job-cards",
            )
        )

    # 4. Upcoming Indian GST filing reminders (11th = GSTR-1, 20th = GSTR-3B)
    if 1 <= today.day <= 11:
        days_left = 11 - today.day
        items.append(
            NotificationItem(
                id=f"gst-gstr1-{today.strftime('%Y%m')}",
                category="gst",
                severity="warning" if days_left <= 3 else "info",
                title="GSTR-1 Filing Reminder",
                message=f"Monthly GSTR-1 is due on the 11th ({days_left} day(s) remaining). Export CA ZIP from GST Reports.",
                link="/gst-reports",
            )
        )
    if 12 <= today.day <= 20:
        days_left = 20 - today.day
        items.append(
            NotificationItem(
                id=f"gst-gstr3b-{today.strftime('%Y%m')}",
                category="gst",
                severity="warning" if days_left <= 3 else "info",
                title="GSTR-3B Filing Reminder",
                message=f"Monthly GSTR-3B return is due on the 20th ({days_left} day(s) remaining).",
                link="/gst-reports",
            )
        )

    # 5. Backup freshness reminder (> 3 days or never backed up)
    last_backup = db.execute(
        select(BackupLog)
        .where(BackupLog.status == "success")
        .order_by(BackupLog.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()

    if not last_backup:
        items.append(
            NotificationItem(
                id="backup-never",
                category="backup",
                severity="warning",
                title="No Database Backup Found",
                message="Create a local or Google Drive snapshot to safeguard your workshop records.",
                link="/backup-sync",
            )
        )
    else:
        last_dt = last_backup.created_at
        if last_dt.tzinfo is None:
            last_dt = last_dt.replace(tzinfo=timezone.utc)
        age_days = (datetime.now(timezone.utc) - last_dt).days
        if age_days >= 3:
            items.append(
                NotificationItem(
                    id="backup-stale",
                    category="backup",
                    severity="warning",
                    title="Backup Reminder",
                    message=f"Last successful backup was {age_days} day(s) ago. Push a fresh snapshot now.",
                    link="/backup-sync",
                )
            )

    return NotificationsOut(unread_count=len(items), items=items)