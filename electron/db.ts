import fs from 'fs';
import path from 'path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const initSqlJs = require('sql.js');

let SQL: any = null;
let db: any = null;
let dbFilePath = '';
let inTransaction = false;
let dirty = false;
let flushTimer: NodeJS.Timeout | null = null;
let flushing = false;

export function getDbPath() {
  return dbFilePath;
}

export async function openDatabase(filePath: string) {
  dbFilePath = filePath;
  if (!SQL) {
    let wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
    const unpackedWasm = wasmPath.replace('app.asar', 'app.asar.unpacked');
    if (unpackedWasm !== wasmPath && fs.existsSync(unpackedWasm)) wasmPath = unpackedWasm;
    const wasmBinary = fs.readFileSync(wasmPath);
    SQL = await initSqlJs({ wasmBinary });
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (fs.existsSync(filePath)) {
    const buf = fs.readFileSync(filePath);
    db = new SQL.Database(new Uint8Array(buf));
  } else {
    db = new SQL.Database();
  }
  db.exec('PRAGMA foreign_keys = ON; PRAGMA cache_size = -16000; PRAGMA temp_store = MEMORY;');
  createSchema();
}

export function reloadFromFile(filePath: string) {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const buf = fs.readFileSync(filePath);
  const test = new SQL.Database(new Uint8Array(buf));
  test.exec('SELECT count(*) FROM sqlite_master');
  db.close();
  db = test;
  db.exec('PRAGMA foreign_keys = ON; PRAGMA cache_size = -16000; PRAGMA temp_store = MEMORY;');
  createSchema();
  persistSync();
}

/** Synchronous flush used on app exit / backup / restore */
export function persistSync() {
  if (!db || !dbFilePath) return;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!dirty && fs.existsSync(dbFilePath)) return;
  const data: Uint8Array = db.export();
  const tmp = dbFilePath + '.tmp';
  fs.writeFileSync(tmp, Buffer.from(data));
  fs.renameSync(tmp, dbFilePath);
  dirty = false;
}

/** Non-blocking debounced async disk flush so IPC returns in <1ms without waiting for Windows Defender file scan */
export function persist() {
  dirty = true;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    if (!db || !dirty || flushing || inTransaction) return;
    flushing = true;
    try {
      const data: Uint8Array = db.export();
      dirty = false;
      const tmp = dbFilePath + '.tmp';
      await fs.promises.writeFile(tmp, Buffer.from(data));
      await fs.promises.rename(tmp, dbFilePath);
    } catch (e) {
      dirty = true;
      console.error('Async DB flush error:', e);
    } finally {
      flushing = false;
    }
  }, 120);
}

export function all<T = any>(sql: string, params: any[] = []): T[] {
  const stmt = db.prepare(sql);
  try {
    if (params.length) stmt.bind(params.map(normalizeParam));
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    return rows;
  } finally {
    stmt.free();
  }
}

export function get<T = any>(sql: string, params: any[] = []): T | undefined {
  return all<T>(sql, params)[0];
}

export function run(sql: string, params: any[] = []): { lastId: number; changes: number } {
  const stmt = db.prepare(sql);
  try {
    if (params.length) stmt.bind(params.map(normalizeParam));
    stmt.step();
  } finally {
    stmt.free();
  }
  dirty = true;
  const lastId = Number(db.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] || 0);
  const changes = Number(db.getRowsModified());
  if (!inTransaction) persist();
  return { lastId, changes };
}

export function scalar(sql: string, params: any[] = []): number {
  const row = all(sql, params)[0] as any;
  if (!row) return 0;
  const v = row[Object.keys(row)[0]];
  return Number(v || 0);
}

export function transaction<T>(fn: () => T): T {
  if (inTransaction) return fn();
  db.exec('BEGIN');
  inTransaction = true;
  try {
    const result = fn();
    db.exec('COMMIT');
    inTransaction = false;
    persist();
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    inTransaction = false;
    throw err;
  }
}

function normalizeParam(p: any) {
  if (p === undefined) return null;
  if (typeof p === 'boolean') return p ? 1 : 0;
  return p;
}

