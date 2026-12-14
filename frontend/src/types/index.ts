export interface SecurityStatus {
  role: "admin";
  lock_enabled: boolean;
  password_configured: boolean;
  inactivity_timeout_minutes: number;
  has_security_question: boolean;
  security_question: string | null;
  updated_at: string | null;
}

export interface BusinessSettings {
  id: number;
  shop_name: string;
  tagline: string;
  gstin: string;
  state_name: string;
  state_code: string;
  address: string;
  phone: string;
  email: string;
  logo_path: string;
  bank_name: string;
  account_holder_name: string;
  account_number: string;
  ifsc_code: string;
  branch_name: string;
  upi_id: string;
  razorpay_key_id: string;
  gmail_address: string;
  invoice_prefix: string;
  invoice_next_number: number;
  quotation_prefix: string;
  quotation_next_number: number;
  credit_note_prefix: string;
  credit_note_next_number: number;
  debit_note_prefix: string;
  debit_note_next_number: number;
  job_card_prefix: string;
  job_card_next_number: number;
  default_gst_rate: number;
  pdf_accent_color: string;
  invoice_terms: string;
  auto_backup_enabled: boolean;
  auto_backup_interval_days: number;
  has_razorpay_secret: boolean;
  razorpay_key_secret_masked: string;
  has_gmail_app_password: boolean;
  gmail_app_password_masked: string;
  updated_at: string | null;
}

export interface CloudUpdateConfig {
  github_repo: string;
  last_update_check: string | null;
  google_drive_enabled: boolean;
  google_drive_folder: string;
  auto_mirror_backups: boolean;
  max_cloud_snapshots: number;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  email: string;
  gstin: string;
  billing_address: string;
  shipping_address: string;
  state_name: string;
  state_code: string;
  opening_balance: number;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  vehicle_count: number;
  total_billed: number;
  total_paid: number;
  pending_balance: number;
}

export interface CustomerLedgerEntry {
  entry_date: string;
  doc_type: string;
  reference_no: string;
  description: string;
  debit: number;
  credit: number;
  running_balance: number;
}

export interface CustomerLedger {
  customer: Customer;
  total_billed: number;
  total_paid: number;
  pending_balance: number;
  entries: CustomerLedgerEntry[];
}

export interface Vehicle {
  id: number;
  customer_id: number;
  registration_no: string;
  vehicle_type: string;
  make_model: string;
  fuel_type: string;
  color: string;
  chassis_no: string;
  engine_no: string;
  last_odometer_km: number;
  next_service_due_date: string | null;
  next_service_due_km: number | null;
  notes: string;
  is_active: boolean;
  customer_name: string;
  customer_phone: string;
  created_at: string;
  updated_at: string;
}

