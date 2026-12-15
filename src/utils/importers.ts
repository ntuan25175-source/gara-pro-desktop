import * as XLSX from 'xlsx';
import { parseVnNumber } from '../components/ui';

export interface ParsedImportLine {
  part_sku: string;
  part_name: string;
  input_unit: string;
  input_qty: number;
  unit_price: number;
  vat_rate: number;
  sell_price?: number;
  category?: string;
  location?: string;
  reason?: string;
}

export interface ParsedXmlInvoice {
  invoiceNo: string;
  invoiceDate: string;
  supplierName: string;
  supplierTaxCode: string;
  supplierAddress: string;
  supplierPhone: string;
  items: ParsedImportLine[];
}

function getTagText(parent: Element | Document, tagNames: string[]): string {
  for (const tag of tagNames) {
    const el = parent.getElementsByTagName(tag)[0];
    if (el && el.textContent) {
      return el.textContent.trim();
    }
  }
  return '';
}

export function parseVatString(raw: any, fallback = 8): number {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const s = String(raw).trim().toUpperCase();
  if (s.includes('KCT') || s.includes('KKKNT') || s === '0' || s === '0%') return 0;
  if (s.includes('10')) return 10;
  if (s.includes('8')) return 8;
  if (s.includes('5')) return 5;
  const num = parseFloat(s.replace(/[^0-9.]/g, ''));
  if (!isNaN(num)) {
    if (num > 0 && num < 1) return Math.round(num * 100);
    return num;
  }
  return fallback;
}

/**
 * Đọc file Hóa đơn điện tử (.xml) chuẩn Tổng cục Thuế Việt Nam
 * (Hỗ trợ MISA meInvoice, Viettel SInvoice, VNPT, BKAV, EasyInvoice...)
 */
export function parseVietnameseInvoiceXml(xmlText: string): ParsedXmlInvoice {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  const parserErr = doc.getElementsByTagName('parsererror')[0];
  if (parserErr) {
    throw new Error('File XML không đúng định dạng hóa đơn điện tử.');
  }

  const ttChung = doc.getElementsByTagName('TTChung')[0] || doc;
  const khms = getTagText(ttChung, ['KHMSHDon']);
  const kh = getTagText(ttChung, ['KHHDon']);
  const shd = getTagText(ttChung, ['SHDon', 'SoHoaDon', 'InvoiceNo']);
  const invoiceNo = [khms + kh, shd].filter(Boolean).join('-') || shd;
  const rawDate = getTagText(ttChung, ['NLap', 'NgayLap', 'IssueDate']);
  const invoiceDate = rawDate ? rawDate.slice(0, 10) : new Date().toISOString().slice(0, 10);

  const nBan = doc.getElementsByTagName('NBan')[0] || doc.getElementsByTagName('Seller')[0] || doc;
  const supplierName = getTagText(nBan, ['Ten', 'SellerLegalName', 'TenNBan']);
  const supplierTaxCode = getTagText(nBan, ['MST', 'SellerTaxCode']);
  const supplierAddress = getTagText(nBan, ['DChi', 'SellerAddressLine']);
  const supplierPhone = getTagText(nBan, ['SDThoai', 'SellerPhoneNumber']);

  // Fallback header VAT rate if individual rows omit TSuat
  const tToan = doc.getElementsByTagName('TToan')[0];
  const headerVat = tToan ? parseVatString(getTagText(tToan, ['TSuat', 'LTSuat']), 8) : 8;

  const itemNodes = Array.from(doc.getElementsByTagName('HHDVu'));
  const items: ParsedImportLine[] = [];

  for (const node of itemNodes) {
    const tchat = getTagText(node, ['TChat']);
    // TChat = 4 là dòng ghi chú diễn giải không có số lượng/tiền
    const name = getTagText(node, ['THHDVu', 'TenHang', 'ItemName']);
    if (!name) continue;
    const sku = getTagText(node, ['MHHDVu', 'MaHang', 'ItemCode']);
    const unit = getTagText(node, ['DVTinh', 'DonViTinh', 'UnitName']) || 'Cái';
    const qtyRaw = getTagText(node, ['SLuong', 'Quantity']);
    const priceRaw = getTagText(node, ['DGia', 'UnitPrice']);
    const lineAmountRaw = getTagText(node, ['ThTien', 'Amount']);
    const vatRaw = getTagText(node, ['TSuat', 'LTSuat', 'VatPercentage']);

    const qty = qtyRaw ? Number(qtyRaw.replace(',', '.')) || 0 : lineAmountRaw ? 1 : 0;
    if (tchat === '4' && qty === 0) continue;
    if (qty <= 0) continue;

    const price = priceRaw
      ? Number(priceRaw.replace(',', '.')) || 0
      : lineAmountRaw
      ? Number(lineAmountRaw.replace(',', '.')) || 0
      : 0;

    items.push({
      part_sku: sku,
      part_name: name,
      input_unit: unit,
      input_qty: qty,
      unit_price: price,
      vat_rate: vatRaw ? parseVatString(vatRaw, headerVat) : headerVat
    });
  }

  if (!items.length) {
    throw new Error('Không tìm thấy danh sách hàng hóa (<HHDVu>) trong file XML này.');
  }

  return {
    invoiceNo,
    invoiceDate,
    supplierName,
    supplierTaxCode,
    supplierAddress,
    supplierPhone,
    items
  };
}