function columnExists(table: string, column: string) {
  const cols = all<any>(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
}

function createSchema() {
  db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS item_vat_memory (
    name_key TEXT PRIMARY KEY,
    display_name TEXT,
    item_type TEXT,
    vat_rate REAL NOT NULL DEFAULT 8,
    last_price REAL DEFAULT 0,
    updated_at TEXT
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT,
    name TEXT NOT NULL,
    type TEXT DEFAULT 'individual',
    phone TEXT DEFAULT '',
    tax_code TEXT DEFAULT '',
    address TEXT DEFAULT '',
    email TEXT DEFAULT '',
    opening_debt REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    plate TEXT NOT NULL,
    brand TEXT DEFAULT '',
    model TEXT DEFAULT '',
    year TEXT DEFAULT '',
    color TEXT DEFAULT '',
    vin TEXT DEFAULT '',
    engine_no TEXT DEFAULT '',
    last_odo REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS technicians (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    specialty TEXT DEFAULT '',
    default_commission_pct REAL DEFAULT 0,
    status TEXT DEFAULT 'active',
    notes TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS labor_services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'Nhân công chung',
    unit TEXT DEFAULT 'Lần',
    price REAL DEFAULT 0,
    vat_rate REAL DEFAULT 8,
    commission_type TEXT DEFAULT 'percent',
    commission_value REAL DEFAULT 0,
    warranty TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_labor_services_cat ON labor_services(category);

  CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT,
    name TEXT NOT NULL,
    supplier_type TEXT DEFAULT 'parts',
    phone TEXT DEFAULT '',
    tax_code TEXT DEFAULT '',
    address TEXT DEFAULT '',
    contact_person TEXT DEFAULT '',
    bank_info TEXT DEFAULT '',
    opening_debt REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS inventory_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sku TEXT NOT NULL,
    barcode TEXT DEFAULT '',
    name TEXT NOT NULL,
    category TEXT DEFAULT 'Phụ tùng chung',
    location TEXT DEFAULT '',
    unit TEXT DEFAULT 'Cái',
    purchase_unit TEXT DEFAULT '',
    conversion_rate REAL DEFAULT 1,
    stock_qty REAL DEFAULT 0,
    min_stock REAL DEFAULT 0,
    cost_price REAL DEFAULT 0,
    last_purchase_price REAL DEFAULT 0,
    sell_price REAL DEFAULT 0,
    vat_rate REAL DEFAULT 8,
    compatible_models TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS stock_moves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    part_id INTEGER NOT NULL,
    move_date TEXT NOT NULL,
    ref_type TEXT NOT NULL,
    ref_id INTEGER,
    ref_code TEXT,
    qty_change REAL NOT NULL,
    unit_cost REAL DEFAULT 0,
    balance_after REAL DEFAULT 0,
    note TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS repair_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    customer_id INTEGER NOT NULL,
    vehicle_id INTEGER NOT NULL,
    advisor_name TEXT DEFAULT '',
    lead_tech_id INTEGER,
    odo_in REAL DEFAULT 0,
    fuel_level TEXT DEFAULT '',
    vehicle_condition TEXT DEFAULT '',
    customer_request TEXT DEFAULT '',
    diagnosis TEXT DEFAULT '',
    status TEXT DEFAULT 'received',
    stock_deducted INTEGER DEFAULT 0,
    old_parts_action TEXT DEFAULT 'returned_to_customer',
    old_parts_note TEXT DEFAULT '',
    discount_amount REAL DEFAULT 0,
    subtotal_before_tax REAL DEFAULT 0,
    vat_8_amount REAL DEFAULT 0,
    vat_10_amount REAL DEFAULT 0,
    other_vat_amount REAL DEFAULT 0,
    total_amount REAL DEFAULT 0,
    paid_amount REAL DEFAULT 0,
    debt_amount REAL DEFAULT 0,
    total_parts_cost REAL DEFAULT 0,
    total_outsource_cost REAL DEFAULT 0,
    total_tech_commission REAL DEFAULT 0,
    gross_profit REAL DEFAULT 0,
    warranty_note TEXT DEFAULT '',
    received_at TEXT,
    promised_at TEXT,
    completed_at TEXT,
    notes TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS repair_order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    repair_order_id INTEGER NOT NULL REFERENCES repair_orders(id) ON DELETE CASCADE,
    sort_order INTEGER DEFAULT 0,
    item_type TEXT NOT NULL,
    part_id INTEGER,
    part_sku TEXT DEFAULT '',
    name TEXT NOT NULL,
    unit TEXT DEFAULT '',
    qty REAL DEFAULT 1,
    cost_price REAL DEFAULT 0,
    unit_price REAL DEFAULT 0,
    discount_pct REAL DEFAULT 0,
    vat_rate REAL DEFAULT 8,
    line_before_tax REAL DEFAULT 0,
    line_vat REAL DEFAULT 0,
    line_total REAL DEFAULT 0,
    technician_id INTEGER,
    commission_type TEXT DEFAULT 'percent',
    commission_value REAL DEFAULT 0,
    commission_amount REAL DEFAULT 0,
    outsource_supplier_id INTEGER,
    outsource_paid REAL DEFAULT 0,
    warranty TEXT DEFAULT '',
    deducted_qty REAL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS stock_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    tx_type TEXT NOT NULL,
    supplier_id INTEGER,
    supplier_invoice_no TEXT DEFAULT '',
    repair_order_id INTEGER,
    tx_date TEXT NOT NULL,
    subtotal_before_tax REAL DEFAULT 0,
    vat_8_amount REAL DEFAULT 0,
    vat_10_amount REAL DEFAULT 0,
    discount_amount REAL DEFAULT 0,
    total_amount REAL DEFAULT 0,
    paid_amount REAL DEFAULT 0,
    debt_amount REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS stock_transaction_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_id INTEGER NOT NULL REFERENCES stock_transactions(id) ON DELETE CASCADE,
    part_id INTEGER,
    part_sku TEXT DEFAULT '',
    part_name TEXT DEFAULT '',
    input_unit TEXT DEFAULT '',
    conversion_rate REAL DEFAULT 1,
    input_qty REAL DEFAULT 0,
    base_qty REAL DEFAULT 0,
    unit_price REAL DEFAULT 0,
    vat_rate REAL DEFAULT 8,
    line_before_tax REAL DEFAULT 0,
    line_vat REAL DEFAULT 0,
    line_total REAL DEFAULT 0,
    new_sell_price REAL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS stock_audits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    audit_date TEXT NOT NULL,
    scope_category TEXT DEFAULT '',
    status TEXT DEFAULT 'draft',
    total_diff_value REAL DEFAULT 0,
    auditor_name TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    balanced_at TEXT
  );

  CREATE TABLE IF NOT EXISTS stock_audit_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    audit_id INTEGER NOT NULL REFERENCES stock_audits(id) ON DELETE CASCADE,
    part_id INTEGER NOT NULL,
    system_qty REAL DEFAULT 0,
    on_ro_qty REAL DEFAULT 0,
    actual_qty REAL,
    diff_qty REAL DEFAULT 0,
    diff_value REAL DEFAULT 0,
    cost_price REAL DEFAULT 0,
    reason TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS payment_vouchers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    voucher_type TEXT NOT NULL,
    customer_id INTEGER,
    supplier_id INTEGER,
    repair_order_id INTEGER,
    stock_tx_id INTEGER,
    amount REAL NOT NULL DEFAULT 0,
    payment_method TEXT DEFAULT 'Tiền mặt',
    voucher_date TEXT NOT NULL,
    reference_no TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_vehicles_plate ON vehicles(plate);
  CREATE INDEX IF NOT EXISTS idx_vehicles_customer ON vehicles(customer_id);
  CREATE INDEX IF NOT EXISTS idx_ro_status ON repair_orders(status);
  CREATE INDEX IF NOT EXISTS idx_ro_completed ON repair_orders(status, completed_at);
  CREATE INDEX IF NOT EXISTS idx_ro_vehicle ON repair_orders(vehicle_id);
  CREATE INDEX IF NOT EXISTS idx_ro_customer ON repair_orders(customer_id);
  CREATE INDEX IF NOT EXISTS idx_roi_ro ON repair_order_items(repair_order_id);
  CREATE INDEX IF NOT EXISTS idx_roi_part ON repair_order_items(part_id);
  CREATE INDEX IF NOT EXISTS idx_roi_tech ON repair_order_items(technician_id);
  CREATE INDEX IF NOT EXISTS idx_roi_outsource ON repair_order_items(outsource_supplier_id);
  CREATE INDEX IF NOT EXISTS idx_moves_part ON stock_moves(part_id, move_date);
  CREATE INDEX IF NOT EXISTS idx_tx_supplier ON stock_transactions(supplier_id, tx_type);
  CREATE INDEX IF NOT EXISTS idx_txi_tx ON stock_transaction_items(transaction_id);
  CREATE INDEX IF NOT EXISTS idx_vouchers_customer ON payment_vouchers(customer_id, voucher_type);
  CREATE INDEX IF NOT EXISTS idx_vouchers_supplier ON payment_vouchers(supplier_id, voucher_type);
  CREATE INDEX IF NOT EXISTS idx_vouchers_ro ON payment_vouchers(repair_order_id);
  CREATE INDEX IF NOT EXISTS idx_inv_sku ON inventory_items(sku);
  `);

  if (!columnExists('inventory_items', 'barcode')) {
    db.exec(`ALTER TABLE inventory_items ADD COLUMN barcode TEXT DEFAULT ''`);
  }
}
