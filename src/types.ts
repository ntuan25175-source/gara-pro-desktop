export interface GarageProfile {
  name: string;
  subtitle: string;
  address: string;
  phone: string;
  hotline: string;
  email: string;
  website: string;
  taxCode: string;
  bankName: string;
  bankAccount: string;
  bankOwner: string;
  logoDataUrl: string;
  headerBannerDataUrl: string;
  qrDataUrl: string;
  defaultMarkupPercent: number;
  defaultVatRate: number;
  quoteValidityDays: number;
  defaultWarrantyNote: string;
}

export type PrintDocType =
  | 'repair_order'
  | 'quotation'
  | 'settlement'
  | 'stock_receipt'
  | 'stock_audit'
  | 'customer_debt'
  | 'supplier_debt'
  | 'technician_commission';

export interface PrintTemplateConfig {
  docType: PrintDocType;
  name: string;
  mode: 'standard' | 'custom_excel' | 'custom_html';
  title: string;
  subtitle: string;
  showLogo: boolean;
  showBanner: boolean;
  showQr: boolean;
  showTaxBreakdown: boolean;
  showOldPartsNote: boolean;
  showVehicleDetails: boolean;
  footerNote: string;
  signatures: string[];
  customHtml: string;
  excelTemplate?: any;
  excelFileBase64?: string;
  excelFileName?: string;
  excelLandscape?: boolean;
}

export interface Customer {
  id: number;
  code: string;
  name: string;
  type: 'individual' | 'company';
  phone: string;
  tax_code: string;
  address: string;
  email: string;
  opening_debt: number;
  notes: string;
  created_at: string;
  vehicle_count?: number;
  total_revenue?: number;
  current_debt?: number;
  vehicles?: Vehicle[];
}

export interface Vehicle {
  id: number;
  customer_id: number;
  customer_name?: string;
  customer_phone?: string;
  plate: string;
  brand: string;
  model: string;
  year: string;
  color: string;
  vin: string;
  engine_no: string;
  last_odo: number;
  notes: string;
  created_at: string;
  ro_count?: number;
}

export interface Technician {
  id: number;
  code: string;
  name: string;
  phone: string;
  specialty: string;
  default_commission_pct: number;
  status: string;
  notes: string;
}

export interface LaborService {
  id: number;
  code: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  vat_rate: number;
  commission_type: 'percent' | 'fixed';
  commission_value: number;
  warranty: string;
  notes: string;
}

export interface Supplier {
  id: number;
  code: string;
  name: string;
  supplier_type: 'parts' | 'outsource' | 'both';
  phone: string;
  tax_code: string;
  address: string;
  contact_person: string;
  bank_info: string;
  opening_debt: number;
  notes: string;
  created_at: string;
  current_debt?: number;
  total_purchased?: number;
}

export interface InventoryItem {
  id: number;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  location: string;
  unit: string;
  purchase_unit: string;
  conversion_rate: number;
  stock_qty: number;
  min_stock: number;
  cost_price: number;
  last_purchase_price: number;
  sell_price: number;
  vat_rate: number;
  compatible_models: string;
  notes: string;
  on_ro_qty?: number;
}

export type RepairOrderStatus =
  | 'received'
  | 'quoted'
  | 'repairing'
  | 'waiting_parts'
  | 'qc_pending'
  | 'completed'
  | 'cancelled';

export type OldPartsAction =
  | 'returned_to_customer'
  | 'kept_at_garage'
  | 'insurance_collected';

export interface RepairOrderItem {
  id?: number;
  repair_order_id?: number;
  item_type: 'part' | 'labor' | 'outsource';
  part_id?: number | null;
  part_sku?: string;
  name: string;
  unit: string;
  qty: number;
  cost_price: number;
  unit_price: number;
  discount_pct: number;
  vat_rate: number;
  line_before_tax: number;
  line_vat: number;
  line_total: number;
  technician_id?: number | null;
  technician_name?: string;
  commission_type: 'percent' | 'fixed';
  commission_value: number;
  commission_amount: number;
  outsource_supplier_id?: number | null;
  outsource_supplier_name?: string;
  outsource_paid: number;
  warranty: string;
  deducted_qty?: number;
}