// ============================================================
// Smart Excel / CSV & Clipboard Paste Parser
// ============================================================

export interface ColumnMapping {
  skuCol: number;
  nameCol: number;
  unitCol: number;
  qtyCol: number;
  priceCol: number;
  vatCol: number;
  sellPriceCol: number;
  categoryCol: number;
  locationCol: number;
  reasonCol: number;
}

export function readSpreadsheetRows(buffer: ArrayBuffer): { headers: string[]; rows: any[][]; headerRowIndex: number } {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const matrix: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

  // Find the best header row within first 12 rows
  let headerRowIndex = 0;
  let bestScore = -1;
  const keywords = ['tên', 'mã', 'phụ tùng', 'hàng', 'đvt', 'đơn vị', 'sl', 'số lượng', 'đơn giá', 'giá', 'thuế', 'vat', 'thực tế'];
  for (let i = 0; i < Math.min(12, matrix.length); i++) {
    const row = matrix[i] || [];
    let score = 0;
    for (const cell of row) {
      const s = String(cell || '').toLowerCase();
      if (keywords.some((k) => s.includes(k))) score += 2;
      else if (s.trim()) score += 0.3;
    }
    if (score > bestScore) {
      bestScore = score;
      headerRowIndex = i;
    }
  }

  const headers = (matrix[headerRowIndex] || []).map((c, idx) => String(c || '').trim() || `Cột ${idx + 1}`);
  const rows = matrix
    .slice(headerRowIndex + 1)
    .filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
  return { headers, rows, headerRowIndex };
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  const find = (patterns: RegExp[], exclude?: RegExp) => {
    for (const pat of patterns) {
      const idx = headers.findIndex((h) => {
        const s = h.toLowerCase().trim();
        if (exclude && exclude.test(s)) return false;
        return pat.test(s);
      });
      if (idx !== -1) return idx;
    }
    return -1;
  };

  return {
    skuCol: find([/^(mã|ma|sku|part\s*no|code)/i, /(mã hàng|mã pt|mã phụ tùng|mã vt)/i]),
    nameCol: find([/(tên phụ tùng|tên hàng|tên vật tư|nội dung|hạng mục|diễn giải|description|tên)/i], /nhóm|ncc|khách/),
    unitCol: find([/^(đvt|dvt|đơn vị|unit)/i]),
    qtyCol: find([/(thực tế|thực đếm|sl thực|số lượng|so luong|^sl$|qty|tồn đầu)/i]),
    priceCol: find([/(giá nhập|đơn giá|don gia|giá vốn|giá mua|^giá$)/i], /bán|thành tiền/),
    vatCol: find([/(vat|thuế|gtgt|%)/i], /ck|chiết khấu/),
    sellPriceCol: find([/(giá bán|đề xuất)/i]),
    categoryCol: find([/(nhóm|danh mục|loại)/i]),
    locationCol: find([/(vị trí|kệ|kho)/i]),
    reasonCol: find([/(lý do|ghi chú|nguyên nhân)/i])
  };
}