export interface CatalogItem {
  id: number;
  name: string;
  sku: string;
  hsn_sac: string;
  item_type: "part" | "service";
  category: string;
  unit: string;
  purchase_price: number;
  selling_price: number;
  gst_rate: number;
  warranty_months: number;
  stock_qty: number;
  low_stock_threshold: number;
  is_active: boolean;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface BundleItem {
  id: number;
  catalog_item_id: number;
  quantity: number;
  item_name: string;
  sku: string;
  hsn_sac: string;
  unit: string;
  item_type: "part" | "service";
  purchase_price: number;
  selling_price: number;
  gst_rate: number;
  stock_qty: number;
  warranty_months: number;
}

export interface ProductBundle {
  id: number;
  name: string;
  code: string;
  description: string;
  is_active: boolean;
  items: BundleItem[];
  buildable_qty: number;
  subtotal: number;
  cost_total: number;
  estimated_profit: number;
  created_at: string;
  updated_at: string;
}

export interface CatalogPresets {
  categories: { code: string; label: string }[];
  hsn_presets: { code: string; label: string; gst_rate: number }[];
  uqc_options: string[];
  gst_rates: number[];
}

export interface JobCardItem {
  id?: number;
  catalog_item_id: number | null;
  item_name: string;
  sku: string;
  hsn_sac: string;
  unit: string;
  quantity: number;
  unit_price: number;
  gst_rate: number;
  serial_no: string;
  warranty_months: number;
}

export interface JobCard {
  id: number;
  job_card_no: string;
  customer_id: number;
  vehicle_id: number;
  customer_name: string;
  customer_phone: string;
  vehicle_reg_no: string;
  vehicle_type: string;
  vehicle_make_model: string;
  odometer_in: number;
  fuel_level: string;
  reported_complaints: string;
  mechanic_assigned: string;
  accessories_received: string;
  estimated_cost: number;
  advance_paid: number;
  status: string;
  next_service_due_date: string | null;
  next_service_due_km: number | null;
  notes: string;
  linked_invoice_id: number | null;
  linked_invoice_no: string;
  items: JobCardItem[];
  items_estimated_total: number;
  created_at: string;
  updated_at: string;
}

export interface InvoiceItem {
  id?: number;
  catalog_item_id: number | null;
  item_name: string;
  sku: string;
  hsn_sac: string;
  unit: string;
  quantity: number;
  purchase_price_snapshot?: number;
  unit_price: number;
  discount_percent: number;
  taxable_value?: number;
  gst_rate: number;
  cgst_amount?: number;
  sgst_amount?: number;
  igst_amount?: number;
  line_total?: number;
  serial_no: string;
  warranty_months: number;
}

export interface InvoicePayment {
  id: number;
  invoice_id: number;
  amount: number;
  payment_method: string;
  reference_no: string;
  razorpay_qr_id: string;
  notes: string;
  paid_at: string;
}

export interface CreditDebitNote {
  id: number;
  note_no: string;
  note_type: "credit_note" | "debit_note";
  original_invoice_id: number;
  original_invoice_no: string;
  customer_name: string;
  issue_date: string;
  reason: string;
  taxable_amount: number;
  gst_rate: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  grand_total: number;
  created_at: string;
}

export interface Invoice {
  id: number;
  invoice_no: string;
  doc_type: "tax_invoice" | "quotation";
  status: string;
  issue_date: string;
  due_date: string | null;
  customer_id: number | null;
  vehicle_id: number | null;
  source_job_card_no: string;
  converted_to_invoice_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  customer_gstin: string;
  customer_address: string;
  customer_state_code: string;
  vehicle_reg_no: string;
  vehicle_make_model: string;
  odometer_km: number | null;
  place_of_supply_code: string;
  is_inter_state: boolean;
  tax_inclusive: boolean;
  color_mode: "color" | "bw";
  subtotal: number;
  discount_amount: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  round_off: number;
  grand_total: number;
  amount_paid: number;
  balance_due: number;
  notes: string;
  terms: string;
  created_at: string;
  updated_at: string;
  items: InvoiceItem[];
  payments: InvoicePayment[];
  notes_linked: CreditDebitNote[];
}

export interface PaymentQRResponse {
  provider: "upi" | "razorpay";
  invoice_id: number;
  invoice_no: string;
  amount: number;
  upi_uri: string;
  qr_image_base64: string;
  razorpay_qr_id: string;
  status: string;
  message: string;
}

export interface Purchase {
  id: number;
  supplier_name: string;
  supplier_gstin: string;
  supplier_phone: string;
  supplier_state_code: string;
  bill_no: string;
  bill_date: string;
  is_inter_state: boolean;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  itc_eligible: boolean;
  reconciled_gstr2b: boolean;
  payment_status: "paid" | "unpaid" | "partial";
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Expense {
  id: number;
  title: string;
  category: string;
  amount: number;
  payment_method: string;
  expense_date: string;
  reference_no: string;
  notes: string;
  created_at: string;
}

export interface DashboardSummary {
  total_revenue: number;
  month_revenue: number;
  invoice_count: number;
  pending_receivables: number;
  low_stock_count: number;
  out_of_stock_count: number;
  active_job_cards: number;
  service_due_count: number;
  total_expenses: number;
  estimated_net_profit: number;
  revenue_trend: { label: string; revenue: number; profit: number; expenses: number }[];
  category_breakdown: { category: string; amount: number; count: number }[];
  recent_invoices: {
    id: number;
    invoice_no: string;
    customer_name: string;
    vehicle_reg_no: string;
    issue_date: string;
    grand_total: number;
    balance_due: number;
    status: string;
  }[];
  recent_job_cards: {
    id: number;
    job_card_no: string;
    customer_name: string;
    vehicle_reg_no: string;
    vehicle_make_model: string;
    mechanic_assigned: string;
    status: string;
    estimated_cost: number;
  }[];
}

export interface NotificationItem {
  id: string;
  category: "overdue" | "low_stock" | "gst" | "backup" | "service_due";
  severity: "info" | "warning" | "danger";
  title: string;
  message: string;
  link: string;
}

export interface Gstr3bSummary {
  period: string;
  taxable_outward_supplies: number;
  output_igst: number;
  output_cgst: number;
  output_sgst: number;
  itc_igst: number;
  itc_cgst: number;
  itc_sgst: number;
  setoff_breakdown: Record<string, number>;
  net_cash_igst: number;
  net_cash_cgst: number;
  net_cash_sgst: number;
  total_net_cash_payable: number;
  closing_itc_igst: number;
  closing_itc_cgst: number;
  closing_itc_sgst: number;
}

export interface Gstr2bReport {
  period: string;
  total_bills: number;
  reconciled_count: number;
  unreconciled_count: number;
  eligible_itc_total: number;
  reconciled_itc_total: number;
  pending_itc_total: number;
  items: {
    purchase_id: number;
    supplier_name: string;
    supplier_gstin: string;
    bill_no: string;
    bill_date: string;
    taxable_amount: number;
    total_tax: number;
    itc_eligible: boolean;
    reconciled_gstr2b: boolean;
  }[];
}

export interface DatabaseStatus {
  db_path: string;
  size_bytes: number;
  table_counts: Record<string, number>;
  last_backup_at: string | null;
  google_drive_detected_path: string;
  google_drive_configured_path: string;
  google_drive_enabled: boolean;
  auto_mirror_backups: boolean;
}

export interface BackupLog {
  id: number;
  filename: string;
  path: string;
  size_bytes: number;
  backup_type: string;
  status: string;
  notes: string;
  created_at: string;
}

export interface CloudSnapshot {
  filename: string;
  path: string;
  size_bytes: number;
  modified_at: string;
}

export interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  notes: string[];
}

export interface UpdateInfo {
  app_name: string;
  display_name: string;
  version: string;
  github_repo: string;
  last_update_check: string | null;
  releases: ReleaseEntry[];
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  update_available: boolean;
  github_repo: string;
  release_name: string;
  published_at: string;
  release_notes: string;
  download_url: string;
  asset_name: string;
  checked_at: string;
  error: string | null;
}