export interface RepairOrder {
  id: number;
  code: string;
  customer_id: number;
  customer_name?: string;
  customer_phone?: string;
  customer_address?: string;
  customer_tax_code?: string;
  vehicle_id: number;
  plate?: string;
  brand?: string;
  model?: string;
  vin?: string;
  engine_no?: string;
  advisor_name: string;
  lead_tech_id?: number | null;
  lead_tech_name?: string;
  odo_in: number;
  fuel_level: string;
  vehicle_condition: string;
  customer_request: string;
  diagnosis: string;
  status: RepairOrderStatus;
  stock_deducted: number;
  old_parts_action: OldPartsAction;
  old_parts_note: string;
  discount_amount: number;
  subtotal_before_tax: number;
  vat_8_amount: number;
  vat_10_amount: number;
  other_vat_amount: number;
  total_amount: number;
  paid_amount: number;
  debt_amount: number;
  total_parts_cost: number;
  total_outsource_cost: number;
  total_tech_commission: number;
  gross_profit: number;
  warranty_note: string;
  received_at: string;
  promised_at: string;
  completed_at: string;
  notes: string;
  items?: RepairOrderItem[];
}

export interface StockTransactionItem {
  id?: number;
  transaction_id?: number;
  part_id?: number | null;
  part_sku: string;
  part_name: string;
  category?: string;
  base_unit?: string;
  input_unit: string;
  conversion_rate: number;
  input_qty: number;
  base_qty: number;
  unit_price: number;
  vat_rate: number;
  line_before_tax: number;
  line_vat: number;
  line_total: number;
  new_sell_price: number;
}

export interface StockTransaction {
  id: number;
  code: string;
  tx_type:
    | 'import_supplier'
    | 'import_direct_ro'
    | 'return_from_ro'
    | 'return_to_supplier'
    | 'export_retail'
    | 'export_ro'
    | 'audit_adjust';
  supplier_id?: number | null;
  supplier_name?: string;
  supplier_invoice_no: string;
  repair_order_id?: number | null;
  repair_order_code?: string;
  vehicle_plate?: string;
  tx_date: string;
  subtotal_before_tax: number;
  vat_8_amount: number;
  vat_10_amount: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  debt_amount: number;
  notes: string;
  created_at: string;
  items?: StockTransactionItem[];
}

export interface StockAuditItem {
  id?: number;
  audit_id?: number;
  part_id: number;
  part_sku: string;
  part_name: string;
  category?: string;
  location?: string;
  unit: string;
  cost_price: number;
  system_qty: number;
  on_ro_qty: number;
  actual_qty: number;
  diff_qty: number;
  diff_value: number;
  reason: string;
}

export interface StockAudit {
  id: number;
  code: string;
  audit_date: string;
  scope_category: string;
  status: 'draft' | 'balanced';
  total_diff_value: number;
  auditor_name: string;
  notes: string;
  balanced_at: string;
  items?: StockAuditItem[];
}

export interface PaymentVoucher {
  id: number;
  code: string;
  voucher_type: 'customer_receipt' | 'supplier_payment';
  customer_id?: number | null;
  customer_name?: string;
  supplier_id?: number | null;
  supplier_name?: string;
  repair_order_id?: number | null;
  stock_tx_id?: number | null;
  amount: number;
  payment_method: string;
  voucher_date: string;
  reference_no: string;
  notes: string;
  created_at: string;
}

export interface LedgerEntry {
  date: string;
  code: string;
  type_label: string;
  plate?: string;
  description: string;
  increase: number;
  decrease: number;
  balance: number;
}

export interface DebtStatement {
  entity: Customer | Supplier;
  fromDate: string;
  toDate: string;
  openingBalance: number;
  totalIncrease: number;
  totalDecrease: number;
  closingBalance: number;
  entries: LedgerEntry[];
}