export function applyColumnMapping(rows: any[][], map: ColumnMapping, defaultVat = 8): ParsedImportLine[] {
  const out: ParsedImportLine[] = [];
  for (const r of rows) {
    const name = map.nameCol >= 0 ? String(r[map.nameCol] ?? '').trim() : '';
    const sku = map.skuCol >= 0 ? String(r[map.skuCol] ?? '').trim() : '';
    if (!name && !sku) continue;
    // Skip summary rows like "Tổng cộng"
    if (/^(tổng|cộng|total)/i.test(name) && (!sku || /^(tổng|cộng)/i.test(sku))) continue;
    const qty = map.qtyCol >= 0 ? parseVnNumber(r[map.qtyCol]) : 1;
    const price = map.priceCol >= 0 ? parseVnNumber(r[map.priceCol]) : 0;
    const vatRaw = map.vatCol >= 0 ? r[map.vatCol] : '';
    out.push({
      part_sku: sku,
      part_name: name || sku,
      input_unit: (map.unitCol >= 0 ? String(r[map.unitCol] ?? '').trim() : '') || 'Cái',
      input_qty: qty,
      unit_price: price,
      vat_rate: vatRaw !== '' && vatRaw !== undefined ? parseVatString(vatRaw, defaultVat) : defaultVat,
      sell_price: map.sellPriceCol >= 0 ? parseVnNumber(r[map.sellPriceCol]) : 0,
      category: map.categoryCol >= 0 ? String(r[map.categoryCol] ?? '').trim() : '',
      location: map.locationCol >= 0 ? String(r[map.locationCol] ?? '').trim() : '',
      reason: map.reasonCol >= 0 ? String(r[map.reasonCol] ?? '').trim() : ''
    });
  }
  return out;
}

/**
 * Phân tích bảng dữ liệu Copy-Paste (Ctrl+C -> Ctrl+V) trực tiếp từ Excel / Google Sheets / Zalo
 * Hỗ trợ cả khi người dùng copy kèm dòng tiêu đề hoặc chỉ copy các dòng dữ liệu!
 */
export function parsePastedClipboardText(text: string, defaultVat = 8): ParsedImportLine[] {
  const rawLines = (text || '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');
  if (!rawLines.length) return [];

  const delimiter = rawLines[0].includes('\t') ? '\t' : rawLines[0].includes(';') ? ';' : '\t';
  const matrix = rawLines.map((l) => l.split(delimiter).map((c) => c.trim()));

  // Check if first row looks like a header
  const firstLower = matrix[0].join(' ').toLowerCase();
  const hasHeader = /(tên|mã|đvt|số lượng|sl|đơn giá|vat|thuế)/.test(firstLower);

  if (hasHeader && matrix.length > 1) {
    const mapping = autoDetectColumnMapping(matrix[0]);
    if (mapping.nameCol >= 0 || mapping.skuCol >= 0) {
      return applyColumnMapping(matrix.slice(1), mapping, defaultVat);
    }
  }

  // Heuristic column layout when pasting raw rows without headers:
  // Common formats:
  // 5+ cols: [STT?] [Mã?] [Tên] [ĐVT] [SL] [Đơn giá] [VAT?]
  // 4 cols:  [Tên] [ĐVT] [SL] [Đơn giá]  OR  [Mã] [Tên] [SL] [Đơn giá]
  // 3 cols:  [Tên] [SL] [Đơn giá]
  // 2 cols:  [Mã/Tên] [SL]
  const out: ParsedImportLine[] = [];
  for (const cols of matrix) {
    const c = [...cols];
    // Drop leading STT index column if col0 is small integer and there are >= 4 remaining cols
    if (c.length >= 5 && /^\d{1,3}$/.test(c[0]) && isNaN(Number(c[1]))) {
      c.shift();
    }
    if (c.length >= 5) {
      // [Mã, Tên, ĐVT, SL, Đơn giá, VAT?]
      out.push({
        part_sku: c[0],
        part_name: c[1] || c[0],
        input_unit: c[2] || 'Cái',
        input_qty: parseVnNumber(c[3]) || 1,
        unit_price: parseVnNumber(c[4]),
        vat_rate: c[5] ? parseVatString(c[5], defaultVat) : defaultVat
      });
    } else if (c.length === 4) {
      const thirdIsQty = !isNaN(parseFloat(c[2].replace(',', '.'))) && parseVnNumber(c[2]) > 0;
      if (thirdIsQty) {
        // [Tên, ĐVT, SL, Đơn giá]
        out.push({
          part_sku: '',
          part_name: c[0],
          input_unit: c[1] || 'Cái',
          input_qty: parseVnNumber(c[2]) || 1,
          unit_price: parseVnNumber(c[3]),
          vat_rate: defaultVat
        });
      } else {
        // [Mã, Tên, ĐVT, SL]
        out.push({
          part_sku: c[0],
          part_name: c[1],
          input_unit: c[2] || 'Cái',
          input_qty: parseVnNumber(c[3]) || 1,
          unit_price: 0,
          vat_rate: defaultVat
        });
      }
    } else if (c.length === 3) {
      out.push({
        part_sku: '',
        part_name: c[0],
        input_unit: 'Cái',
        input_qty: parseVnNumber(c[1]) || 1,
        unit_price: parseVnNumber(c[2]),
        vat_rate: defaultVat
      });
    } else if (c.length === 2) {
      out.push({
        part_sku: c[0],
        part_name: c[0],
        input_unit: 'Cái',
        input_qty: parseVnNumber(c[1]) || 1,
        unit_price: 0,
        vat_rate: defaultVat
      });
    }
  }
  return out.filter((i) => i.part_name);
}

