import fs from 'fs';
import path from 'path';
import { all, get, getDbPath, persistSync, run, scalar, transaction } from './db';

// ============================================================
// Helpers
// ============================================================

const round = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const roundMoney = (n: number) => Math.round(Number(n) || 0);

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nowStamp() {
  const d = new Date();
  return `${today()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds()
  ).padStart(2, '0')}`;
}

function normKey(name: string) {
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function nextCode(table: string, prefix: string, dateBased = true): string {
  const stamp = dateBased ? today().slice(2, 7).replace('-', '') : '';
  const base = `${prefix}${stamp}`;
  const rows = all<any>(`SELECT code FROM ${table} WHERE code LIKE ?`, [`${base}-%`]);
  let max = 0;
  for (const r of rows) {
    const n = parseInt(String(r.code).split('-').pop() || '0', 10);
    if (n > max) max = n;
  }
  return `${base}-${String(max + 1).padStart(dateBased ? 3 : 4, '0')}`;
}

function nextSimpleCode(table: string, prefix: string): string {
  const rows = all<any>(`SELECT code FROM ${table} WHERE code LIKE ?`, [`${prefix}%`]);
  let max = 0;
  for (const r of rows) {
    const n = parseInt(String(r.code).replace(prefix, ''), 10);
    if (!isNaN(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

// ============================================================
// Settings & VAT memory
// ============================================================

export function getSetting(key: string, fallback: any = null) {
  const row = get<any>('SELECT value FROM settings WHERE key = ?', [key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

export function setSetting(key: string, value: any) {
  run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
    key,
    JSON.stringify(value)
  ]);
  return true;
}

export function getVatMemory() {
  const rows = all<any>('SELECT name_key, vat_rate, last_price, item_type FROM item_vat_memory');
  const map: Record<string, { vat_rate: number; last_price: number; item_type: string }> = {};
  for (const r of rows) map[r.name_key] = { vat_rate: r.vat_rate, last_price: r.last_price, item_type: r.item_type };
  return map;
}

export function listVatMemory() {
  return all<any>('SELECT * FROM item_vat_memory ORDER BY updated_at DESC');
}

function rememberVat(name: string, vatRate: number, itemType: string, price = 0) {
  const key = normKey(name);
  if (!key) return;
  run(
    `INSERT INTO item_vat_memory(name_key, display_name, item_type, vat_rate, last_price, updated_at)
     VALUES(?,?,?,?,?,?)
     ON CONFLICT(name_key) DO UPDATE SET vat_rate = excluded.vat_rate, display_name = excluded.display_name,
       item_type = excluded.item_type, last_price = CASE WHEN excluded.last_price > 0 THEN excluded.last_price ELSE item_vat_memory.last_price END,
       updated_at = excluded.updated_at`,
    [key, name.trim(), itemType, vatRate, price, nowStamp()]
  );
  if (itemType === 'labor') {
    run('UPDATE labor_services SET vat_rate = ? WHERE LOWER(name) = LOWER(?)', [vatRate, name.trim()]);
  }
}

export function deleteVatMemory(nameKey: string) {
  run('DELETE FROM item_vat_memory WHERE name_key = ?', [nameKey]);
  return true;
}

// ============================================================
// Customers & Vehicles
// ============================================================

const customerDebtSql = `
  (c.opening_debt
   + COALESCE((SELECT SUM(total_amount) FROM repair_orders r WHERE r.customer_id = c.id AND r.status = 'completed'), 0)
   - COALESCE((SELECT SUM(amount) FROM payment_vouchers v WHERE v.customer_id = c.id AND v.voucher_type = 'customer_receipt'), 0))
`;

export function listCustomers(search = '') {
  const q = search.trim();
  const s = `%${q}%`;
  const whereSql = q
    ? `WHERE c.name LIKE ? OR c.phone LIKE ? OR c.code LIKE ? OR c.tax_code LIKE ?
          OR EXISTS (
            SELECT 1 FROM vehicles v WHERE v.customer_id = c.id
            AND UPPER(REPLACE(REPLACE(REPLACE(v.plate,'.',''),'-',''),' ','')) LIKE UPPER(REPLACE(REPLACE(REPLACE(?,'.',''),'-',''),' ',''))
          )`
    : '';
  const params = q ? [s, s, s, s, s] : [];
  return all<any>(
    `WITH veh AS (
       SELECT customer_id, COUNT(*) AS vehicle_count, GROUP_CONCAT(plate, ', ') AS plates
       FROM vehicles GROUP BY customer_id
     ),
     ro AS (
       SELECT customer_id,
              SUM(CASE WHEN status = 'completed' THEN total_amount ELSE 0 END) AS total_revenue,
              SUM(CASE WHEN status != 'cancelled' THEN 1 ELSE 0 END) AS ro_count
       FROM repair_orders GROUP BY customer_id
     ),
     pv AS (
       SELECT customer_id, SUM(amount) AS paid_total
       FROM payment_vouchers WHERE voucher_type = 'customer_receipt' GROUP BY customer_id
     )
     SELECT c.*,
       COALESCE(veh.vehicle_count, 0) AS vehicle_count,
       COALESCE(veh.plates, '') AS plates,
       COALESCE(ro.total_revenue, 0) AS total_revenue,
       COALESCE(ro.ro_count, 0) AS ro_count,
       (c.opening_debt + COALESCE(ro.total_revenue, 0) - COALESCE(pv.paid_total, 0)) AS current_debt
     FROM customers c
     LEFT JOIN veh ON veh.customer_id = c.id
     LEFT JOIN ro ON ro.customer_id = c.id
     LEFT JOIN pv ON pv.customer_id = c.id
     ${whereSql}
     ORDER BY c.id DESC`,
    params
  );
}

export function getCustomer(id: number) {
  const c = get<any>(
    `SELECT c.*, ${customerDebtSql} AS current_debt,
      COALESCE((SELECT SUM(total_amount) FROM repair_orders r WHERE r.customer_id = c.id AND r.status = 'completed'), 0) AS total_revenue
     FROM customers c WHERE c.id = ?`,
    [id]
  );
  if (!c) return null;
  c.vehicles = all<any>(
    `SELECT v.*, (SELECT COUNT(*) FROM repair_orders r WHERE r.vehicle_id = v.id AND r.status != 'cancelled') AS ro_count
     FROM vehicles v WHERE customer_id = ? ORDER BY id`,
    [id]
  );
  c.repair_orders = all<any>(
    `SELECT r.id, r.code, r.status, r.received_at, r.completed_at, r.odo_in, r.total_amount, r.paid_amount, r.debt_amount,
            r.customer_request, v.plate
     FROM repair_orders r JOIN vehicles v ON v.id = r.vehicle_id
     WHERE r.customer_id = ? ORDER BY r.received_at DESC, r.id DESC`,
    [id]
  );
  return c;
}

export function saveCustomer(data: any) {
  const fields = [
    data.name?.trim(),
    data.type || 'individual',
    data.phone || '',
    data.tax_code || '',
    data.address || '',
    data.email || '',
    Number(data.opening_debt || 0),
    data.notes || ''
  ];
  if (!fields[0]) throw new Error('Vui lòng nhập tên khách hàng');
  if (data.id) {
    run(
      `UPDATE customers SET name=?, type=?, phone=?, tax_code=?, address=?, email=?, opening_debt=?, notes=? WHERE id=?`,
      [...fields, data.id]
    );
    return data.id;
  }
  const code = data.code || nextSimpleCode('customers', 'KH');
  const { lastId } = run(
    `INSERT INTO customers(code, name, type, phone, tax_code, address, email, opening_debt, notes) VALUES(?,?,?,?,?,?,?,?,?)`,
    [code, ...fields]
  );
  return lastId;
}

export function deleteCustomer(id: number) {
  const n = scalar('SELECT COUNT(*) FROM repair_orders WHERE customer_id = ?', [id]);
  if (n > 0) throw new Error('Khách hàng đã có lệnh sửa chữa, không thể xóa. Bạn có thể sửa thông tin thay vì xóa.');
  const p = scalar('SELECT COUNT(*) FROM payment_vouchers WHERE customer_id = ?', [id]);
  if (p > 0) throw new Error('Khách hàng đã có phiếu thu, không thể xóa.');
  transaction(() => {
    run('DELETE FROM vehicles WHERE customer_id = ?', [id]);
    run('DELETE FROM customers WHERE id = ?', [id]);
  });
  return true;
}

export function listVehicles(search = '') {
  const trimmed = search.trim();
  const s = `%${trimmed}%`;
  const whereSql = trimmed
    ? `WHERE UPPER(REPLACE(REPLACE(REPLACE(v.plate,'.',''),'-',''),' ','')) LIKE UPPER(REPLACE(REPLACE(REPLACE(?,'.',''),'-',''),' ',''))
          OR v.brand LIKE ? OR v.model LIKE ? OR v.vin LIKE ? OR c.name LIKE ? OR c.phone LIKE ?`
    : '';
  const params = trimmed ? [s, s, s, s, s, s] : [];
  return all<any>(
    `WITH ro_agg AS (
       SELECT vehicle_id,
              SUM(CASE WHEN status != 'cancelled' THEN 1 ELSE 0 END) AS ro_count,
              MAX(received_at) AS last_visit
       FROM repair_orders GROUP BY vehicle_id
     )
     SELECT v.*, c.name AS customer_name, c.phone AS customer_phone,
            c.address AS customer_address, c.tax_code AS customer_tax_code, c.type AS customer_type,
            COALESCE(ro_agg.ro_count, 0) AS ro_count,
            ro_agg.last_visit
     FROM vehicles v
     JOIN customers c ON c.id = v.customer_id
     LEFT JOIN ro_agg ON ro_agg.vehicle_id = v.id
     ${whereSql}
     ORDER BY v.id DESC`,
    params
  );
}

export function findVehicleByPlate(plate: string) {
  const clean = (plate || '').replace(/[.\-\s]/g, '').toUpperCase();
  if (!clean) return null;
  return (
    get<any>(
      `SELECT v.*, c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address, c.type AS customer_type,
              c.tax_code AS customer_tax_code
       FROM vehicles v JOIN customers c ON c.id = v.customer_id
       WHERE UPPER(REPLACE(REPLACE(REPLACE(v.plate,'.',''),'-',''),' ','')) = ?`,
      [clean]
    ) || null
  );
}

export function saveVehicle(data: any) {
  if (!data.plate?.trim()) throw new Error('Vui lòng nhập biển số xe');
  if (!data.customer_id) throw new Error('Vui lòng chọn chủ xe');
  const plate = data.plate.trim().toUpperCase();
  const dup = findVehicleByPlate(plate);
  if (dup && dup.id !== data.id) throw new Error(`Biển số ${plate} đã tồn tại (chủ xe: ${dup.customer_name})`);
  const fields = [
    data.customer_id,
    plate,
    data.brand || '',
    data.model || '',
    data.year || '',
    data.color || '',
    data.vin || '',
    data.engine_no || '',
    Number(data.last_odo || 0),
    data.notes || ''
  ];
  if (data.id) {
    run(
      `UPDATE vehicles SET customer_id=?, plate=?, brand=?, model=?, year=?, color=?, vin=?, engine_no=?, last_odo=?, notes=? WHERE id=?`,
      [...fields, data.id]
    );
    return data.id;
  }
  const { lastId } = run(
    `INSERT INTO vehicles(customer_id, plate, brand, model, year, color, vin, engine_no, last_odo, notes) VALUES(?,?,?,?,?,?,?,?,?,?)`,
    fields
  );
  return lastId;
}

export function deleteVehicle(id: number) {
  const n = scalar('SELECT COUNT(*) FROM repair_orders WHERE vehicle_id = ?', [id]);
  if (n > 0) throw new Error('Xe đã có lịch sử sửa chữa, không thể xóa.');
  run('DELETE FROM vehicles WHERE id = ?', [id]);
  return true;
}

export function bulkDeleteVehicles(ids: number[]) {
  const cleanIds = Array.from(new Set((ids || []).map((x) => Number(x)).filter(Boolean)));
  let deleted = 0;
  const skipped: { id: number; plate: string; ro_count: number }[] = [];
  transaction(() => {
    for (const id of cleanIds) {
      const v = get<any>('SELECT id, plate FROM vehicles WHERE id = ?', [id]);
      if (!v) continue;
      const n = scalar('SELECT COUNT(*) FROM repair_orders WHERE vehicle_id = ?', [id]);
      if (n > 0) {
        skipped.push({ id, plate: v.plate, ro_count: n });
      } else {
        run('DELETE FROM vehicles WHERE id = ?', [id]);
        deleted++;
      }
    }
  });
  return { deleted, skipped };
}

export function bulkDeleteCustomers(ids: number[]) {
  const cleanIds = Array.from(new Set((ids || []).map((x) => Number(x)).filter(Boolean)));
  let deleted = 0;
  const skipped: { id: number; name: string; reason: string }[] = [];
  transaction(() => {
    for (const id of cleanIds) {
      const c = get<any>('SELECT id, name FROM customers WHERE id = ?', [id]);
      if (!c) continue;
      const roCount = scalar('SELECT COUNT(*) FROM repair_orders WHERE customer_id = ?', [id]);
      const pvCount = scalar('SELECT COUNT(*) FROM payment_vouchers WHERE customer_id = ?', [id]);
      if (roCount > 0 || pvCount > 0) {
        skipped.push({
          id,
          name: c.name,
          reason: roCount > 0 ? `Đã có ${roCount} lệnh sửa chữa` : `Đã có ${pvCount} phiếu thu`
        });
      } else {
        run('DELETE FROM vehicles WHERE customer_id = ?', [id]);
        run('DELETE FROM customers WHERE id = ?', [id]);
        deleted++;
      }
    }
  });
  return { deleted, skipped };
}

export function bulkUpdateVehicles(rows: any[]) {
  let created = 0;
  let updated = 0;
  transaction(() => {
    for (const r of rows || []) {
      const plate = String(r.plate || '').trim().toUpperCase();
      if (!plate) continue;
      if (!r.customer_id) throw new Error(`Vui lòng chọn chủ sở hữu cho xe ${plate}`);
      if (r.id) {
        saveVehicle({ ...r, plate });
        updated++;
      } else {
        saveVehicle({ ...r, plate });
        created++;
      }
    }
  });
  return { created, updated };
}

/**
 * Thêm mới, Cập nhật (Sửa) và Xóa hàng loạt Xe & Khách hàng từ file Excel / Bảng dán
 */
export function bulkSyncVehiclesAndCustomers(payload: { defaultCustomerId?: number | null; rows: any[] }) {
  const defaultCustomerId = payload?.defaultCustomerId ? Number(payload.defaultCustomerId) : null;
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  let created = 0;
  let updated = 0;
  let deleted = 0;
  let customersCreated = 0;
  const skipped: { plate: string; reason: string }[] = [];

  const findExistingCustomer = (r: any): any | null => {
    const code = String(r.customer_code || '').trim();
    if (code) {
      const hit = get<any>('SELECT * FROM customers WHERE UPPER(code) = UPPER(?)', [code]);
      if (hit) return hit;
    }
    const tax = String(r.customer_tax_code || '').trim();
    if (tax) {
      const hit = get<any>('SELECT * FROM customers WHERE tax_code = ?', [tax]);
      if (hit) return hit;
    }
    const phoneDigits = String(r.customer_phone || '').replace(/\D/g, '');
    const name = String(r.customer_name || '').trim();
    if (phoneDigits.length >= 8 && name) {
      const hit = get<any>(
        `SELECT * FROM customers WHERE REPLACE(REPLACE(REPLACE(phone,' ',''),'.',''),'-','') = ? AND LOWER(name) = LOWER(?)`,
        [phoneDigits, name]
      );
      if (hit) return hit;
    }
    if (name) {
      const hit = get<any>('SELECT * FROM customers WHERE LOWER(name) = LOWER(?)', [name]);
      if (hit) return hit;
    }
    if (phoneDigits.length >= 9) {
      const hit = get<any>(`SELECT * FROM customers WHERE REPLACE(REPLACE(REPLACE(phone,' ',''),'.',''),'-','') = ?`, [phoneDigits]);
      if (hit) return hit;
    }
    return null;
  };

  let walkInCustomerId: number | null = null;
  const getOrCreateWalkInCustomer = (): number => {
    if (walkInCustomerId) return walkInCustomerId;
    const existing = get<any>(`SELECT id FROM customers WHERE LOWER(name) = LOWER('Khách lẻ')`);
    if (existing) {
      walkInCustomerId = existing.id;
      return existing.id;
    }
    walkInCustomerId = saveCustomer({ name: 'Khách lẻ', type: 'individual' });
    customersCreated++;
    return walkInCustomerId!;
  };

  transaction(() => {
    for (const r of rows) {
      const plate = String(r.plate || '').trim().toUpperCase();
      const action = String(r.action || 'upsert').toLowerCase();
      const byId = r.vehicle_id ? get<any>('SELECT * FROM vehicles WHERE id = ?', [Number(r.vehicle_id)]) : null;
      const byPlate = plate ? findVehicleByPlate(plate) : null;
      const existingVeh = byId || byPlate;

      if (action === 'delete') {
        if (!existingVeh) {
          if (plate) skipped.push({ plate, reason: 'Không tìm thấy biển số này trong hệ thống để xóa' });
          continue;
        }
        const roCount = scalar('SELECT COUNT(*) FROM repair_orders WHERE vehicle_id = ?', [existingVeh.id]);
        if (roCount > 0) {
          skipped.push({ plate: existingVeh.plate, reason: `Xe đã có ${roCount} lệnh sửa chữa, không thể xóa` });
        } else {
          run('DELETE FROM vehicles WHERE id = ?', [existingVeh.id]);
          deleted++;
        }
        continue;
      }

      if (!plate) continue;

      // Resolve customer_id
      let customerId: number | null = r.customer_id ? Number(r.customer_id) : null;
      const hasCustomerInfo = Boolean(
        String(r.customer_name || '').trim() ||
          String(r.customer_code || '').trim() ||
          String(r.customer_tax_code || '').trim() ||
          String(r.customer_phone || '').trim()
      );

      if (!customerId && hasCustomerInfo) {
        const existingCust = findExistingCustomer(r);
        if (existingCust) {
          customerId = existingCust.id;
          // Update non-empty customer attributes if supplied in Excel
          const newPhone = String(r.customer_phone || '').trim() || existingCust.phone;
          const newTax = String(r.customer_tax_code || '').trim() || existingCust.tax_code;
          const newAddr = String(r.customer_address || '').trim() || existingCust.address;
          const newType =
            r.customer_type === 'company' || Boolean(String(r.customer_tax_code || '').trim())
              ? 'company'
              : existingCust.type;
          if (
            newPhone !== existingCust.phone ||
            newTax !== existingCust.tax_code ||
            newAddr !== existingCust.address ||
            newType !== existingCust.type
          ) {
            run('UPDATE customers SET phone=?, tax_code=?, address=?, type=? WHERE id=?', [
              newPhone,
              newTax,
              newAddr,
              newType,
              existingCust.id
            ]);
          }
        } else if (String(r.customer_name || '').trim()) {
          const isCompany =
            r.customer_type === 'company' ||
            Boolean(String(r.customer_tax_code || '').trim()) ||
            /công ty|cty|tnhh|cổ phần|doanh nghiệp|chi nhánh/i.test(String(r.customer_name));
          customerId = saveCustomer({
            name: String(r.customer_name).trim(),
            type: isCompany ? 'company' : 'individual',
            phone: String(r.customer_phone || '').trim(),
            tax_code: String(r.customer_tax_code || '').trim(),
            address: String(r.customer_address || '').trim()
          });
          customersCreated++;
        }
      }

      if (!customerId) {
        if (defaultCustomerId) customerId = defaultCustomerId;
        else if (existingVeh) customerId = existingVeh.customer_id;
        else customerId = getOrCreateWalkInCustomer();
      }

      // Guard against duplicate plate belonging to another ID when renaming a plate via vehicle_id
      if (existingVeh && byPlate && byPlate.id !== existingVeh.id) {
        skipped.push({ plate, reason: `Biển số ${plate} bị trùng với một hồ sơ xe khác đã tồn tại` });
        continue;
      }

      if (existingVeh) {
        const brand = r.brand !== undefined && String(r.brand).trim() !== '' ? String(r.brand).trim() : existingVeh.brand;
        const model = r.model !== undefined && String(r.model).trim() !== '' ? String(r.model).trim() : existingVeh.model;
        const year = r.year !== undefined && String(r.year).trim() !== '' ? String(r.year).trim() : existingVeh.year;
        const color = r.color !== undefined && String(r.color).trim() !== '' ? String(r.color).trim() : existingVeh.color;
        const vin = r.vin !== undefined && String(r.vin).trim() !== '' ? String(r.vin).trim().toUpperCase() : existingVeh.vin;
        const engineNo =
          r.engine_no !== undefined && String(r.engine_no).trim() !== ''
            ? String(r.engine_no).trim().toUpperCase()
            : existingVeh.engine_no;
        const lastOdo = Number(r.last_odo) > 0 ? Number(r.last_odo) : Number(existingVeh.last_odo || 0);
        const notes = r.notes !== undefined && String(r.notes).trim() !== '' ? String(r.notes).trim() : existingVeh.notes;

        run(
          `UPDATE vehicles SET customer_id=?, plate=?, brand=?, model=?, year=?, color=?, vin=?, engine_no=?, last_odo=?, notes=? WHERE id=?`,
          [customerId, plate, brand, model, year, color, vin, engineNo, lastOdo, notes, existingVeh.id]
        );
        updated++;
      } else {
        run(
          `INSERT INTO vehicles(customer_id, plate, brand, model, year, color, vin, engine_no, last_odo, notes) VALUES(?,?,?,?,?,?,?,?,?,?)`,
          [
            customerId,
            plate,
            String(r.brand || '').trim(),
            String(r.model || '').trim(),
            String(r.year || '').trim(),
            String(r.color || '').trim(),
            String(r.vin || '').trim().toUpperCase(),
            String(r.engine_no || '').trim().toUpperCase(),
            Number(r.last_odo || 0),
            String(r.notes || '').trim()
          ]
        );
        created++;
      }
    }
  });

  return { created, updated, deleted, customersCreated, skipped };
}

export function getVehicleHistory(vehicleId: number) {
  const vehicle = get<any>(
    `SELECT v.*, c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address
     FROM vehicles v JOIN customers c ON c.id = v.customer_id WHERE v.id = ?`,
    [vehicleId]
  );
  if (!vehicle) return null;
  const orders = all<any>(
    `SELECT r.*, t.name AS lead_tech_name FROM repair_orders r
     LEFT JOIN technicians t ON t.id = r.lead_tech_id
     WHERE r.vehicle_id = ? AND r.status != 'cancelled'
     ORDER BY r.received_at DESC, r.id DESC`,
    [vehicleId]
  );
  for (const o of orders) {
    o.items = all<any>(
      `SELECT i.*, t.name AS technician_name FROM repair_order_items i
       LEFT JOIN technicians t ON t.id = i.technician_id
       WHERE repair_order_id = ? ORDER BY sort_order, id`,
      [o.id]
    );
  }
  return { vehicle, orders };
}

// ============================================================
// Technicians
// ============================================================

export function listTechnicians() {
  return all<any>('SELECT * FROM technicians ORDER BY status, name');
}

// ============================================================
// Labor Services Catalog (Bảng giá Nhân công / Dịch vụ)
// ============================================================

export function listLaborServices(search = '', category = '') {
  const where: string[] = [];
  const params: any[] = [];
  if (category) {
    where.push('category = ?');
    params.push(category);
  }
  if (search.trim()) {
    const q = `%${search.trim()}%`;
    where.push('(code LIKE ? OR name LIKE ? OR category LIKE ? OR notes LIKE ?)');
    params.push(q, q, q, q);
  }
  return all<any>(
    `SELECT * FROM labor_services ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY category, id`,
    params
  );
}

export function saveLaborService(data: any) {
  if (!data.name?.trim()) throw new Error('Vui lòng nhập tên công việc / nhân công');
  let code = String(data.code || '').trim().toUpperCase();
  if (!code) code = nextSimpleCode('labor_services', 'NC');
  const dup = get<any>('SELECT id FROM labor_services WHERE UPPER(code) = UPPER(?)', [code]);
  if (dup && dup.id !== data.id) throw new Error(`Mã nhân công "${code}" đã tồn tại`);

  const fields = [
    code,
    data.name.trim(),
    String(data.category || 'Nhân công chung').trim() || 'Nhân công chung',
    String(data.unit || 'Lần').trim() || 'Lần',
    roundMoney(Number(data.price || 0)),
    Number(data.vat_rate ?? 8),
    data.commission_type === 'fixed' ? 'fixed' : 'percent',
    Number(data.commission_value || 0),
    String(data.warranty || '').trim(),
    String(data.notes || '').trim()
  ];

  let savedId = data.id;
  if (data.id) {
    run(
      `UPDATE labor_services SET code=?, name=?, category=?, unit=?, price=?, vat_rate=?, commission_type=?, commission_value=?, warranty=?, notes=? WHERE id=?`,
      [...fields, data.id]
    );
  } else {
    const { lastId } = run(
      `INSERT INTO labor_services(code, name, category, unit, price, vat_rate, commission_type, commission_value, warranty, notes)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      fields
    );
    savedId = lastId;
  }
  rememberVat(fields[1] as string, fields[5] as number, 'labor', fields[4] as number);
  return savedId;
}

export function deleteLaborService(id: number) {
  run('DELETE FROM labor_services WHERE id = ?', [id]);
  return true;
}

export function bulkDeleteLaborServices(ids: number[]) {
  const clean = Array.from(new Set((ids || []).map((x) => Number(x)).filter(Boolean)));
  let deleted = 0;
  transaction(() => {
    for (const id of clean) {
      const { changes } = run('DELETE FROM labor_services WHERE id = ?', [id]);
      deleted += changes;
    }
  });
  return { deleted };
}

export function bulkUpdateLaborServices(rows: any[]) {
  let created = 0;
  let updated = 0;
  transaction(() => {
    for (const r of rows || []) {
      if (!String(r.name || '').trim()) continue;
      if (r.id) {
        saveLaborService(r);
        updated++;
      } else {
        saveLaborService(r);
        created++;
      }
    }
  });
  return { created, updated };
}

export function bulkSyncLaborServices(rows: any[]) {
  let created = 0;
  let updated = 0;
  let deleted = 0;
  transaction(() => {
    for (const r of rows || []) {
      const code = String(r.code || '').trim().toUpperCase();
      const name = String(r.name || '').trim();
      const action = String(r.action || 'upsert').toLowerCase();

      const byId = r.id ? get<any>('SELECT * FROM labor_services WHERE id = ?', [Number(r.id)]) : null;
      const byCode = !byId && code ? get<any>('SELECT * FROM labor_services WHERE UPPER(code) = UPPER(?)', [code]) : null;
      const byName = !byId && !byCode && name ? get<any>('SELECT * FROM labor_services WHERE LOWER(name) = LOWER(?)', [name]) : null;
      const existing = byId || byCode || byName;

      if (action === 'delete') {
        if (existing) {
          run('DELETE FROM labor_services WHERE id = ?', [existing.id]);
          deleted++;
        }
        continue;
      }

      if (!name && !existing) continue;

      if (existing) {
        saveLaborService({
          id: existing.id,
          code: code || existing.code,
          name: name || existing.name,
          category: String(r.category || '').trim() || existing.category,
          unit: String(r.unit || '').trim() || existing.unit,
          price: r.price !== undefined && r.price !== '' ? Number(r.price) : existing.price,
          vat_rate: r.vat_rate !== undefined && r.vat_rate !== '' ? Number(r.vat_rate) : existing.vat_rate,
          commission_type: r.commission_type || existing.commission_type,
          commission_value:
            r.commission_value !== undefined && r.commission_value !== ''
              ? Number(r.commission_value)
              : existing.commission_value,
          warranty: r.warranty !== undefined && String(r.warranty).trim() !== '' ? String(r.warranty).trim() : existing.warranty,
          notes: r.notes !== undefined && String(r.notes).trim() !== '' ? String(r.notes).trim() : existing.notes
        });
        updated++;
      } else {
        saveLaborService({
          code,
          name,
          category: String(r.category || 'Nhân công chung').trim() || 'Nhân công chung',
          unit: String(r.unit || 'Lần').trim() || 'Lần',
          price: Number(r.price || 0),
          vat_rate: Number(r.vat_rate ?? 8),
          commission_type: r.commission_type === 'fixed' ? 'fixed' : 'percent',
          commission_value: Number(r.commission_value || 0),
          warranty: String(r.warranty || '').trim(),
          notes: String(r.notes || '').trim()
        });
        created++;
      }
    }
  });
  return { created, updated, deleted };
}

export function saveTechnician(data: any) {
  if (!data.name?.trim()) throw new Error('Vui lòng nhập tên kỹ thuật viên');
  const fields = [
    data.name.trim(),
    data.phone || '',
    data.specialty || '',
    Number(data.default_commission_pct || 0),
    data.status || 'active',
    data.notes || ''
  ];
  if (data.id) {
    run(
      `UPDATE technicians SET name=?, phone=?, specialty=?, default_commission_pct=?, status=?, notes=? WHERE id=?`,
      [...fields, data.id]
    );
    return data.id;
  }
  const code = nextSimpleCode('technicians', 'KTV');
  const { lastId } = run(
    `INSERT INTO technicians(code, name, phone, specialty, default_commission_pct, status, notes) VALUES(?,?,?,?,?,?,?)`,
    [code, ...fields]
  );
  return lastId;
}

export function deleteTechnician(id: number) {
  const n = scalar('SELECT COUNT(*) FROM repair_order_items WHERE technician_id = ?', [id]);
  const m = scalar('SELECT COUNT(*) FROM repair_orders WHERE lead_tech_id = ?', [id]);
  if (n + m > 0) {
    run(`UPDATE technicians SET status = 'inactive' WHERE id = ?`, [id]);
    return 'deactivated';
  }
  run('DELETE FROM technicians WHERE id = ?', [id]);
  return true;
}

export function getCommissionReport(fromDate: string, toDate: string, technicianId?: number) {
  const params: any[] = [fromDate, toDate];
  let extra = '';
  if (technicianId) {
    extra = ' AND i.technician_id = ?';
    params.push(technicianId);
  }
  const lines = all<any>(
    `SELECT i.*, r.code AS ro_code, r.completed_at, v.plate, c.name AS customer_name, t.name AS technician_name, t.code AS technician_code
     FROM repair_order_items i
     JOIN repair_orders r ON r.id = i.repair_order_id
     JOIN vehicles v ON v.id = r.vehicle_id
     JOIN customers c ON c.id = r.customer_id
     JOIN technicians t ON t.id = i.technician_id
     WHERE r.status = 'completed' AND substr(r.completed_at,1,10) BETWEEN ? AND ? ${extra}
     ORDER BY t.name, r.completed_at, r.code`,
    params
  );
  const summaryMap: Record<number, any> = {};
  for (const l of lines) {
    if (!summaryMap[l.technician_id]) {
      summaryMap[l.technician_id] = {
        technician_id: l.technician_id,
        technician_name: l.technician_name,
        technician_code: l.technician_code,
        job_count: 0,
        ro_set: new Set<number>(),
        labor_revenue: 0,
        commission: 0
      };
    }
    const s = summaryMap[l.technician_id];
    s.job_count += 1;
    s.ro_set.add(l.repair_order_id);
    s.labor_revenue += l.line_before_tax;
    s.commission += l.commission_amount;
  }
  const summary = Object.values(summaryMap).map((s: any) => ({
    technician_id: s.technician_id,
    technician_name: s.technician_name,
    technician_code: s.technician_code,
    job_count: s.job_count,
    ro_count: s.ro_set.size,
    labor_revenue: roundMoney(s.labor_revenue),
    commission: roundMoney(s.commission)
  }));
  return { fromDate, toDate, lines, summary };
}

// ============================================================
// Suppliers
// ============================================================

const supplierDebtSql = `
  (s.opening_debt
   + COALESCE((SELECT SUM(total_amount) FROM stock_transactions t WHERE t.supplier_id = s.id AND t.tx_type IN ('import_supplier','import_direct_ro')), 0)
   + COALESCE((SELECT SUM(i.cost_price * i.qty) FROM repair_order_items i JOIN repair_orders r ON r.id = i.repair_order_id
               WHERE i.item_type = 'outsource' AND i.outsource_supplier_id = s.id AND r.status = 'completed'), 0)
   - COALESCE((SELECT SUM(total_amount) FROM stock_transactions t WHERE t.supplier_id = s.id AND t.tx_type = 'return_to_supplier'), 0)
   - COALESCE((SELECT SUM(amount) FROM payment_vouchers v WHERE v.supplier_id = s.id AND v.voucher_type = 'supplier_payment'), 0))
`;

export function listSuppliers(search = '') {
  const trimmed = search.trim();
  const q = `%${trimmed}%`;
  const whereSql = trimmed ? `WHERE s.name LIKE ? OR s.phone LIKE ? OR s.code LIKE ? OR s.tax_code LIKE ?` : '';
  const params = trimmed ? [q, q, q, q] : [];
  return all<any>(
    `WITH stx AS (
       SELECT supplier_id,
              SUM(CASE WHEN tx_type IN ('import_supplier','import_direct_ro') THEN total_amount ELSE 0 END) AS purchased,
              SUM(CASE WHEN tx_type = 'return_to_supplier' THEN total_amount ELSE 0 END) AS returned
       FROM stock_transactions WHERE supplier_id IS NOT NULL GROUP BY supplier_id
     ),
     outs AS (
       SELECT i.outsource_supplier_id AS supplier_id, SUM(i.cost_price * i.qty) AS outsource_cost
       FROM repair_order_items i JOIN repair_orders r ON r.id = i.repair_order_id
       WHERE i.item_type = 'outsource' AND i.outsource_supplier_id IS NOT NULL AND r.status = 'completed'
       GROUP BY i.outsource_supplier_id
     ),
     pv AS (
       SELECT supplier_id, SUM(amount) AS paid_total
       FROM payment_vouchers WHERE voucher_type = 'supplier_payment' AND supplier_id IS NOT NULL GROUP BY supplier_id
     )
     SELECT s.*,
       COALESCE(stx.purchased, 0) AS total_purchased,
       COALESCE(outs.outsource_cost, 0) AS total_outsource,
       (s.opening_debt + COALESCE(stx.purchased, 0) + COALESCE(outs.outsource_cost, 0) - COALESCE(stx.returned, 0) - COALESCE(pv.paid_total, 0)) AS current_debt
     FROM suppliers s
     LEFT JOIN stx ON stx.supplier_id = s.id
     LEFT JOIN outs ON outs.supplier_id = s.id
     LEFT JOIN pv ON pv.supplier_id = s.id
     ${whereSql}
     ORDER BY s.id DESC`,
    params
  );
}

export function saveSupplier(data: any) {
  if (!data.name?.trim()) throw new Error('Vui lòng nhập tên nhà cung cấp');
  const fields = [
    data.name.trim(),
    data.supplier_type || 'parts',
    data.phone || '',
    data.tax_code || '',
    data.address || '',
    data.contact_person || '',
    data.bank_info || '',
    Number(data.opening_debt || 0),
    data.notes || ''
  ];
  if (data.id) {
    run(
      `UPDATE suppliers SET name=?, supplier_type=?, phone=?, tax_code=?, address=?, contact_person=?, bank_info=?, opening_debt=?, notes=? WHERE id=?`,
      [...fields, data.id]
    );
    return data.id;
  }
  const code = nextSimpleCode('suppliers', 'NCC');
  const { lastId } = run(
    `INSERT INTO suppliers(code, name, supplier_type, phone, tax_code, address, contact_person, bank_info, opening_debt, notes)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
    [code, ...fields]
  );
  return lastId;
}

export function findOrCreateSupplierByTax(name: string, taxCode: string, address = '') {
  if (taxCode) {
    const s = get<any>('SELECT * FROM suppliers WHERE tax_code = ?', [taxCode]);
    if (s) return s.id;
  }
  if (name) {
    const s = get<any>('SELECT * FROM suppliers WHERE LOWER(name) = LOWER(?)', [name.trim()]);
    if (s) return s.id;
  }
  return saveSupplier({ name: name || `NCC MST ${taxCode}`, tax_code: taxCode, address, supplier_type: 'parts' });
}

export function deleteSupplier(id: number) {
  const n =
    scalar('SELECT COUNT(*) FROM stock_transactions WHERE supplier_id = ?', [id]) +
    scalar('SELECT COUNT(*) FROM repair_order_items WHERE outsource_supplier_id = ?', [id]) +
    scalar('SELECT COUNT(*) FROM payment_vouchers WHERE supplier_id = ?', [id]);
  if (n > 0) throw new Error('Nhà cung cấp đã phát sinh giao dịch, không thể xóa.');
  run('DELETE FROM suppliers WHERE id = ?', [id]);
  return true;
}

// ============================================================
// Inventory
// ============================================================

const onRoQtySql = `COALESCE((SELECT SUM(i.deducted_qty) FROM repair_order_items i JOIN repair_orders r ON r.id = i.repair_order_id
   WHERE i.part_id = p.id AND r.status IN ('repairing','waiting_parts','qc_pending')), 0)`;

export function listInventory(search = '', category = '') {
  const trimmed = search.trim();
  const where: string[] = [];
  const params: any[] = [];
  if (trimmed) {
    const q = `%${trimmed}%`;
    where.push(`(p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ? OR p.compatible_models LIKE ? OR p.location LIKE ?)`);
    params.push(q, q, q, q, q);
  }
  if (category) {
    where.push(`p.category = ?`);
    params.push(category);
  }
  return all<any>(
    `WITH onro AS (
       SELECT i.part_id, SUM(i.deducted_qty) AS qty
       FROM repair_order_items i JOIN repair_orders r ON r.id = i.repair_order_id
       WHERE i.part_id IS NOT NULL AND r.status IN ('repairing','waiting_parts','qc_pending')
       GROUP BY i.part_id
     )
     SELECT p.*, COALESCE(onro.qty, 0) AS on_ro_qty
     FROM inventory_items p
     LEFT JOIN onro ON onro.part_id = p.id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY p.category, p.name`,
    params
  );
}

export function listCategories() {
  return all<any>('SELECT category, COUNT(*) AS count FROM inventory_items GROUP BY category ORDER BY category').map(
    (r) => r.category
  );
}

export function findPartByCode(code: string) {
  const c = (code || '').trim();
  if (!c) return null;
  return (
    get<any>('SELECT * FROM inventory_items WHERE barcode = ? OR UPPER(sku) = UPPER(?) LIMIT 1', [c, c]) || null
  );
}

export function saveInventoryItem(data: any) {
  if (!data.name?.trim()) throw new Error('Vui lòng nhập tên phụ tùng');
  let sku = (data.sku || '').trim();
  if (!sku) sku = nextSimpleCode('inventory_items', 'PT');
  const dup = get<any>('SELECT id FROM inventory_items WHERE UPPER(sku) = UPPER(?)', [sku]);
  if (dup && dup.id !== data.id) throw new Error(`Mã phụ tùng ${sku} đã tồn tại`);
  const fields = [
    sku,
    data.barcode || '',
    data.name.trim(),
    data.category || 'Phụ tùng chung',
    data.location || '',
    data.unit || 'Cái',
    data.purchase_unit || '',
    Number(data.conversion_rate || 1) || 1,
    Number(data.min_stock || 0),
    Number(data.sell_price || 0),
    Number(data.vat_rate ?? 8),
    data.compatible_models || '',
    data.notes || ''
  ];
  if (data.id) {
    run(
      `UPDATE inventory_items SET sku=?, barcode=?, name=?, category=?, location=?, unit=?, purchase_unit=?, conversion_rate=?,
        min_stock=?, sell_price=?, vat_rate=?, compatible_models=?, notes=? WHERE id=?`,
      [...fields, data.id]
    );
    if (data.cost_price !== undefined) {
      run('UPDATE inventory_items SET cost_price = ? WHERE id = ? AND stock_qty = 0', [Number(data.cost_price || 0), data.id]);
    }
    rememberVat(data.name, Number(data.vat_rate ?? 8), 'part');
    return data.id;
  }
  return transaction(() => {
    const { lastId } = run(
      `INSERT INTO inventory_items(sku, barcode, name, category, location, unit, purchase_unit, conversion_rate, min_stock, sell_price,
         vat_rate, compatible_models, notes, cost_price, last_purchase_price) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [...fields, Number(data.cost_price || 0), Number(data.cost_price || 0)]
    );
    const opening = Number(data.opening_qty || 0);
    if (opening > 0) {
      addStockMove(lastId, today(), 'opening', null, 'TỒN ĐẦU', opening, Number(data.cost_price || 0), 'Tồn kho đầu kỳ');
    }
    rememberVat(data.name, Number(data.vat_rate ?? 8), 'part');
    return lastId;
  });
}

export function deleteInventoryItem(id: number) {
  const n =
    scalar('SELECT COUNT(*) FROM stock_moves WHERE part_id = ?', [id]) +
    scalar('SELECT COUNT(*) FROM repair_order_items WHERE part_id = ?', [id]);
  if (n > 0) throw new Error('Phụ tùng đã phát sinh giao dịch kho / lệnh sửa chữa, không thể xóa.');
  run('DELETE FROM inventory_items WHERE id = ?', [id]);
  return true;
}

/** Bulk upsert of catalog (Excel import of danh mục + tồn đầu kỳ) */
export function bulkUpsertInventory(rows: any[]) {
  const markup = Number(getSetting('profile', {})?.defaultMarkupPercent ?? 25);
  let created = 0;
  let updated = 0;
  transaction(() => {
    for (const r of rows) {
      if (!r.name?.trim()) continue;
      const existing = r.sku ? get<any>('SELECT * FROM inventory_items WHERE UPPER(sku) = UPPER(?)', [r.sku]) : null;
      const byName = !existing ? get<any>('SELECT * FROM inventory_items WHERE LOWER(name) = LOWER(?)', [r.name.trim()]) : null;
      const item = existing || byName;
      const cost = Number(r.cost_price || 0);
      const sell = Number(r.sell_price || 0) || (cost > 0 ? roundMoney(cost * (1 + markup / 100)) : 0);
      if (item) {
        run(
          `UPDATE inventory_items SET name=?, category=COALESCE(NULLIF(?,''), category), unit=COALESCE(NULLIF(?,''), unit),
             sell_price=CASE WHEN ? > 0 THEN ? ELSE sell_price END, vat_rate=?, location=COALESCE(NULLIF(?,''), location),
             min_stock=CASE WHEN ? > 0 THEN ? ELSE min_stock END WHERE id=?`,
          [
            r.name.trim(),
            r.category || '',
            r.unit || '',
            sell,
            sell,
            Number(r.vat_rate ?? 8),
            r.location || '',
            Number(r.min_stock || 0),
            Number(r.min_stock || 0),
            item.id
          ]
        );
        const qty = Number(r.opening_qty || 0);
        if (qty > 0) addStockMove(item.id, today(), 'opening', null, 'TỒN ĐẦU', qty, cost || item.cost_price, 'Nhập tồn đầu kỳ từ Excel');
        updated++;
      } else {
        saveInventoryItem({ ...r, sell_price: sell, cost_price: cost, opening_qty: r.opening_qty });
        created++;
      }
      rememberVat(r.name, Number(r.vat_rate ?? 8), 'part', cost);
    }
  });
  return { created, updated };
}

/**
 * Core stock movement. qty_change in base units (+in / -out).
 * For incoming moves (qty>0) with unitCost>0, recompute weighted average cost.
 */
function addStockMove(
  partId: number,
  date: string,
  refType: string,
  refId: number | null,
  refCode: string,
  qtyChange: number,
  unitCost: number,
  note = '',
  updateCost = true
) {
  const part = get<any>('SELECT stock_qty, cost_price FROM inventory_items WHERE id = ?', [partId]);
  if (!part) throw new Error('Không tìm thấy phụ tùng #' + partId);
  const oldQty = Number(part.stock_qty || 0);
  const newQty = round(oldQty + qtyChange);
  let newCost = Number(part.cost_price || 0);
  if (qtyChange > 0 && unitCost > 0 && updateCost) {
    const base = Math.max(oldQty, 0);
    newCost = base + qtyChange > 0 ? (base * newCost + qtyChange * unitCost) / (base + qtyChange) : unitCost;
  }
  run('UPDATE inventory_items SET stock_qty = ?, cost_price = ? WHERE id = ?', [newQty, round(newCost), partId]);
  run(
    `INSERT INTO stock_moves(part_id, move_date, ref_type, ref_id, ref_code, qty_change, unit_cost, balance_after, note)
     VALUES(?,?,?,?,?,?,?,?,?)`,
    [partId, date, refType, refId, refCode, round(qtyChange), round(unitCost || newCost), newQty, note]
  );
  return newCost;
}

export function getStockCard(partId: number, fromDate = '2000-01-01', toDate = '2999-12-31') {
  const part = get<any>(`SELECT p.*, ${onRoQtySql} AS on_ro_qty FROM inventory_items p WHERE p.id = ?`, [partId]);
  const opening = scalar('SELECT COALESCE(SUM(qty_change),0) FROM stock_moves WHERE part_id = ? AND move_date < ?', [
    partId,
    fromDate
  ]);
  const moves = all<any>(
    `SELECT * FROM stock_moves WHERE part_id = ? AND move_date BETWEEN ? AND ? ORDER BY move_date, id`,
    [partId, fromDate, toDate]
  );
  let bal = opening;
  for (const m of moves) {
    bal = round(bal + m.qty_change);
    m.running_balance = bal;
  }
  return { part, opening, moves, closing: bal };
}

/** Báo cáo Xuất – Nhập – Tồn */
export function getStockReport(fromDate: string, toDate: string, category = '') {
  const params: any[] = [fromDate, fromDate, toDate, fromDate, toDate, toDate];
  let catSql = '';
  if (category) {
    catSql = 'WHERE p.category = ?';
    params.push(category);
  }
  const rows = all<any>(
    `WITH agg AS (
       SELECT part_id,
              SUM(CASE WHEN move_date < ? THEN qty_change ELSE 0 END) AS opening_qty,
              SUM(CASE WHEN move_date >= ? AND move_date <= ? AND qty_change > 0 THEN qty_change ELSE 0 END) AS in_qty,
              SUM(CASE WHEN move_date >= ? AND move_date <= ? AND qty_change < 0 THEN -qty_change ELSE 0 END) AS out_qty,
              SUM(CASE WHEN move_date <= ? THEN qty_change ELSE 0 END) AS closing_qty
       FROM stock_moves GROUP BY part_id
     )
     SELECT p.id, p.sku, p.name, p.category, p.unit, p.cost_price, p.sell_price, p.location, p.min_stock,
       COALESCE(agg.opening_qty, 0) AS opening_qty,
       COALESCE(agg.in_qty, 0) AS in_qty,
       COALESCE(agg.out_qty, 0) AS out_qty,
       COALESCE(agg.closing_qty, 0) AS closing_qty
     FROM inventory_items p
     LEFT JOIN agg ON agg.part_id = p.id
     ${catSql}
     ORDER BY p.category, p.name`,
    params
  );
  for (const r of rows) {
    r.opening_qty = round(r.opening_qty);
    r.in_qty = round(r.in_qty);
    r.out_qty = round(r.out_qty);
    r.closing_qty = round(r.closing_qty);
    r.closing_value = roundMoney(r.closing_qty * r.cost_price);
  }
  return rows;
}

// ============================================================
// Repair Orders
// ============================================================

const ACTIVE_STOCK_STATUSES = ['repairing', 'waiting_parts', 'qc_pending', 'completed'];

function computeLine(item: any) {
  const qty = Number(item.qty || 0);
  const price = Number(item.unit_price || 0);
  const disc = Number(item.discount_pct || 0);
  const vat = Number(item.vat_rate ?? 8);
  const before = roundMoney(qty * price * (1 - disc / 100));
  const lineVat = roundMoney((before * vat) / 100);
  let commission = 0;
  if (item.technician_id) {
    if (item.commission_type === 'fixed') commission = roundMoney(Number(item.commission_value || 0));
    else commission = roundMoney((before * Number(item.commission_value || 0)) / 100);
  }
  return {
    ...item,
    qty,
    unit_price: price,
    discount_pct: disc,
    vat_rate: vat,
    line_before_tax: before,
    line_vat: lineVat,
    line_total: before + lineVat,
    commission_amount: commission
  };
}

export function listRepairOrders(filter: any = {}) {
  const where: string[] = [];
  const params: any[] = [];
  if (filter.status && filter.status !== 'all') {
    if (filter.status === 'active') {
      where.push(`r.status IN ('received','quoted','repairing','waiting_parts','qc_pending')`);
    } else {
      where.push('r.status = ?');
      params.push(filter.status);
    }
  }
  if (filter.search) {
    const s = `%${filter.search.trim()}%`;
    where.push(
      `(r.code LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR UPPER(REPLACE(REPLACE(REPLACE(v.plate,'.',''),'-',''),' ','')) LIKE UPPER(REPLACE(REPLACE(REPLACE(?,'.',''),'-',''),' ','')))`
    );
    params.push(s, s, s, s);
  }
  if (filter.fromDate) {
    where.push('substr(r.received_at,1,10) >= ?');
    params.push(filter.fromDate);
  }
  if (filter.toDate) {
    where.push('substr(r.received_at,1,10) <= ?');
    params.push(filter.toDate);
  }
  return all<any>(
    `SELECT r.*, c.name AS customer_name, c.phone AS customer_phone, v.plate, v.brand, v.model, t.name AS lead_tech_name,
       (SELECT COUNT(*) FROM repair_order_items i WHERE i.repair_order_id = r.id) AS item_count
     FROM repair_orders r
     JOIN customers c ON c.id = r.customer_id
     JOIN vehicles v ON v.id = r.vehicle_id
     LEFT JOIN technicians t ON t.id = r.lead_tech_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY r.id DESC LIMIT 1000`,
    params
  );
}

export function getRepairOrder(id: number) {
  const ro = get<any>(
    `SELECT r.*, c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address, c.tax_code AS customer_tax_code,
       c.email AS customer_email, c.type AS customer_type,
       v.plate, v.brand, v.model, v.year, v.color, v.vin, v.engine_no, t.name AS lead_tech_name
     FROM repair_orders r
     JOIN customers c ON c.id = r.customer_id
     JOIN vehicles v ON v.id = r.vehicle_id
     LEFT JOIN technicians t ON t.id = r.lead_tech_id
     WHERE r.id = ?`,
    [id]
  );
  if (!ro) return null;
  ro.items = all<any>(
    `SELECT i.*, t.name AS technician_name, s.name AS outsource_supplier_name, p.stock_qty AS part_stock_qty
     FROM repair_order_items i
     LEFT JOIN technicians t ON t.id = i.technician_id
     LEFT JOIN suppliers s ON s.id = i.outsource_supplier_id
     LEFT JOIN inventory_items p ON p.id = i.part_id
     WHERE i.repair_order_id = ? ORDER BY i.sort_order, i.id`,
    [id]
  );
  ro.payments = all<any>(
    `SELECT * FROM payment_vouchers WHERE repair_order_id = ? AND voucher_type = 'customer_receipt' ORDER BY voucher_date, id`,
    [id]
  );
  return ro;
}

/** Synchronize stock deductions for RO part lines according to status */
function syncRoStock(roId: number) {
  const ro = get<any>('SELECT id, code, status, received_at FROM repair_orders WHERE id = ?', [roId]);
  if (!ro) return;
  const active = ACTIVE_STOCK_STATUSES.includes(ro.status);
  const items = all<any>('SELECT * FROM repair_order_items WHERE repair_order_id = ? AND part_id IS NOT NULL', [roId]);
  const d = today();
  for (const it of items) {
    const target = active ? Number(it.qty) : 0;
    const delta = round(target - Number(it.deducted_qty || 0));
    if (Math.abs(delta) < 0.0001) continue;
    const part = get<any>('SELECT cost_price FROM inventory_items WHERE id = ?', [it.part_id]);
    if (!part) continue;
    if (delta > 0) {
      addStockMove(it.part_id, d, 'export_ro', roId, ro.code, -delta, part.cost_price, `Xuất kho cho lệnh sửa chữa ${ro.code}`);
    } else {
      addStockMove(
        it.part_id,
        d,
        'return_from_ro',
        roId,
        ro.code,
        -delta,
        it.cost_price || part.cost_price,
        `Hoàn trả kho từ lệnh ${ro.code}`,
        false
      );
    }
    run('UPDATE repair_order_items SET deducted_qty = ?, cost_price = CASE WHEN ? > 0 THEN ? ELSE cost_price END WHERE id = ?', [
      target,
      target,
      part.cost_price,
      it.id
    ]);
  }
  run('UPDATE repair_orders SET stock_deducted = ? WHERE id = ?', [active ? 1 : 0, roId]);
}

/** Return any orphan deductions for lines that were removed from the RO */
function returnRemovedLines(roId: number, roCode: string, keepIds: number[]) {
  const existing = all<any>('SELECT * FROM repair_order_items WHERE repair_order_id = ?', [roId]);
  for (const it of existing) {
    if (keepIds.includes(it.id)) continue;
    if (it.part_id && Number(it.deducted_qty) > 0) {
      addStockMove(
        it.part_id,
        today(),
        'return_from_ro',
        roId,
        roCode,
        Number(it.deducted_qty),
        it.cost_price,
        `Hoàn trả kho (bỏ hạng mục khỏi lệnh ${roCode})`,
        false
      );
    }
    run('DELETE FROM repair_order_items WHERE id = ?', [it.id]);
  }
}

function recalcRoTotals(roId: number) {
  const ro = get<any>('SELECT * FROM repair_orders WHERE id = ?', [roId]);
  const items = all<any>('SELECT * FROM repair_order_items WHERE repair_order_id = ?', [roId]);
  let subtotal = 0;
  let vat8 = 0;
  let vat10 = 0;
  let vatOther = 0;
  let partsCost = 0;
  let outsourceCost = 0;
  let commission = 0;
  for (const it of items) {
    subtotal += it.line_before_tax;
    if (Number(it.vat_rate) === 8) vat8 += it.line_vat;
    else if (Number(it.vat_rate) === 10) vat10 += it.line_vat;
    else vatOther += it.line_vat;
    if (it.item_type === 'part') partsCost += Number(it.cost_price || 0) * Number(it.qty || 0);
    if (it.item_type === 'outsource') outsourceCost += Number(it.cost_price || 0) * Number(it.qty || 0);
    commission += Number(it.commission_amount || 0);
  }
  const discount = Number(ro.discount_amount || 0);
  const total = roundMoney(subtotal + vat8 + vat10 + vatOther - discount);
  const paid = scalar(
    `SELECT COALESCE(SUM(amount),0) FROM payment_vouchers WHERE repair_order_id = ? AND voucher_type = 'customer_receipt'`,
    [roId]
  );
  const profit = roundMoney(subtotal - discount - partsCost - outsourceCost - commission);
  run(
    `UPDATE repair_orders SET subtotal_before_tax=?, vat_8_amount=?, vat_10_amount=?, other_vat_amount=?, total_amount=?,
       paid_amount=?, debt_amount=?, total_parts_cost=?, total_outsource_cost=?, total_tech_commission=?, gross_profit=? WHERE id=?`,
    [
      roundMoney(subtotal),
      roundMoney(vat8),
      roundMoney(vat10),
      roundMoney(vatOther),
      total,
      roundMoney(paid),
      roundMoney(total - paid),
      roundMoney(partsCost),
      roundMoney(outsourceCost),
      roundMoney(commission),
      profit,
      roId
    ]
  );
}

export function saveRepairOrder(data: any) {
  return transaction(() => {
    // 1. Customer & vehicle (quick create from reception form)
    let customerId = data.customer_id;
    if (!customerId) {
      if (!data.customer_name?.trim()) throw new Error('Vui lòng nhập tên khách hàng');
      customerId = saveCustomer({
        name: data.customer_name,
        phone: data.customer_phone,
        address: data.customer_address,
        tax_code: data.customer_tax_code,
        type: data.customer_type || 'individual'
      });
    } else if (data.update_customer) {
      const c = get<any>('SELECT * FROM customers WHERE id = ?', [customerId]);
      saveCustomer({
        ...c,
        name: data.customer_name || c.name,
        phone: data.customer_phone ?? c.phone,
        address: data.customer_address ?? c.address,
        tax_code: data.customer_tax_code ?? c.tax_code
      });
    }
    let vehicleId = data.vehicle_id;
    if (!vehicleId) {
      vehicleId = saveVehicle({
        customer_id: customerId,
        plate: data.plate,
        brand: data.brand,
        model: data.model,
        year: data.year,
        color: data.color,
        vin: data.vin,
        engine_no: data.engine_no,
        last_odo: data.odo_in
      });
    } else {
      const v = get<any>('SELECT * FROM vehicles WHERE id = ?', [vehicleId]);
      run(`UPDATE vehicles SET brand=?, model=?, vin=?, engine_no=?, year=?, color=?, last_odo=MAX(COALESCE(last_odo,0), ?) WHERE id=?`, [
        data.brand ?? v.brand,
        data.model ?? v.model,
        data.vin ?? v.vin,
        data.engine_no ?? v.engine_no,
        data.year ?? v.year,
        data.color ?? v.color,
        Number(data.odo_in || 0),
        vehicleId
      ]);
    }

    // 2. Header
    const header = [
      customerId,
      vehicleId,
      data.advisor_name || '',
      data.lead_tech_id || null,
      Number(data.odo_in || 0),
      data.fuel_level || '',
      data.vehicle_condition || '',
      data.customer_request || '',
      data.diagnosis || '',
      data.old_parts_action || 'returned_to_customer',
      data.old_parts_note || '',
      Number(data.discount_amount || 0),
      data.warranty_note || '',
      data.received_at ? String(data.received_at).replace('T', ' ') : nowStamp(),
      data.promised_at || '',
      data.notes || ''
    ];
    let roId = data.id;
    let code = data.code;
    if (roId) {
      run(
        `UPDATE repair_orders SET customer_id=?, vehicle_id=?, advisor_name=?, lead_tech_id=?, odo_in=?, fuel_level=?, vehicle_condition=?,
           customer_request=?, diagnosis=?, old_parts_action=?, old_parts_note=?, discount_amount=?, warranty_note=?, received_at=?,
           promised_at=?, notes=? WHERE id=?`,
        [...header, roId]
      );
      code = get<any>('SELECT code FROM repair_orders WHERE id = ?', [roId]).code;
    } else {
      code = nextCode('repair_orders', 'LSC');
      const res = run(
        `INSERT INTO repair_orders(customer_id, vehicle_id, advisor_name, lead_tech_id, odo_in, fuel_level, vehicle_condition,
           customer_request, diagnosis, old_parts_action, old_parts_note, discount_amount, warranty_note, received_at, promised_at, notes,
           code, status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [...header, code, data.status || 'received']
      );
      roId = res.lastId;
    }

    // 3. Items
    if (Array.isArray(data.items)) {
      const keepIds = data.items.filter((i: any) => i.id).map((i: any) => i.id);
      returnRemovedLines(roId, code, keepIds);
      data.items.forEach((raw: any, idx: number) => {
        if (!raw.name?.trim()) return;
        const it = computeLine(raw);
        let costPrice = Number(it.cost_price || 0);
        if (it.item_type === 'part' && it.part_id) {
          const p = get<any>('SELECT cost_price, sku, vat_rate FROM inventory_items WHERE id = ?', [it.part_id]);
          if (p && !it.id) costPrice = p.cost_price;
          if (p) {
            it.part_sku = p.sku;
            if (Number(p.vat_rate) !== Number(it.vat_rate)) {
              run('UPDATE inventory_items SET vat_rate = ? WHERE id = ?', [it.vat_rate, it.part_id]);
            }
          }
        }
        const vals = [
          idx,
          it.item_type,
          it.item_type === 'part' ? it.part_id || null : null,
          it.part_sku || '',
          it.name.trim(),
          it.unit || '',
          it.qty,
          costPrice,
          it.unit_price,
          it.discount_pct,
          it.vat_rate,
          it.line_before_tax,
          it.line_vat,
          it.line_total,
          it.technician_id || null,
          it.commission_type || 'percent',
          Number(it.commission_value || 0),
          it.commission_amount,
          it.item_type === 'outsource' ? it.outsource_supplier_id || null : null,
          Number(it.outsource_paid || 0),
          it.warranty || ''
        ];
        if (it.id) {
          run(
            `UPDATE repair_order_items SET sort_order=?, item_type=?, part_id=?, part_sku=?, name=?, unit=?, qty=?, cost_price=?, unit_price=?,
               discount_pct=?, vat_rate=?, line_before_tax=?, line_vat=?, line_total=?, technician_id=?, commission_type=?, commission_value=?,
               commission_amount=?, outsource_supplier_id=?, outsource_paid=?, warranty=? WHERE id=? AND repair_order_id=?`,
            [...vals, it.id, roId]
          );
        } else {
          run(
            `INSERT INTO repair_order_items(sort_order, item_type, part_id, part_sku, name, unit, qty, cost_price, unit_price, discount_pct,
               vat_rate, line_before_tax, line_vat, line_total, technician_id, commission_type, commission_value, commission_amount,
               outsource_supplier_id, outsource_paid, warranty, repair_order_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [...vals, roId]
          );
        }
        rememberVat(it.name, it.vat_rate, it.item_type, it.unit_price);
      });
    }

    syncRoStock(roId);
    recalcRoTotals(roId);
    return roId;
  });
}

export function updateRepairOrderStatus(id: number, status: string) {
  return transaction(() => {
    const ro = get<any>('SELECT * FROM repair_orders WHERE id = ?', [id]);
    if (!ro) throw new Error('Không tìm thấy lệnh sửa chữa');
    if (status === 'cancelled') {
      const paid = scalar(
        `SELECT COALESCE(SUM(amount),0) FROM payment_vouchers WHERE repair_order_id = ? AND voucher_type='customer_receipt'`,
        [id]
      );
      if (paid > 0) {
        throw new Error(
          `Lệnh sửa chữa đã thu ${Math.round(paid).toLocaleString('vi-VN')} đ. Vui lòng xóa phiếu thu trong mục Công nợ trước khi hủy lệnh.`
        );
      }
    }
    if (status === 'completed') {
      run(`UPDATE repair_orders SET status = ?, completed_at = COALESCE(NULLIF(completed_at,''), ?) WHERE id = ?`, [
        status,
        nowStamp(),
        id
      ]);
    } else {
      run(`UPDATE repair_orders SET status = ?, completed_at = CASE WHEN ? = 'completed' THEN completed_at ELSE '' END WHERE id = ?`, [
        status,
        status,
        id
      ]);
    }
    syncRoStock(id);
    recalcRoTotals(id);
    return true;
  });
}

export function cancelRepairOrder(id: number, reason = '') {
  return transaction(() => {
    const ro = get<any>('SELECT * FROM repair_orders WHERE id = ?', [id]);
    if (!ro) throw new Error('Không tìm thấy lệnh sửa chữa');
    const paid = scalar(
      `SELECT COALESCE(SUM(amount),0) FROM payment_vouchers WHERE repair_order_id = ? AND voucher_type='customer_receipt'`,
      [id]
    );
    if (paid > 0) {
      throw new Error(
        `Lệnh sửa chữa đã thu ${Math.round(paid).toLocaleString('vi-VN')} đ. Vui lòng xóa phiếu thu trong mục Công nợ trước khi hủy lệnh.`
      );
    }
    const stamp = nowStamp().slice(0, 16);
    const reasonText = String(reason || '').trim();
    const cancelLine = `[Hủy lệnh ${stamp}]${reasonText ? ': ' + reasonText : ''}`;
    const nextNotes = ro.notes ? `${ro.notes}\n${cancelLine}` : cancelLine;
    run(`UPDATE repair_orders SET status = 'cancelled', completed_at = '', notes = ? WHERE id = ?`, [nextNotes, id]);
    syncRoStock(id);
    recalcRoTotals(id);
    return getRepairOrder(id);
  });
}

/** Quyết toán – nghiệm thu: complete RO + record payment */
export function settleRepairOrder(data: any) {
  return transaction(() => {
    const ro = get<any>('SELECT * FROM repair_orders WHERE id = ?', [data.id]);
    if (!ro) throw new Error('Không tìm thấy lệnh sửa chữa');
    run(
      `UPDATE repair_orders SET status='completed', completed_at=?, old_parts_action=?, old_parts_note=?, warranty_note=?,
         discount_amount=? WHERE id=?`,
      [
        data.completed_at || nowStamp(),
        data.old_parts_action || ro.old_parts_action,
        data.old_parts_note ?? ro.old_parts_note,
        data.warranty_note ?? ro.warranty_note,
        Number(data.discount_amount ?? ro.discount_amount),
        data.id
      ]
    );
    syncRoStock(data.id);
    recalcRoTotals(data.id);
    const pay = Number(data.pay_amount || 0);
    if (pay > 0) {
      createVoucher({
        voucher_type: 'customer_receipt',
        customer_id: ro.customer_id,
        repair_order_id: ro.id,
        amount: pay,
        payment_method: data.payment_method || 'Tiền mặt',
        voucher_date: (data.completed_at || today()).slice(0, 10),
        notes: `Thanh toán khi quyết toán lệnh ${ro.code}`
      });
    }
    recalcRoTotals(data.id);
    return getRepairOrder(data.id);
  });
}

export function deleteRepairOrder(id: number) {
  return transaction(() => {
    const paid = scalar(`SELECT COUNT(*) FROM payment_vouchers WHERE repair_order_id = ?`, [id]);
    if (paid > 0) throw new Error('Lệnh sửa chữa đã có phiếu thu tiền, không thể xóa. Hãy chuyển sang trạng thái Hủy.');
    const linked = scalar(`SELECT COUNT(*) FROM stock_transactions WHERE repair_order_id = ?`, [id]);
    if (linked > 0) throw new Error('Lệnh đã có phiếu nhập kho mua nóng liên kết, không thể xóa. Hãy chuyển sang trạng thái Hủy.');
    run(`UPDATE repair_orders SET status='cancelled' WHERE id=?`, [id]);
    syncRoStock(id);
    run('DELETE FROM repair_order_items WHERE repair_order_id = ?', [id]);
    run('DELETE FROM repair_orders WHERE id = ?', [id]);
    return true;
  });
}

// ============================================================
// Stock transactions (Nhập kho / Xuất kho / Trả NCC)
// ============================================================

export function listStockTransactions(filter: any = {}) {
  const where: string[] = [];
  const params: any[] = [];
  if (filter.tx_type && filter.tx_type !== 'all') {
    if (filter.tx_type === 'imports') where.push(`t.tx_type IN ('import_supplier','import_direct_ro')`);
    else {
      where.push('t.tx_type = ?');
      params.push(filter.tx_type);
    }
  }
  if (filter.supplier_id) {
    where.push('t.supplier_id = ?');
    params.push(filter.supplier_id);
  }
  if (filter.fromDate) {
    where.push('t.tx_date >= ?');
    params.push(filter.fromDate);
  }
  if (filter.toDate) {
    where.push('t.tx_date <= ?');
    params.push(filter.toDate);
  }
  if (filter.search) {
    const s = `%${filter.search.trim()}%`;
    where.push(
      `(t.code LIKE ? OR t.supplier_invoice_no LIKE ? OR s.name LIKE ? OR t.notes LIKE ? OR UPPER(REPLACE(REPLACE(REPLACE(COALESCE(v.plate,''),'.',''),'-',''),' ','')) LIKE UPPER(REPLACE(REPLACE(REPLACE(?,'.',''),'-',''),' ','')))`
    );
    params.push(s, s, s, s, s);
  }
  return all<any>(
    `SELECT t.*, s.name AS supplier_name, r.code AS repair_order_code, v.plate AS vehicle_plate,
       (SELECT COUNT(*) FROM stock_transaction_items i WHERE i.transaction_id = t.id) AS item_count
     FROM stock_transactions t
     LEFT JOIN suppliers s ON s.id = t.supplier_id
     LEFT JOIN repair_orders r ON r.id = t.repair_order_id
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY t.tx_date DESC, t.id DESC LIMIT 1000`,
    params
  );
}

export function getStockTransaction(id: number) {
  const tx = get<any>(
    `SELECT t.*, s.name AS supplier_name, s.address AS supplier_address, s.phone AS supplier_phone, s.tax_code AS supplier_tax_code,
       r.code AS repair_order_code, v.plate AS vehicle_plate
     FROM stock_transactions t
     LEFT JOIN suppliers s ON s.id = t.supplier_id
     LEFT JOIN repair_orders r ON r.id = t.repair_order_id
     LEFT JOIN vehicles v ON v.id = r.vehicle_id
     WHERE t.id = ?`,
    [id]
  );
  if (!tx) return null;
  tx.items = all<any>(
    `SELECT i.*, p.unit AS base_unit, p.category FROM stock_transaction_items i
     LEFT JOIN inventory_items p ON p.id = i.part_id WHERE transaction_id = ? ORDER BY i.id`,
    [id]
  );
  return tx;
}

const TX_PREFIX: Record<string, string> = {
  import_supplier: 'PN',
  import_direct_ro: 'PNN',
  return_to_supplier: 'PTH',
  export_retail: 'PX'
};

export function saveStockTransaction(data: any) {
  return transaction(() => {
    const type = data.tx_type;
    if (!TX_PREFIX[type]) throw new Error('Loại phiếu không hợp lệ');
    const items = (data.items || []).filter((i: any) => (i.part_name || '').trim() && Number(i.input_qty) > 0);
    if (!items.length) throw new Error('Phiếu chưa có dòng phụ tùng nào hợp lệ (cần Tên và Số lượng > 0)');
    const isImport = type === 'import_supplier' || type === 'import_direct_ro';
    if ((isImport || type === 'return_to_supplier') && !data.supplier_id) throw new Error('Vui lòng chọn Nhà cung cấp');
    if (type === 'import_direct_ro' && !data.repair_order_id) throw new Error('Vui lòng chọn Lệnh sửa chữa để xuất thẳng');

    if (data.id) {
      // Edit = reverse old and recreate with same code
      const old = get<any>('SELECT * FROM stock_transactions WHERE id = ?', [data.id]);
      if (!old) throw new Error('Không tìm thấy phiếu');
      reverseStockTransaction(data.id, true);
      data.code = old.code;
    }

    const markup = Number(getSetting('profile', {})?.defaultMarkupPercent ?? 25);
    const date = data.tx_date || today();
    const code = data.code || nextCode('stock_transactions', TX_PREFIX[type]);

    let subtotal = 0;
    let vat8 = 0;
    let vat10 = 0;
    let vatOther = 0;
    const computed: any[] = [];
    for (const raw of items) {
      const rate = Number(raw.conversion_rate || 1) || 1;
      const inputQty = Number(raw.input_qty || 0);
      const baseQty = round(inputQty * rate);
      const price = Number(raw.unit_price || 0);
      const vat = Number(raw.vat_rate ?? 8);
      const before = roundMoney(inputQty * price);
      const lineVat = roundMoney((before * vat) / 100);
      subtotal += before;
      if (vat === 8) vat8 += lineVat;
      else if (vat === 10) vat10 += lineVat;
      else vatOther += lineVat;
      computed.push({ ...raw, rate, inputQty, baseQty, price, vat, before, lineVat, total: before + lineVat });
    }
    const discount = Number(data.discount_amount || 0);
    const total = roundMoney(subtotal + vat8 + vat10 + vatOther - discount);
    const paid = Math.min(Number(data.paid_amount || 0), total);

    const res = run(
      `INSERT INTO stock_transactions(code, tx_type, supplier_id, supplier_invoice_no, repair_order_id, tx_date, subtotal_before_tax,
         vat_8_amount, vat_10_amount, discount_amount, total_amount, paid_amount, debt_amount, notes)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        code,
        type,
        data.supplier_id || null,
        data.supplier_invoice_no || '',
        type === 'import_direct_ro' ? data.repair_order_id : null,
        date,
        roundMoney(subtotal),
        roundMoney(vat8),
        roundMoney(vat10),
        discount,
        total,
        isImport ? paid : 0,
        isImport ? total - paid : 0,
        data.notes || ''
      ]
    );
    const txId = res.lastId;
    // Discount ratio spread into unit cost
    const discRatio = subtotal > 0 ? discount / subtotal : 0;

    for (const c of computed) {
      let partId = c.part_id;
      // Auto-create part if new
      if (!partId) {
        const existing =
          (c.part_sku && get<any>('SELECT * FROM inventory_items WHERE UPPER(sku) = UPPER(?)', [c.part_sku])) ||
          get<any>('SELECT * FROM inventory_items WHERE LOWER(name) = LOWER(?)', [c.part_name.trim()]);
        if (existing) partId = existing.id;
        else {
          if (!isImport) throw new Error(`Phụ tùng "${c.part_name}" chưa có trong kho`);
          const baseCost = c.rate > 0 ? c.price / c.rate : c.price;
          const sell = Number(c.new_sell_price || 0) || roundMoney(baseCost * (1 + markup / 100));
          partId = saveInventoryItem({
            sku: c.part_sku || '',
            name: c.part_name,
            unit: c.base_unit || c.input_unit || 'Cái',
            purchase_unit: c.rate > 1 ? c.input_unit : '',
            conversion_rate: c.rate,
            category: c.category || 'Phụ tùng chung',
            sell_price: sell,
            vat_rate: c.vat,
            cost_price: 0
          });
        }
      }
      const part = get<any>('SELECT * FROM inventory_items WHERE id = ?', [partId]);
      const baseUnitCost = c.rate > 0 ? (c.price * (1 - discRatio)) / c.rate : c.price;

      run(
        `INSERT INTO stock_transaction_items(transaction_id, part_id, part_sku, part_name, input_unit, conversion_rate, input_qty, base_qty,
           unit_price, vat_rate, line_before_tax, line_vat, line_total, new_sell_price) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          txId,
          partId,
          part.sku,
          c.part_name.trim(),
          c.input_unit || part.unit,
          c.rate,
          c.inputQty,
          c.baseQty,
          c.price,
          c.vat,
          c.before,
          c.lineVat,
          c.total,
          Number(c.new_sell_price || 0)
        ]
      );

      if (isImport) {
        addStockMove(partId, date, type, txId, code, c.baseQty, baseUnitCost, `Nhập kho ${code}`);
        run('UPDATE inventory_items SET last_purchase_price = ?, vat_rate = ? WHERE id = ?', [round(baseUnitCost), c.vat, partId]);
        if (Number(c.new_sell_price || 0) > 0) {
          run('UPDATE inventory_items SET sell_price = ? WHERE id = ?', [Number(c.new_sell_price), partId]);
        }
        if (c.rate > 1 && c.input_unit && c.input_unit !== part.unit) {
          run(
            `UPDATE inventory_items SET purchase_unit = ?, conversion_rate = ? WHERE id = ? AND (purchase_unit = '' OR purchase_unit IS NULL)`,
            [c.input_unit, c.rate, partId]
          );
        }
      } else if (type === 'return_to_supplier') {
        addStockMove(partId, date, type, txId, code, -c.baseQty, baseUnitCost, `Xuất trả NCC ${code}`, false);
      } else if (type === 'export_retail') {
        addStockMove(partId, date, type, txId, code, -c.baseQty, part.cost_price, `Xuất kho ${code}: ${data.notes || ''}`, false);
      }
      rememberVat(c.part_name, c.vat, 'part', c.price);
    }

    // Payment voucher auto-created for paid amount at import
    if (isImport && paid > 0) {
      createVoucher({
        voucher_type: 'supplier_payment',
        supplier_id: data.supplier_id,
        stock_tx_id: txId,
        amount: paid,
        payment_method: data.payment_method || 'Tiền mặt',
        voucher_date: date,
        reference_no: data.supplier_invoice_no || '',
        notes: `Thanh toán ngay khi nhập kho ${code}`
      });
    }

    // Direct-to-RO: push lines into repair order
    if (type === 'import_direct_ro') {
      const ro = getRepairOrder(data.repair_order_id);
      if (!ro) throw new Error('Không tìm thấy lệnh sửa chữa');
      if (ro.status === 'completed' || ro.status === 'cancelled') {
        throw new Error('Lệnh sửa chữa đã hoàn tất/hủy, không thể thêm phụ tùng nhập nóng');
      }
      const txItems = all<any>('SELECT * FROM stock_transaction_items WHERE transaction_id = ?', [txId]);
      const newItems = [...ro.items];
      for (const ti of txItems) {
        const part = get<any>('SELECT * FROM inventory_items WHERE id = ?', [ti.part_id]);
        newItems.push({
          item_type: 'part',
          part_id: ti.part_id,
          part_sku: part.sku,
          name: part.name,
          unit: part.unit,
          qty: ti.base_qty,
          unit_price: Number(ti.new_sell_price || 0) || part.sell_price,
          discount_pct: 0,
          vat_rate: ti.vat_rate,
          commission_type: 'percent',
          commission_value: 0,
          warranty: ''
        });
      }
      saveRepairOrder({ ...ro, items: newItems });
    }

    return txId;
  });
}

function reverseStockTransaction(id: number, forEdit = false) {
  const tx = get<any>('SELECT * FROM stock_transactions WHERE id = ?', [id]);
  if (!tx) throw new Error('Không tìm thấy phiếu');
  if (tx.tx_type === 'import_direct_ro' && !forEdit) {
    const ro = get<any>('SELECT status FROM repair_orders WHERE id = ?', [tx.repair_order_id]);
    if (ro && ro.status === 'completed') throw new Error('Lệnh sửa chữa liên kết đã quyết toán, không thể xóa phiếu nhập nóng này.');
  }
  if (forEdit && tx.tx_type === 'import_direct_ro') {
    throw new Error('Phiếu nhập nóng (xuất thẳng cho xe) không sửa được. Hãy xóa phiếu và tạo lại.');
  }
  const items = all<any>('SELECT * FROM stock_transaction_items WHERE transaction_id = ?', [id]);
  const isImport = tx.tx_type === 'import_supplier' || tx.tx_type === 'import_direct_ro';
  // Remove its moves and restore stock quantities
  for (const it of items) {
    if (!it.part_id) continue;
    const sign = isImport ? -1 : 1;
    const part = get<any>('SELECT stock_qty FROM inventory_items WHERE id = ?', [it.part_id]);
    if (part) run('UPDATE inventory_items SET stock_qty = ? WHERE id = ?', [round(part.stock_qty + sign * it.base_qty), it.part_id]);
  }
  run('DELETE FROM stock_moves WHERE ref_id = ? AND ref_type = ?', [id, tx.tx_type]);
  run('DELETE FROM payment_vouchers WHERE stock_tx_id = ?', [id]);
  if (tx.tx_type === 'import_direct_ro' && tx.repair_order_id) {
    // remove pushed lines (match by part_id & qty) and return stock deduction
    const ro = get<any>('SELECT * FROM repair_orders WHERE id = ?', [tx.repair_order_id]);
    if (ro) {
      for (const it of items) {
        const line = get<any>(
          `SELECT * FROM repair_order_items WHERE repair_order_id = ? AND part_id = ? AND ABS(qty - ?) < 0.0001 ORDER BY id DESC LIMIT 1`,
          [ro.id, it.part_id, it.base_qty]
        );
        if (line) {
          if (Number(line.deducted_qty) > 0) {
            addStockMove(
              line.part_id,
              today(),
              'return_from_ro',
              ro.id,
              ro.code,
              line.deducted_qty,
              line.cost_price,
              `Hoàn kho do hủy phiếu nhập nóng ${tx.code}`,
              false
            );
          }
          run('DELETE FROM repair_order_items WHERE id = ?', [line.id]);
        }
      }
      recalcRoTotals(ro.id);
    }
  }
  run('DELETE FROM stock_transaction_items WHERE transaction_id = ?', [id]);
  run('DELETE FROM stock_transactions WHERE id = ?', [id]);
}

export function deleteStockTransaction(id: number) {
  return transaction(() => {
    reverseStockTransaction(id);
    return true;
  });
}

// ============================================================
// Stock audit (Kiểm kê)
// ============================================================

export function listStockAudits() {
  return all<any>(
    `SELECT a.*, (SELECT COUNT(*) FROM stock_audit_items i WHERE i.audit_id = a.id) AS item_count,
       (SELECT COUNT(*) FROM stock_audit_items i WHERE i.audit_id = a.id AND i.actual_qty IS NOT NULL AND ABS(i.diff_qty) > 0.0001) AS diff_count
     FROM stock_audits a ORDER BY a.id DESC`
  );
}

export function createStockAudit(data: any) {
  return transaction(() => {
    const code = nextCode('stock_audits', 'KK');
    const { lastId } = run(
      `INSERT INTO stock_audits(code, audit_date, scope_category, status, auditor_name, notes) VALUES(?,?,?,?,?,?)`,
      [code, data.audit_date || today(), data.scope_category || '', 'draft', data.auditor_name || '', data.notes || '']
    );
    const parts = listInventory('', data.scope_category || '');
    for (const p of parts) {
      run(
        `INSERT INTO stock_audit_items(audit_id, part_id, system_qty, on_ro_qty, actual_qty, diff_qty, diff_value, cost_price)
         VALUES(?,?,?,?,NULL,0,0,?)`,
        [lastId, p.id, p.stock_qty, p.on_ro_qty, p.cost_price]
      );
    }
    return lastId;
  });
}

export function getStockAudit(id: number) {
  const audit = get<any>('SELECT * FROM stock_audits WHERE id = ?', [id]);
  if (!audit) return null;
  audit.items = all<any>(
    `SELECT i.*, p.sku AS part_sku, p.barcode, p.name AS part_name, p.category, p.location, p.unit
     FROM stock_audit_items i JOIN inventory_items p ON p.id = i.part_id
     WHERE i.audit_id = ? ORDER BY p.category, p.location, p.name`,
    [id]
  );
  return audit;
}

export function saveStockAuditCounts(id: number, items: any[], meta: any = {}) {
  return transaction(() => {
    const audit = get<any>('SELECT * FROM stock_audits WHERE id = ?', [id]);
    if (!audit) throw new Error('Không tìm thấy phiếu kiểm kê');
    if (audit.status === 'balanced') throw new Error('Phiếu kiểm kê đã cân bằng kho, không thể sửa');
    let total = 0;
    for (const it of items) {
      const row = get<any>('SELECT * FROM stock_audit_items WHERE id = ? AND audit_id = ?', [it.id, id]);
      if (!row) continue;
      const actual = it.actual_qty === null || it.actual_qty === '' || it.actual_qty === undefined ? null : Number(it.actual_qty);
      const diff = actual === null ? 0 : round(actual - row.system_qty);
      const value = roundMoney(diff * row.cost_price);
      total += value;
      run('UPDATE stock_audit_items SET actual_qty = ?, diff_qty = ?, diff_value = ?, reason = ? WHERE id = ?', [
        actual,
        diff,
        value,
        it.reason || '',
        it.id
      ]);
    }
    run('UPDATE stock_audits SET total_diff_value = ?, auditor_name = ?, notes = ? WHERE id = ?', [
      total,
      meta.auditor_name ?? audit.auditor_name,
      meta.notes ?? audit.notes,
      id
    ]);
    return true;
  });
}

export function balanceStockAudit(id: number) {
  return transaction(() => {
    const audit = getStockAudit(id);
    if (!audit) throw new Error('Không tìm thấy phiếu kiểm kê');
    if (audit.status === 'balanced') throw new Error('Phiếu đã được cân bằng trước đó');
    const date = today();
    for (const it of audit.items) {
      if (it.actual_qty === null || it.actual_qty === undefined) continue;
      // Re-read current stock in case of movements after snapshot
      const part = get<any>('SELECT stock_qty, cost_price FROM inventory_items WHERE id = ?', [it.part_id]);
      const movedSince = round(part.stock_qty - it.system_qty);
      const target = round(Number(it.actual_qty) + movedSince);
      const delta = round(target - part.stock_qty);
      if (Math.abs(delta) > 0.0001) {
        addStockMove(
          it.part_id,
          date,
          'audit_adjust',
          id,
          audit.code,
          delta,
          part.cost_price,
          `Điều chỉnh sau kiểm kê ${audit.code}${it.reason ? ' - ' + it.reason : ''}`,
          false
        );
      }
    }
    run(`UPDATE stock_audits SET status = 'balanced', balanced_at = ? WHERE id = ?`, [nowStamp(), id]);
    return true;
  });
}

export function deleteStockAudit(id: number) {
  const a = get<any>('SELECT status FROM stock_audits WHERE id = ?', [id]);
  if (a?.status === 'balanced') throw new Error('Phiếu đã cân bằng kho, không thể xóa');
  run('DELETE FROM stock_audit_items WHERE audit_id = ?', [id]);
  run('DELETE FROM stock_audits WHERE id = ?', [id]);
  return true;
}

// ============================================================
// Payment vouchers & Debt ledger
// ============================================================

export function createVoucher(data: any) {
  const amount = Number(data.amount || 0);
  if (amount <= 0) throw new Error('Số tiền phải lớn hơn 0');
  const prefix = data.voucher_type === 'customer_receipt' ? 'PT' : 'PC';
  const code = nextCode('payment_vouchers', prefix);
  const { lastId } = run(
    `INSERT INTO payment_vouchers(code, voucher_type, customer_id, supplier_id, repair_order_id, stock_tx_id, amount, payment_method,
       voucher_date, reference_no, notes) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    [
      code,
      data.voucher_type,
      data.customer_id || null,
      data.supplier_id || null,
      data.repair_order_id || null,
      data.stock_tx_id || null,
      amount,
      data.payment_method || 'Tiền mặt',
      data.voucher_date || today(),
      data.reference_no || '',
      data.notes || ''
    ]
  );
  return lastId;
}

/** Customer receipt that can be allocated across several unpaid ROs (oldest first) */
export function receiveCustomerPayment(data: any) {
  return transaction(() => {
    let remaining = Number(data.amount || 0);
    if (remaining <= 0) throw new Error('Số tiền phải lớn hơn 0');
    const ids: number[] = [];
    const roIds: number[] = data.repair_order_ids || [];
    const ros = roIds.length
      ? all<any>(
          `SELECT * FROM repair_orders WHERE id IN (${roIds.map(() => '?').join(',')}) AND status='completed' ORDER BY completed_at`,
          roIds
        )
      : data.auto_allocate
      ? all<any>(
          `SELECT * FROM repair_orders WHERE customer_id = ? AND status='completed' AND debt_amount > 0 ORDER BY completed_at`,
          [data.customer_id]
        )
      : [];
    for (const ro of ros) {
      if (remaining <= 0) break;
      const pay = Math.min(remaining, Number(ro.debt_amount));
      if (pay <= 0) continue;
      ids.push(
        createVoucher({
          ...data,
          voucher_type: 'customer_receipt',
          repair_order_id: ro.id,
          amount: pay,
          notes: data.notes || `Thu nợ lệnh ${ro.code}`
        })
      );
      remaining -= pay;
      recalcRoTotals(ro.id);
    }
    if (remaining > 0) {
      ids.push(createVoucher({ ...data, voucher_type: 'customer_receipt', repair_order_id: null, amount: remaining }));
    }
    return ids;
  });
}

export function listVouchers(filter: any = {}) {
  const where: string[] = [];
  const params: any[] = [];
  if (filter.voucher_type) {
    where.push('v.voucher_type = ?');
    params.push(filter.voucher_type);
  }
  if (filter.customer_id) {
    where.push('v.customer_id = ?');
    params.push(filter.customer_id);
  }
  if (filter.supplier_id) {
    where.push('v.supplier_id = ?');
    params.push(filter.supplier_id);
  }
  if (filter.fromDate) {
    where.push('v.voucher_date >= ?');
    params.push(filter.fromDate);
  }
  if (filter.toDate) {
    where.push('v.voucher_date <= ?');
    params.push(filter.toDate);
  }
  return all<any>(
    `SELECT v.*, c.name AS customer_name, s.name AS supplier_name, r.code AS repair_order_code, t.code AS stock_tx_code
     FROM payment_vouchers v
     LEFT JOIN customers c ON c.id = v.customer_id
     LEFT JOIN suppliers s ON s.id = v.supplier_id
     LEFT JOIN repair_orders r ON r.id = v.repair_order_id
     LEFT JOIN stock_transactions t ON t.id = v.stock_tx_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY v.voucher_date DESC, v.id DESC LIMIT 1000`,
    params
  );
}

export function deleteVoucher(id: number) {
  return transaction(() => {
    const v = get<any>('SELECT * FROM payment_vouchers WHERE id = ?', [id]);
    if (!v) return true;
    run('DELETE FROM payment_vouchers WHERE id = ?', [id]);
    if (v.repair_order_id) recalcRoTotals(v.repair_order_id);
    if (v.stock_tx_id) {
      const paid = scalar('SELECT COALESCE(SUM(amount),0) FROM payment_vouchers WHERE stock_tx_id = ?', [v.stock_tx_id]);
      run('UPDATE stock_transactions SET paid_amount = ?, debt_amount = total_amount - ? WHERE id = ?', [paid, paid, v.stock_tx_id]);
    }
    return true;
  });
}

function customerLedgerEntries(customerId: number) {
  const entries: any[] = [];
  const ros = all<any>(
    `SELECT r.*, v.plate FROM repair_orders r JOIN vehicles v ON v.id = r.vehicle_id
     WHERE r.customer_id = ? AND r.status = 'completed'`,
    [customerId]
  );
  for (const r of ros) {
    entries.push({
      date: (r.completed_at || r.received_at || '').slice(0, 10),
      code: r.code,
      type_label: 'Quyết toán sửa chữa',
      plate: r.plate,
      description: `Sửa chữa xe ${r.plate}${r.customer_request ? ' - ' + r.customer_request.slice(0, 80) : ''}`,
      increase: r.total_amount,
      decrease: 0,
      ref_id: r.id
    });
  }
  const vs = all<any>(
    `SELECT v.*, r.code AS ro_code, ve.plate FROM payment_vouchers v
     LEFT JOIN repair_orders r ON r.id = v.repair_order_id
     LEFT JOIN vehicles ve ON ve.id = r.vehicle_id
     WHERE v.customer_id = ? AND v.voucher_type = 'customer_receipt'`,
    [customerId]
  );
  for (const v of vs) {
    entries.push({
      date: v.voucher_date,
      code: v.code,
      type_label: 'Thanh toán',
      plate: v.plate || '',
      description: `${v.payment_method}${v.ro_code ? ' - TT lệnh ' + v.ro_code : ''}${v.notes ? ' - ' + v.notes : ''}`,
      increase: 0,
      decrease: v.amount
    });
  }
  return entries;
}

function supplierLedgerEntries(supplierId: number) {
  const entries: any[] = [];
  const txs = all<any>(
    `SELECT * FROM stock_transactions WHERE supplier_id = ? AND tx_type IN ('import_supplier','import_direct_ro','return_to_supplier')`,
    [supplierId]
  );
  for (const t of txs) {
    const isReturn = t.tx_type === 'return_to_supplier';
    entries.push({
      date: t.tx_date,
      code: t.code,
      type_label: isReturn ? 'Trả hàng NCC' : t.tx_type === 'import_direct_ro' ? 'Nhập nóng cho xe' : 'Nhập kho',
      description: `${isReturn ? 'Xuất trả hàng' : 'Nhập hàng'}${t.supplier_invoice_no ? ' - HĐ/Phiếu số ' + t.supplier_invoice_no : ''}${
        t.notes ? ' - ' + t.notes : ''
      }`,
      increase: isReturn ? 0 : t.total_amount,
      decrease: isReturn ? t.total_amount : 0
    });
  }
  const outs = all<any>(
    `SELECT i.*, r.code AS ro_code, r.completed_at, v.plate FROM repair_order_items i
     JOIN repair_orders r ON r.id = i.repair_order_id JOIN vehicles v ON v.id = r.vehicle_id
     WHERE i.item_type = 'outsource' AND i.outsource_supplier_id = ? AND r.status = 'completed'`,
    [supplierId]
  );
  for (const o of outs) {
    entries.push({
      date: (o.completed_at || '').slice(0, 10),
      code: o.ro_code,
      type_label: 'Gia công ngoài',
      plate: o.plate,
      description: `Gia công: ${o.name} (SL ${o.qty}) - xe ${o.plate}`,
      increase: roundMoney(o.cost_price * o.qty),
      decrease: 0
    });
  }
  const vs = all<any>(
    `SELECT v.*, t.code AS tx_code FROM payment_vouchers v LEFT JOIN stock_transactions t ON t.id = v.stock_tx_id
     WHERE v.supplier_id = ? AND v.voucher_type = 'supplier_payment'`,
    [supplierId]
  );
  for (const v of vs) {
    entries.push({
      date: v.voucher_date,
      code: v.code,
      type_label: 'Thanh toán',
      description: `${v.payment_method}${v.tx_code ? ' - TT phiếu ' + v.tx_code : ''}${v.notes ? ' - ' + v.notes : ''}`,
      increase: 0,
      decrease: v.amount
    });
  }
  return entries;
}

export function getDebtStatement(entityType: 'customer' | 'supplier', id: number, fromDate: string, toDate: string) {
  const entity =
    entityType === 'customer'
      ? get<any>('SELECT * FROM customers WHERE id = ?', [id])
      : get<any>('SELECT * FROM suppliers WHERE id = ?', [id]);
  if (!entity) throw new Error('Không tìm thấy đối tượng');
  const ledger = entityType === 'customer' ? customerLedgerEntries(id) : supplierLedgerEntries(id);
  ledger.sort((a, b) => (a.date === b.date ? (a.increase > 0 ? -1 : 1) : a.date < b.date ? -1 : 1));
  let opening = Number(entity.opening_debt || 0);
  const inRange: any[] = [];
  for (const e of ledger) {
    if (e.date < fromDate) opening += e.increase - e.decrease;
    else if (e.date <= toDate) inRange.push(e);
  }
  let bal = opening;
  let inc = 0;
  let dec = 0;
  for (const e of inRange) {
    bal += e.increase - e.decrease;
    inc += e.increase;
    dec += e.decrease;
    e.balance = roundMoney(bal);
  }
  if (entityType === 'customer') {
    entity.vehicles = all_vehicles(id);
  }
  return {
    entityType,
    entity,
    fromDate,
    toDate,
    openingBalance: roundMoney(opening),
    totalIncrease: roundMoney(inc),
    totalDecrease: roundMoney(dec),
    closingBalance: roundMoney(bal),
    entries: inRange
  };
}

function all_vehicles(customerId: number) {
  return all<any>('SELECT plate, brand, model FROM vehicles WHERE customer_id = ?', [customerId]);
}

export function getDebtSummary(entityType: 'customer' | 'supplier') {
  if (entityType === 'customer') {
    return listCustomers('')
      .filter((c) => Math.abs(c.current_debt) > 0.5)
      .map((c) => {
        const oldest = get<any>(
          `SELECT MIN(completed_at) AS d FROM repair_orders WHERE customer_id = ? AND status='completed' AND debt_amount > 0`,
          [c.id]
        );
        return { ...c, oldest_debt_date: oldest?.d || '' };
      })
      .sort((a, b) => b.current_debt - a.current_debt);
  }
  return listSuppliers('')
    .filter((s) => Math.abs(s.current_debt) > 0.5)
    .sort((a, b) => b.current_debt - a.current_debt);
}

export function getUnpaidRepairOrders(customerId: number) {
  return all<any>(
    `SELECT r.id, r.code, r.completed_at, r.total_amount, r.paid_amount, r.debt_amount, v.plate
     FROM repair_orders r JOIN vehicles v ON v.id = r.vehicle_id
     WHERE r.customer_id = ? AND r.status='completed' AND r.debt_amount > 0.5 ORDER BY r.completed_at`,
    [customerId]
  );
}

// ============================================================
// Dashboard & Reports
// ============================================================

export function getDashboard() {
  const t = today();
  const monthStart = t.slice(0, 8) + '01';
  const revenue = (from: string, to: string) =>
    get<any>(
      `SELECT COALESCE(SUM(total_amount),0) AS total, COALESCE(SUM(gross_profit),0) AS profit, COUNT(*) AS cnt,
         COALESCE(SUM(subtotal_before_tax - discount_amount),0) AS net
       FROM repair_orders WHERE status='completed' AND substr(completed_at,1,10) BETWEEN ? AND ?`,
      [from, to]
    );
  const todayRev = revenue(t, t);
  const monthRev = revenue(monthStart, t);

  const d = new Date();
  const prevMonthEnd = new Date(d.getFullYear(), d.getMonth(), 0);
  const prevStart = `${prevMonthEnd.getFullYear()}-${String(prevMonthEnd.getMonth() + 1).padStart(2, '0')}-01`;
  const prevEnd = `${prevMonthEnd.getFullYear()}-${String(prevMonthEnd.getMonth() + 1).padStart(2, '0')}-${String(
    prevMonthEnd.getDate()
  ).padStart(2, '0')}`;
  const prevRev = revenue(prevStart, prevEnd);

  const statusCounts = all<any>(
    `SELECT status, COUNT(*) AS cnt FROM repair_orders WHERE status NOT IN ('completed','cancelled') GROUP BY status`
  );
  const inWorkshop = statusCounts.reduce((s, r) => s + r.cnt, 0);

  const receivable = getDebtSummary('customer').reduce((s, c) => s + Math.max(c.current_debt, 0), 0);
  const payable = getDebtSummary('supplier').reduce((s, c) => s + Math.max(c.current_debt, 0), 0);

  const lowStock = all<any>(
    `SELECT id, sku, name, unit, stock_qty, min_stock, category FROM inventory_items
     WHERE min_stock > 0 AND stock_qty <= min_stock ORDER BY (stock_qty - min_stock) LIMIT 50`
  );
  const inventoryValue = scalar('SELECT COALESCE(SUM(stock_qty * cost_price),0) FROM inventory_items WHERE stock_qty > 0');

  const overdue = all<any>(
    `SELECT r.id, r.code, r.status, r.promised_at, v.plate, c.name AS customer_name
     FROM repair_orders r JOIN vehicles v ON v.id = r.vehicle_id JOIN customers c ON c.id = r.customer_id
     WHERE r.status NOT IN ('completed','cancelled') AND r.promised_at != '' AND r.promised_at < ?
     ORDER BY r.promised_at LIMIT 20`,
    [nowStamp().slice(0, 16).replace(' ', 'T')]
  );

  // Daily revenue last 30 days
  const daily = all<any>(
    `SELECT substr(completed_at,1,10) AS day, SUM(total_amount) AS revenue, SUM(gross_profit) AS profit, COUNT(*) AS cnt
     FROM repair_orders WHERE status='completed' AND substr(completed_at,1,10) >= date(?, '-29 day')
     GROUP BY day ORDER BY day`,
    [t]
  );
  // Monthly last 12 months
  const monthly = all<any>(
    `SELECT substr(completed_at,1,7) AS month, SUM(total_amount) AS revenue, SUM(gross_profit) AS profit, COUNT(*) AS cnt
     FROM repair_orders WHERE status='completed' AND substr(completed_at,1,10) >= date(?, 'start of month', '-11 month')
     GROUP BY month ORDER BY month`,
    [t]
  );
  // Revenue mix this month
  const mix = all<any>(
    `SELECT i.item_type, SUM(i.line_before_tax) AS amount, SUM(i.cost_price * i.qty) AS cost
     FROM repair_order_items i JOIN repair_orders r ON r.id = i.repair_order_id
     WHERE r.status='completed' AND substr(r.completed_at,1,10) BETWEEN ? AND ?
     GROUP BY i.item_type`,
    [monthStart, t]
  );
  const topParts = all<any>(
    `SELECT i.name, i.unit, SUM(i.qty) AS qty, SUM(i.line_before_tax) AS amount
     FROM repair_order_items i JOIN repair_orders r ON r.id = i.repair_order_id
     WHERE r.status='completed' AND i.item_type='part' AND substr(r.completed_at,1,10) BETWEEN ? AND ?
     GROUP BY i.name, i.unit ORDER BY amount DESC LIMIT 8`,
    [monthStart, t]
  );
  const topTechs = all<any>(
    `SELECT t.name, COUNT(DISTINCT r.id) AS ro_count, SUM(i.line_before_tax) AS labor, SUM(i.commission_amount) AS commission
     FROM repair_order_items i JOIN repair_orders r ON r.id = i.repair_order_id JOIN technicians t ON t.id = i.technician_id
     WHERE r.status='completed' AND substr(r.completed_at,1,10) BETWEEN ? AND ?
     GROUP BY t.id ORDER BY labor DESC LIMIT 8`,
    [monthStart, t]
  );
  const workshopVehicles = all<any>(
    `SELECT r.id, r.code, r.status, r.received_at, r.promised_at, r.total_amount, r.customer_request, r.odo_in,
       v.plate, v.brand, v.model, c.name AS customer_name, c.phone AS customer_phone, t.name AS lead_tech_name
     FROM repair_orders r
     JOIN vehicles v ON v.id = r.vehicle_id
     JOIN customers c ON c.id = r.customer_id
     LEFT JOIN technicians t ON t.id = r.lead_tech_id
     WHERE r.status NOT IN ('completed','cancelled')
     ORDER BY r.received_at ASC, r.id ASC`
  );
  const recentOrders = all<any>(
    `SELECT r.id, r.code, r.status, r.received_at, r.completed_at, r.promised_at, r.total_amount, v.plate, v.brand, v.model, c.name AS customer_name
     FROM repair_orders r JOIN vehicles v ON v.id = r.vehicle_id JOIN customers c ON c.id = r.customer_id
     ORDER BY r.id DESC LIMIT 8`
  );
  const collectedMonth = scalar(
    `SELECT COALESCE(SUM(amount),0) FROM payment_vouchers WHERE voucher_type='customer_receipt' AND voucher_date BETWEEN ? AND ?`,
    [monthStart, t]
  );
  const paidSupplierMonth = scalar(
    `SELECT COALESCE(SUM(amount),0) FROM payment_vouchers WHERE voucher_type='supplier_payment' AND voucher_date BETWEEN ? AND ?`,
    [monthStart, t]
  );
  const newCustomersMonth = scalar(`SELECT COUNT(*) FROM customers WHERE substr(created_at,1,10) BETWEEN ? AND ?`, [monthStart, t]);

  return {
    today: t,
    todayRevenue: todayRev,
    monthRevenue: monthRev,
    prevMonthRevenue: prevRev,
    statusCounts,
    inWorkshop,
    receivable: roundMoney(receivable),
    payable: roundMoney(payable),
    lowStock,
    inventoryValue: roundMoney(inventoryValue),
    overdue,
    daily,
    monthly,
    mix,
    topParts,
    topTechs,
    workshopVehicles,
    recentOrders,
    collectedMonth,
    paidSupplierMonth,
    newCustomersMonth
  };
}

export function getRevenueReport(fromDate: string, toDate: string) {
  const rows = all<any>(
    `SELECT r.id, r.code, r.received_at, r.completed_at, r.subtotal_before_tax, r.discount_amount, r.vat_8_amount, r.vat_10_amount, r.other_vat_amount,
       r.total_amount, r.paid_amount, r.debt_amount, r.total_parts_cost, r.total_outsource_cost, r.total_tech_commission, r.gross_profit,
       v.plate, c.name AS customer_name,
       COALESCE((SELECT SUM(line_before_tax) FROM repair_order_items i WHERE i.repair_order_id = r.id AND i.item_type='part'),0) AS parts_revenue,
       COALESCE((SELECT SUM(line_before_tax) FROM repair_order_items i WHERE i.repair_order_id = r.id AND i.item_type='labor'),0) AS labor_revenue,
       COALESCE((SELECT SUM(line_before_tax) FROM repair_order_items i WHERE i.repair_order_id = r.id AND i.item_type='outsource'),0) AS outsource_revenue
     FROM repair_orders r JOIN vehicles v ON v.id = r.vehicle_id JOIN customers c ON c.id = r.customer_id
     WHERE r.status='completed' AND substr(r.completed_at,1,10) BETWEEN ? AND ?
     ORDER BY r.completed_at`,
    [fromDate, toDate]
  );
  const totals = rows.reduce(
    (acc, r) => {
      for (const k of [
        'subtotal_before_tax',
        'discount_amount',
        'vat_8_amount',
        'vat_10_amount',
        'other_vat_amount',
        'total_amount',
        'paid_amount',
        'debt_amount',
        'total_parts_cost',
        'total_outsource_cost',
        'total_tech_commission',
        'gross_profit',
        'parts_revenue',
        'labor_revenue',
        'outsource_revenue'
      ]) {
        acc[k] = (acc[k] || 0) + Number(r[k] || 0);
      }
      return acc;
    },
    {} as Record<string, number>
  );
  return { fromDate, toDate, rows, totals, count: rows.length };
}

export function getProgressBoard() {
  return all<any>(
    `SELECT r.id, r.code, r.status, r.received_at, r.promised_at, r.total_amount, r.customer_request, r.odo_in,
       v.plate, v.brand, v.model, c.name AS customer_name, c.phone AS customer_phone, t.name AS lead_tech_name
     FROM repair_orders r JOIN vehicles v ON v.id = r.vehicle_id JOIN customers c ON c.id = r.customer_id
     LEFT JOIN technicians t ON t.id = r.lead_tech_id
     WHERE r.status NOT IN ('cancelled') AND (r.status != 'completed' OR substr(r.completed_at,1,10) >= date('now','localtime','-3 day'))
     ORDER BY r.promised_at = '', r.promised_at, r.id`
  );
}

/**
 * Xóa sạch dữ liệu Demo / Làm mới dữ liệu để đưa vào vận hành thực tế
 * (Tự động tạo bản sao lưu dự phòng trước khi xóa và giữ nguyên 100% Hồ sơ Gara + Mẫu phiếu in)
 */
export function resetBusinessData(opts: { keepCatalogs?: boolean; keepLaborCatalog?: boolean } = {}) {
  let backupPath = '';
  try {
    persistSync();
    const dbFile = getDbPath();
    if (dbFile && fs.existsSync(dbFile)) {
      const dir = path.join(path.dirname(dbFile), 'TuDongSaoLuu');
      fs.mkdirSync(dir, { recursive: true });
      backupPath = path.join(dir, `garapro_truoc_xoa_demo_${Date.now()}.db`);
      fs.copyFileSync(dbFile, backupPath);
    }
  } catch {
    /* ignore backup error in temp/test env */
  }

  transaction(() => {
    // 1. Luôn xóa toàn bộ giao dịch phát sinh, công nợ, lệnh SC, phiếu kho, kiểm kê, khách hàng & xe mẫu
    run('DELETE FROM payment_vouchers');
    run('DELETE FROM repair_order_items');
    run('DELETE FROM repair_orders');
    run('DELETE FROM stock_audit_items');
    run('DELETE FROM stock_audits');
    run('DELETE FROM stock_transaction_items');
    run('DELETE FROM stock_transactions');
    run('DELETE FROM stock_moves');
    run('DELETE FROM vehicles');
    run('DELETE FROM customers');

    // 2. Danh mục Phụ tùng, NCC, Thợ
    if (opts.keepCatalogs) {
      run('UPDATE inventory_items SET stock_qty = 0');
      run('UPDATE suppliers SET opening_debt = 0');
    } else {
      run('DELETE FROM inventory_items');
      run('DELETE FROM suppliers');
      run('DELETE FROM technicians');
      run('DELETE FROM item_vat_memory');
    }

    // 3. Bảng giá Nhân công
    if (!opts.keepLaborCatalog) {
      run('DELETE FROM labor_services');
    }

    // Reset bộ đếm ID tự tăng cho các bảng đã xóa trắng
    try {
      const wipedTables = [
        'payment_vouchers',
        'repair_order_items',
        'repair_orders',
        'stock_audit_items',
        'stock_audits',
        'stock_transaction_items',
        'stock_transactions',
        'stock_moves',
        'vehicles',
        'customers',
        ...(!opts.keepCatalogs ? ['inventory_items', 'suppliers', 'technicians'] : []),
        ...(!opts.keepLaborCatalog ? ['labor_services'] : [])
      ];
      run(`DELETE FROM sqlite_sequence WHERE name IN (${wipedTables.map(() => '?').join(',')})`, wipedTables);
    } catch {
      /* sqlite_sequence may not exist yet */
    }

    // Đánh dấu đã khởi tạo để không tự sinh lại dữ liệu demo ở lần mở app tiếp theo
    setSetting('seeded', true);
    setSetting('labor_catalog_seeded', true);
  });

  persistSync();
  return { ok: true, backupPath };
}