// ============================================================
// Smart Excel / Clipboard Parser for Customers & Vehicles (Bulk Add / Edit / Delete)
// ============================================================

export interface ParsedVehicleExcelRow {
  vehicle_id?: number | null;
  plate: string;
  brand: string;
  model: string;
  year: string;
  color: string;
  vin: string;
  engine_no: string;
  last_odo: number;
  notes: string;
  customer_code: string;
  customer_name: string;
  customer_phone: string;
  customer_type: 'individual' | 'company';
  customer_tax_code: string;
  customer_address: string;
  action: 'upsert' | 'delete';
}

function parseVehicleAction(raw: any): 'upsert' | 'delete' {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (s === 'xoa' || s === 'xoa xe' || s === 'delete' || s === 'del' || s === 'remove' || s === 'huy') {
    return 'delete';
  }
  return 'upsert';
}

function parseVehicleMatrix(matrix: any[][]): ParsedVehicleExcelRow[] {
  if (!matrix.length) return [];

  // 1. Detect best header row in first 12 rows
  const headerKeywords = [
    'biển số',
    'bien so',
    'bks',
    'biển kiểm soát',
    'plate',
    'hãng',
    'dòng xe',
    'model',
    'số khung',
    'vin',
    'số máy',
    'odo',
    'tên khách',
    'chủ xe',
    'khách hàng',
    'điện thoại',
    'sđt'
  ];
  let headerIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < Math.min(12, matrix.length); i++) {
    const row = (matrix[i] || []).map((c) => String(c ?? '').trim().toLowerCase());
    let score = 0;
    for (const cell of row) {
      if (!cell) continue;
      if (headerKeywords.some((kw) => cell.includes(kw))) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      headerIdx = i;
    }
  }

  const hasHeader = bestScore >= 1 && headerIdx >= 0;
  const headers = hasHeader ? (matrix[headerIdx] || []).map((c) => String(c ?? '').trim().toLowerCase()) : [];

  const findCol = (patterns: RegExp[], exclude?: RegExp): number => {
    for (const p of patterns) {
      const idx = headers.findIndex((h) => p.test(h) && (!exclude || !exclude.test(h)));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  let idCol = -1;
  let plateCol = -1;
  let brandCol = -1;
  let modelCol = -1;
  let yearCol = -1;
  let colorCol = -1;
  let vinCol = -1;
  let engineCol = -1;
  let odoCol = -1;
  let notesCol = -1;
  let custCodeCol = -1;
  let custNameCol = -1;
  let custPhoneCol = -1;
  let custTypeCol = -1;
  let custTaxCol = -1;
  let custAddrCol = -1;
  let actionCol = -1;

  if (hasHeader) {
    idCol = findCol([/^id\s*xe$/i, /^vehicle[_\s]*id$/i, /^mã\s*id\s*xe$/i]);
    plateCol = findCol([/biển\s*số|bien\s*so|^bks$|biển\s*kiểm\s*soát|plate/i]);
    brandCol = findCol([/hãng|hiệu\s*xe|hang\s*xe|brand|make/i]);
    modelCol = findCol([/dòng\s*xe|dong\s*xe|model|loại\s*xe|tên\s*xe/i], /phân\s*loại\s*kh|loại\s*kh/i);
    yearCol = findCol([/năm|nam\s*sx|đời|doi\s*xe|year/i]);
    colorCol = findCol([/màu|mau\s*son|color/i]);
    vinCol = findCol([/số\s*khung|so\s*khung|\bvin\b/i]);
    engineCol = findCol([/số\s*máy|so\s*may|engine/i]);
    odoCol = findCol([/\bodo\b|số\s*km|so\s*km|\bkm\b|công\s*tơ/i]);
    custCodeCol = findCol([/mã\s*kh|ma\s*kh|customer\s*code/i]);
    custNameCol = findCol([/tên\s*khách|khách\s*hàng|chủ\s*xe|chủ\s*sở\s*hữu|công\s*ty|ten\s*kh|customer|owner/i], /mã\s*kh|loại\s*kh/i);
    custPhoneCol = findCol([/điện\s*thoại|dien\s*thoai|sđt|sdt|phone|mobile|di\s*động/i]);
    custTypeCol = findCol([/loại\s*kh|phân\s*loại\s*kh|nhóm\s*kh/i]);
    custTaxCol = findCol([/mã\s*số\s*thuế|\bmst\b|tax/i]);
    custAddrCol = findCol([/địa\s*chỉ|dia\s*chi|address/i]);
    actionCol = findCol([/thao\s*tác|hành\s*động|trạng\s*thái\s*xử\s*lý|action|^xóa$/i]);
    notesCol = findCol([/ghi\s*chú|ghi\s*chu|note/i]);
  }

  const startRow = hasHeader ? headerIdx + 1 : 0;
  const out: ParsedVehicleExcelRow[] = [];

  for (let r = startRow; r < matrix.length; r++) {
    const row = matrix[r] || [];
    if (row.every((c) => String(c ?? '').trim() === '')) continue;

    if (hasHeader && plateCol >= 0) {
      const plate = String(row[plateCol] ?? '')
        .trim()
        .toUpperCase();
      if (!plate || /^(biển\s*số|bks|ví\s*dụ|vd:)/i.test(plate)) continue;

      const rawType = custTypeCol >= 0 ? String(row[custTypeCol] ?? '').toLowerCase() : '';
      const taxCode = custTaxCol >= 0 ? String(row[custTaxCol] ?? '').trim() : '';
      const custName = custNameCol >= 0 ? String(row[custNameCol] ?? '').trim() : '';
      const isCompany =
        /công\s*ty|doanh\s*nghiệp|company|dn/i.test(rawType) ||
        Boolean(taxCode) ||
        /công\s*ty|cty|tnhh|cổ\s*phần/i.test(custName);

      const rawId = idCol >= 0 ? Number(String(row[idCol] ?? '').trim()) : 0;

      out.push({
        vehicle_id: rawId > 0 ? rawId : null,
        plate,
        brand: brandCol >= 0 ? String(row[brandCol] ?? '').trim() : '',
        model: modelCol >= 0 ? String(row[modelCol] ?? '').trim() : '',
        year: yearCol >= 0 ? String(row[yearCol] ?? '').trim() : '',
        color: colorCol >= 0 ? String(row[colorCol] ?? '').trim() : '',
        vin: vinCol >= 0 ? String(row[vinCol] ?? '').trim().toUpperCase() : '',
        engine_no: engineCol >= 0 ? String(row[engineCol] ?? '').trim().toUpperCase() : '',
        last_odo: odoCol >= 0 ? Math.round(parseVnNumber(row[odoCol])) : 0,
        notes: notesCol >= 0 ? String(row[notesCol] ?? '').trim() : '',
        customer_code: custCodeCol >= 0 ? String(row[custCodeCol] ?? '').trim() : '',
        customer_name: custName,
        customer_phone: custPhoneCol >= 0 ? String(row[custPhoneCol] ?? '').trim() : '',
        customer_type: isCompany ? 'company' : 'individual',
        customer_tax_code: taxCode,
        customer_address: custAddrCol >= 0 ? String(row[custAddrCol] ?? '').trim() : '',
        action: actionCol >= 0 ? parseVehicleAction(row[actionCol]) : 'upsert'
      });
    } else {
      // Headerless paste fallback:
      // Strip leading STT number if present
      const cols = row.map((c) => String(c ?? '').trim());
      if (cols.length >= 3 && /^\d{1,3}$/.test(cols[0]) && /[A-Za-z]/.test(cols[1])) {
        cols.shift();
      }
      const plate = (cols[0] || '').toUpperCase();
      if (!plate) continue;
      if (cols.length <= 3) {
        // [Biển số, Tên khách?, SĐT?]
        out.push({
          vehicle_id: null,
          plate,
          brand: '',
          model: '',
          year: '',
          color: '',
          vin: '',
          engine_no: '',
          last_odo: 0,
          notes: '',
          customer_code: '',
          customer_name: cols[1] || '',
          customer_phone: cols[2] || '',
          customer_type: /công\s*ty|cty|tnhh/i.test(cols[1] || '') ? 'company' : 'individual',
          customer_tax_code: '',
          customer_address: '',
          action: 'upsert'
        });
      } else {
        // [Biển số, Hãng, Dòng xe, Năm?, Màu?, ODO?, Tên khách?, SĐT?]
        out.push({
          vehicle_id: null,
          plate,
          brand: cols[1] || '',
          model: cols[2] || '',
          year: cols[3] || '',
          color: cols[4] || '',
          vin: '',
          engine_no: '',
          last_odo: cols[5] ? Math.round(parseVnNumber(cols[5])) : 0,
          notes: '',
          customer_code: '',
          customer_name: cols[6] || '',
          customer_phone: cols[7] || '',
          customer_type: /công\s*ty|cty|tnhh/i.test(cols[6] || '') ? 'company' : 'individual',
          customer_tax_code: '',
          customer_address: '',
          action: 'upsert'
        });
      }
    }
  }

  return out;
}

export function parseVehicleExcelBuffer(buffer: ArrayBuffer): ParsedVehicleExcelRow[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const matrix: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  return parseVehicleMatrix(matrix);
}

export function parseVehicleClipboardText(text: string): ParsedVehicleExcelRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const matrix = lines.map((l) => (l.includes('\t') ? l.split('\t') : l.split(/\s{2,}|;/)));
  return parseVehicleMatrix(matrix);
}

// ============================================================
// Smart Excel / Clipboard Parser for Labor Services Catalog (Bảng giá Nhân công)
// ============================================================

export interface ParsedLaborExcelRow {
  id?: number | null;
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
  action: 'upsert' | 'delete';
}

function parseLaborMatrix(matrix: any[][], defaultVat = 8): ParsedLaborExcelRow[] {
  if (!matrix.length) return [];

  const kws = ['nhân công', 'công việc', 'dịch vụ', 'hạng mục', 'tên', 'mã', 'đơn giá', 'tiền công', 'đvt', 'nhóm', 'vat', 'bảo hành'];
  let headerIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < Math.min(12, matrix.length); i++) {
    const row = (matrix[i] || []).map((c) => String(c ?? '').trim().toLowerCase());
    let score = 0;
    for (const cell of row) {
      if (cell && kws.some((k) => cell.includes(k))) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      headerIdx = i;
    }
  }

  const hasHeader = bestScore >= 2 && headerIdx >= 0;
  const headers = hasHeader ? (matrix[headerIdx] || []).map((c) => String(c ?? '').trim().toLowerCase()) : [];

  const findCol = (patterns: RegExp[], exclude?: RegExp): number => {
    for (const p of patterns) {
      const idx = headers.findIndex((h) => p.test(h) && (!exclude || !exclude.test(h)));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  let idCol = -1;
  let codeCol = -1;
  let nameCol = -1;
  let catCol = -1;
  let unitCol = -1;
  let priceCol = -1;
  let vatCol = -1;
  let comTypeCol = -1;
  let comValCol = -1;
  let warrantyCol = -1;
  let notesCol = -1;
  let actionCol = -1;

  if (hasHeader) {
    idCol = findCol([/^id$/i, /^id\s*nc$/i]);
    codeCol = findCol([/mã\s*cv|mã\s*nc|mã\s*công|mã\s*dv|^mã$/i]);
    nameCol = findCol([/tên\s*nhân\s*công|tên\s*công\s*việc|tên\s*dịch\s*vụ|hạng\s*mục|nội\s*dung|^tên$/i]);
    catCol = findCol([/nhóm|danh\s*mục|phân\s*loại|bộ\s*phận/i], /loại\s*hh|loại\s*hoa\s*hồng/i);
    unitCol = findCol([/đvt|đơn\s*vị/i]);
    priceCol = findCol([/đơn\s*giá|tiền\s*công|giá\s*công|^giá$/i]);
    vatCol = findCol([/vat|thuế/i]);
    comTypeCol = findCol([/loại\s*hh|hình\s*thức\s*hh|loại\s*hoa\s*hồng/i]);
    comValCol = findCol([/hoa\s*hồng|mức\s*hh|%.*thợ|công\s*thợ/i], /loại/i);
    warrantyCol = findCol([/bảo\s*hành/i]);
    notesCol = findCol([/ghi\s*chú|note/i]);
    actionCol = findCol([/thao\s*tác|hành\s*động|action|^xóa$/i]);
  }

  const startRow = hasHeader ? headerIdx + 1 : 0;
  const out: ParsedLaborExcelRow[] = [];

  for (let r = startRow; r < matrix.length; r++) {
    const row = matrix[r] || [];
    if (row.every((c) => String(c ?? '').trim() === '')) continue;

    if (hasHeader && nameCol >= 0) {
      const name = String(row[nameCol] ?? '').trim();
      const code = codeCol >= 0 ? String(row[codeCol] ?? '').trim().toUpperCase() : '';
      if (!name && !code) continue;
      const rawId = idCol >= 0 ? Number(String(row[idCol] ?? '').trim()) : 0;
      const rawComType = comTypeCol >= 0 ? String(row[comTypeCol] ?? '').toLowerCase() : '';
      const rawComVal = comValCol >= 0 ? parseVnNumber(row[comValCol]) : 0;
      const isFixed = /khoán|vnđ|vnd|tiền|fixed/i.test(rawComType) || rawComVal > 100;

      out.push({
        id: rawId > 0 ? rawId : null,
        code,
        name,
        category: catCol >= 0 ? String(row[catCol] ?? '').trim() || 'Nhân công chung' : 'Nhân công chung',
        unit: unitCol >= 0 ? String(row[unitCol] ?? '').trim() || 'Lần' : 'Lần',
        price: priceCol >= 0 ? parseVnNumber(row[priceCol]) : 0,
        vat_rate: vatCol >= 0 && String(row[vatCol] ?? '').trim() !== '' ? parseVatString(row[vatCol], defaultVat) : defaultVat,
        commission_type: isFixed ? 'fixed' : 'percent',
        commission_value: rawComVal,
        warranty: warrantyCol >= 0 ? String(row[warrantyCol] ?? '').trim() : '',
        notes: notesCol >= 0 ? String(row[notesCol] ?? '').trim() : '',
        action: actionCol >= 0 ? parseVehicleAction(row[actionCol]) : 'upsert'
      });
    } else {
      // Headerless paste: [Mã?, Tên công việc, ĐVT?, Đơn giá, VAT?] or [Tên công việc, Đơn giá]
      const cols = row.map((c) => String(c ?? '').trim());
      if (cols.length >= 3 && /^\d{1,3}$/.test(cols[0])) cols.shift();
      if (cols.length >= 4) {
        out.push({
          id: null,
          code: cols[0].toUpperCase(),
          name: cols[1],
          category: 'Nhân công chung',
          unit: cols[2] || 'Lần',
          price: parseVnNumber(cols[3]),
          vat_rate: cols[4] ? parseVatString(cols[4], defaultVat) : defaultVat,
          commission_type: 'percent',
          commission_value: 0,
          warranty: cols[5] || '',
          notes: '',
          action: 'upsert'
        });
      } else if (cols.length === 3) {
        out.push({
          id: null,
          code: '',
          name: cols[0],
          category: 'Nhân công chung',
          unit: cols[1] || 'Lần',
          price: parseVnNumber(cols[2]),
          vat_rate: defaultVat,
          commission_type: 'percent',
          commission_value: 0,
          warranty: '',
          notes: '',
          action: 'upsert'
        });
      } else if (cols.length === 2) {
        out.push({
          id: null,
          code: '',
          name: cols[0],
          category: 'Nhân công chung',
          unit: 'Lần',
          price: parseVnNumber(cols[1]),
          vat_rate: defaultVat,
          commission_type: 'percent',
          commission_value: 0,
          warranty: '',
          notes: '',
          action: 'upsert'
        });
      }
    }
  }

  return out.filter((x) => x.name || x.code);
}

export function parseLaborExcelBuffer(buffer: ArrayBuffer, defaultVat = 8): ParsedLaborExcelRow[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const matrix: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  return parseLaborMatrix(matrix, defaultVat);
}

export function parseLaborClipboardText(text: string, defaultVat = 8): ParsedLaborExcelRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const matrix = lines.map((l) => (l.includes('\t') ? l.split('\t') : l.split(/\s{2,}|;/)));
  return parseLaborMatrix(matrix, defaultVat);
}
