import * as XLSX from 'xlsx';
import { GarageProfile, PrintDocType, PrintTemplateConfig } from '../types';

// ============================================================
// Types for Parsed Excel Print Template
// ============================================================

export interface ExcelCellStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  bg?: string;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  wrap?: boolean;
  bt?: string;
  br?: string;
  bb?: string;
  bl?: string;
}

export interface ExcelCellSpec {
  v: string;
  s?: ExcelCellStyle;
}

export interface ExcelMergeSpec {
  sr: number;
  sc: number;
  er: number;
  ec: number;
}

export interface ExcelTemplateSpec {
  sheetName: string;
  rowCount: number;
  colCount: number;
  colWidths: number[];
  rowHeights: (number | null)[];
  merges: ExcelMergeSpec[];
  cells: Record<string, ExcelCellSpec>;
}

// ============================================================
// Base64 helpers
// ============================================================

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
}

export function base64ToUint8(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

// ============================================================
// Lightweight ZIP Reader & Writer for OOXML (.xlsx) Style Fidelity
// ============================================================

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildStoredZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32(f.data);
    const size = f.data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    localParts.push(local, f.data);
    centralParts.push(central);
    offset += local.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + 22;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressed as unknown as BufferSource);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
    const res = new Uint8Array(total);
    let p = 0;
    for (const c of chunks) {
      res.set(c, p);
      p += c.length;
    }
    return res;
  }
  // Node.js fallback (for automated E2E tests)
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const zlib = require('zlib');
  return new Uint8Array(zlib.inflateRawSync(Buffer.from(compressed)));
}

async function extractZipTextEntries(buffer: ArrayBuffer, wanted: Set<string>): Promise<Record<string, string>> {
  const bytes = new Uint8Array(buffer);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder('utf-8');
  const out: Record<string, string> = {};

  // Locate End of Central Directory (EOCD)
  let eocdPos = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) return out;

  const entryCount = dv.getUint16(eocdPos + 10, true);
  let cdPos = dv.getUint32(eocdPos + 16, true);

  for (let e = 0; e < entryCount && cdPos + 46 <= bytes.length; e++) {
    if (dv.getUint32(cdPos, true) !== 0x02014b50) break;
    const method = dv.getUint16(cdPos + 10, true);
    const compSize = dv.getUint32(cdPos + 20, true);
    const nameLen = dv.getUint16(cdPos + 28, true);
    const extraLen = dv.getUint16(cdPos + 30, true);
    const commentLen = dv.getUint16(cdPos + 32, true);
    const localOffset = dv.getUint32(cdPos + 42, true);
    const name = dec.decode(bytes.subarray(cdPos + 46, cdPos + 46 + nameLen));
    cdPos += 46 + nameLen + extraLen + commentLen;

    if (!wanted.has(name)) continue;
    if (localOffset + 30 > bytes.length) continue;
    const lNameLen = dv.getUint16(localOffset + 26, true);
    const lExtraLen = dv.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      out[name] = dec.decode(slice);
    } else if (method === 8) {
      const raw = await inflateRawBytes(slice);
      out[name] = dec.decode(raw);
    }
  }
  return out;
}

// ============================================================
// Parse OOXML Styles (xl/styles.xml + xl/worksheets/sheet1.xml)
// ============================================================

const EXCEL_INDEXED_COLORS: Record<number, string> = {
  0: '#000000',
  1: '#FFFFFF',
  2: '#FF0000',
  3: '#00FF00',
  4: '#0000FF',
  5: '#FFFF00',
  6: '#FF00FF',
  7: '#00FFFF',
  8: '#000000',
  9: '#FFFFFF',
  10: '#FF0000',
  12: '#0000FF',
  16: '#800000',
  17: '#008000',
  18: '#000080',
  22: '#C0C0C0',
  23: '#808080',
  64: '#000000'
};

function parseXmlColor(tagXml: string): string | undefined {
  const rgbMatch = /rgb="([0-9A-Fa-f]{6,8})"/i.exec(tagXml);
  if (rgbMatch) {
    const hex = rgbMatch[1];
    return '#' + (hex.length === 8 ? hex.slice(2) : hex);
  }
  const idxMatch = /indexed="(\d+)"/i.exec(tagXml);
  if (idxMatch) {
    const idx = Number(idxMatch[1]);
    return EXCEL_INDEXED_COLORS[idx];
  }
  return undefined;
}

function mapBorderEdge(edgeXml: string): string | undefined {
  const styleMatch = /style="([a-zA-Z]+)"/.exec(edgeXml);
  if (!styleMatch || styleMatch[1] === 'none') return undefined;
  const st = styleMatch[1].toLowerCase();
  const col = parseXmlColor(edgeXml) || '#333333';
  if (st === 'double') return `3px double ${col}`;
  if (st === 'thick') return `2px solid ${col}`;
  if (st === 'medium') return `1.5px solid ${col}`;
  if (st.includes('dash')) return `1px dashed ${col}`;
  if (st.includes('dot') || st === 'hair') return `1px dotted ${col}`;
  return `1px solid ${col}`;
}

function extractOoxmlStyles(stylesXml: string, sheetXml: string): Record<string, ExcelCellStyle> {
  const result: Record<string, ExcelCellStyle> = {};
  if (!stylesXml || !sheetXml) return result;

  // 1. Fonts
  const fontsBlock = /<fonts\b[^>]*>([\s\S]*?)<\/fonts>/i.exec(stylesXml)?.[1] || '';
  const fontItems = Array.from(fontsBlock.matchAll(/<font\b[^>]*>([\s\S]*?)<\/font>/gi)).map((m) => {
    const xml = m[1];
    const bold = /<b\b(?:\s*\/>|\s+val="(?:true|1)")/i.test(xml);
    const italic = /<i\b(?:\s*\/>|\s+val="(?:true|1)")/i.test(xml);
    const underline = /<u\b/i.test(xml);
    const sz = /<sz\b[^>]*val="([\d.]+)"/i.exec(xml);
    const name = /<name\b[^>]*val="([^"]+)"/i.exec(xml);
    const colTag = /<color\b[^>]*\/?>/i.exec(xml)?.[0] || '';
    return {
      bold: bold || undefined,
      italic: italic || undefined,
      underline: underline || undefined,
      fontSize: sz ? Number(sz[1]) : undefined,
      fontFamily: name ? name[1] : undefined,
      color: parseXmlColor(colTag)
    };
  });

  // 2. Fills
  const fillsBlock = /<fills\b[^>]*>([\s\S]*?)<\/fills>/i.exec(stylesXml)?.[1] || '';
  const fillItems = Array.from(fillsBlock.matchAll(/<fill\b[^>]*>([\s\S]*?)<\/fill>/gi)).map((m) => {
    const xml = m[1];
    if (!/patternType="solid"/i.test(xml)) return undefined;
    const fgTag = /<fgColor\b[^>]*\/?>/i.exec(xml)?.[0] || '';
    const col = parseXmlColor(fgTag);
    return col && col.toUpperCase() !== '#FFFFFF' ? col : undefined;
  });

  // 3. Borders
  const bordersBlock = /<borders\b[^>]*>([\s\S]*?)<\/borders>/i.exec(stylesXml)?.[1] || '';
  const borderItems = Array.from(bordersBlock.matchAll(/<border\b[^>]*>([\s\S]*?)<\/border>/gi)).map((m) => {
    const xml = m[1];
    const side = (tag: string) => {
      const hit = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>|<${tag}\\b[^>]*\\/>`, 'i').exec(xml)?.[0] || '';
      return hit ? mapBorderEdge(hit) : undefined;
    };
    return {
      bl: side('left'),
      br: side('right'),
      bt: side('top'),
      bb: side('bottom')
    };
  });

  // 4. cellXfs
  const xfsBlock = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/i.exec(stylesXml)?.[1] || '';
  const xfStyles: ExcelCellStyle[] = Array.from(xfsBlock.matchAll(/<xf\b([^>]*)(?:\/>|>([\s\S]*?)<\/xf>)/gi)).map((m) => {
    const attrs = m[1] || '';
    const inner = m[2] || '';
    const fontId = Number(/fontId="(\d+)"/.exec(attrs)?.[1] ?? -1);
    const fillId = Number(/fillId="(\d+)"/.exec(attrs)?.[1] ?? -1);
    const borderId = Number(/borderId="(\d+)"/.exec(attrs)?.[1] ?? -1);
    const alignTag = /<alignment\b[^>]*\/?>/i.exec(inner)?.[0] || '';
    const hAlign = /horizontal="(left|center|right)"/i.exec(alignTag)?.[1]?.toLowerCase() as
      | 'left'
      | 'center'
      | 'right'
      | undefined;
    const vRaw = /vertical="(top|center|bottom)"/i.exec(alignTag)?.[1]?.toLowerCase();
    const vAlign: 'top' | 'middle' | 'bottom' | undefined =
      vRaw === 'center' ? 'middle' : (vRaw as 'top' | 'bottom' | undefined);
    const wrap = /wrapText="(?:1|true)"/i.test(alignTag) ? true : undefined;

    const f = fontId >= 0 ? fontItems[fontId] || {} : {};
    const bg = fillId >= 0 ? fillItems[fillId] : undefined;
    const bd = borderId >= 0 ? borderItems[borderId] || {} : {};

    return {
      ...f,
      ...(bg ? { bg } : {}),
      ...bd,
      ...(hAlign ? { align: hAlign } : {}),
      ...(vAlign ? { valign: vAlign } : {}),
      ...(wrap ? { wrap } : {})
    };
  });

  // 5. Map cell coordinates in sheet1.xml -> xf index
  for (const cm of sheetXml.matchAll(/<c\b([^>]*)>/gi)) {
    const attrs = cm[1];
    const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
    const sIdx = /\bs="(\d+)"/.exec(attrs)?.[1];
    if (ref && sIdx !== undefined) {
      const st = xfStyles[Number(sIdx)];
      if (st && Object.keys(st).length > 0) {
        result[ref] = st;
      }
    }
  }
  return result;
}

// ============================================================
// Parse Uploaded Excel (.xlsx / .xls) into ExcelTemplateSpec
// ============================================================

export async function parseExcelTemplateBuffer(buffer: ArrayBuffer): Promise<ExcelTemplateSpec> {
  const wb = XLSX.read(buffer, { type: 'array', cellStyles: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('File Excel không có trang tính nào.');
  const ws = wb.Sheets[sheetName];
  const refStr = ws['!ref'];
  if (!refStr) throw new Error('Trang tính đầu tiên của file Excel đang trống.');

  // Extract full OOXML styles if .xlsx
  let ooxmlCellStyles: Record<string, ExcelCellStyle> = {};
  try {
    const zipEntries = await extractZipTextEntries(
      buffer,
      new Set(['xl/styles.xml', 'xl/worksheets/sheet1.xml'])
    );
    if (zipEntries['xl/styles.xml'] && zipEntries['xl/worksheets/sheet1.xml']) {
      ooxmlCellStyles = extractOoxmlStyles(zipEntries['xl/styles.xml'], zipEntries['xl/worksheets/sheet1.xml']);
    }
  } catch {
    /* Legacy .xls fallback uses basic SheetJS metadata */
  }

  const range = XLSX.utils.decode_range(refStr);
  // Trim trailing completely empty rows/cols (up to 120 rows x 20 cols max for a print template)
  let maxR = 0;
  let maxC = 0;
  const merges: ExcelMergeSpec[] = (ws['!merges'] || []).map((m) => ({
    sr: m.s.r,
    sc: m.s.c,
    er: m.e.r,
    ec: m.e.c
  }));

  for (let r = 0; r <= Math.min(range.e.r, 150); r++) {
    for (let c = 0; c <= Math.min(range.e.c, 24); c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      const st = ooxmlCellStyles[addr];
      const hasVal = cell && String(cell.w ?? cell.v ?? '').trim() !== '';
      const hasBorder = Boolean(st && (st.bt || st.bb || st.bl || st.br || st.bg));
      if (hasVal || hasBorder) {
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      }
    }
  }
  for (const m of merges) {
    if (m.er <= 150 && m.ec <= 24) {
      const topAddr = XLSX.utils.encode_cell({ r: m.sr, c: m.sc });
      const topCell = ws[topAddr];
      if (topCell && String(topCell.w ?? topCell.v ?? '').trim() !== '') {
        if (m.er > maxR) maxR = m.er;
        if (m.ec > maxC) maxC = m.ec;
      }
    }
  }

  const rowCount = maxR + 1;
  const colCount = maxC + 1;

  const rawCols: any[] = ws['!cols'] || [];
  const colWidths: number[] = [];
  for (let c = 0; c < colCount; c++) {
    const colMeta = rawCols[c];
    const w = colMeta?.wch || (colMeta?.wpx ? Math.round(colMeta.wpx / 6.5) : 12);
    colWidths.push(Math.max(3, Number(w) || 12));
  }

  const rawRows: any[] = ws['!rows'] || [];
  const rowHeights: (number | null)[] = [];
  for (let r = 0; r < rowCount; r++) {
    const rowMeta = rawRows[r];
    const h = rowMeta?.hpt || (rowMeta?.hpx ? Math.round(rowMeta.hpx * 0.75) : null);
    rowHeights.push(h ? Math.max(12, Number(h)) : null);
  }

  const cells: Record<string, ExcelCellSpec> = {};
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < colCount; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      const st = ooxmlCellStyles[addr];
      const val = cell ? String(cell.w ?? cell.v ?? '') : '';
      if (val !== '' || st) {
        cells[`${r},${c}`] = {
          v: val,
          ...(st ? { s: st } : {})
        };
      }
    }
  }

  return {
    sheetName,
    rowCount,
    colCount,
    colWidths,
    rowHeights,
    merges: merges.filter((m) => m.sr < rowCount && m.sc < colCount),
    cells
  };
}

// ============================================================
// Render ExcelTemplateSpec + Document Data -> Crisp A4 HTML
// ============================================================

const ALL_ITEM_TAGS = new Set([
  'stt',
  'loai_hang',
  'ma_hang',
  'ten_hang',
  'dvt',
  'so_luong',
  'don_gia',
  'ck_pt',
  'thanh_tien',
  'vat',
  'tien_vat_dong',
  'tong_dong',
  'bao_hanh_dong',
  'ktv',
  'ghi_chu_dong',
  // Audit aliases
  'vi_tri',
  'ton_so',
  'dang_tren_xe',
  'thuc_te',
  'chenh_lech',
  'gia_tri_lech',
  // Debt aliases
  'ngay_ct',
  'so_ct',
  'bien_so_dong',
  'dien_giai',
  'tang',
  'giam',
  'du_luy_ke',
  // Commission aliases
  'ngay_qt',
  'ma_lenh',
  'muc_hh',
  'tien_hh'
]);

const PART_ONLY_TAGS = new Set(['ten_vat_tu', 'ma_vat_tu']);
const LABOR_ONLY_TAGS = new Set(['ten_nhan_cong']);

const RAW_HTML_VARS = new Set([
  'logo',
  'banner',
  'qr',
  'ngan_hang',
  'dau_trang',
  'thong_tin',
  'bang_chi_tiet',
  'bang_vat_tu',
  'bang_nhan_cong',
  'bang_gia_cong',
  'bang_tong',
  'noi_dung',
  'chu_ky'
]);

const escHtml = (s: any) =>
  String(s ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function detectRowRepeatKind(spec: ExcelTemplateSpec, r: number): 'none' | 'all' | 'parts' | 'labor' {
  // Do not treat rows involved in multi-row vertical merges as repeating rows
  if (spec.merges.some((m) => m.sr !== m.er && r >= m.sr && r <= m.er)) {
    return 'none';
  }
  let kind: 'none' | 'all' | 'parts' | 'labor' = 'none';
  for (let c = 0; c < spec.colCount; c++) {
    const val = spec.cells[`${r},${c}`]?.v || '';
    if (!val.includes('{{')) continue;
    for (const m of val.matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi)) {
      const tag = m[1].toLowerCase();
      if (PART_ONLY_TAGS.has(tag)) return 'parts';
      if (LABOR_ONLY_TAGS.has(tag)) return 'labor';
      if (ALL_ITEM_TAGS.has(tag)) kind = 'all';
    }
  }
  return kind;
}

function substituteCellHtml(rawText: string, vars: Record<string, string>): string {
  if (!rawText) return '';
  // If the entire cell is a single block/image HTML tag like "{{logo}}" or "{{bang_chi_tiet}}", inject HTML directly
  const singleMatch = /^\s*\{\{\s*([a-z0-9_]+)\s*\}\}\s*$/i.exec(rawText);
  if (singleMatch) {
    const key = singleMatch[1].toLowerCase();
    if (RAW_HTML_VARS.has(key)) return vars[key] || '';
    return escHtml(vars[key] ?? '').replace(/\n/g, '<br/>');
  }

  // Mixed text + placeholders: escape literal text, inject raw HTML for image/block tags or escaped text for normal vars
  let result = '';
  let lastIndex = 0;
  for (const m of rawText.matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi)) {
    const idx = m.index ?? 0;
    result += escHtml(rawText.slice(lastIndex, idx));
    const key = m[1].toLowerCase();
    const val = vars[key] ?? '';
    result += RAW_HTML_VARS.has(key) ? val : escHtml(val);
    lastIndex = idx + m[0].length;
  }
  result += escHtml(rawText.slice(lastIndex));
  return result.replace(/\n/g, '<br/>');
}

function cellStyleToCss(st?: ExcelCellStyle): string {
  if (!st) return '';
  const parts: string[] = [];
  if (st.bold) parts.push('font-weight:700');
  if (st.italic) parts.push('font-style:italic');
  if (st.underline) parts.push('text-decoration:underline');
  if (st.fontSize) parts.push(`font-size:${st.fontSize}pt`);
  if (st.fontFamily) parts.push(`font-family:'${st.fontFamily.replace(/'/g, '')}',serif`);
  if (st.color) parts.push(`color:${st.color}`);
  if (st.bg) parts.push(`background-color:${st.bg}`);
  if (st.align) parts.push(`text-align:${st.align}`);
  if (st.valign) parts.push(`vertical-align:${st.valign}`);
  if (st.bt) parts.push(`border-top:${st.bt}`);
  if (st.br) parts.push(`border-right:${st.br}`);
  if (st.bb) parts.push(`border-bottom:${st.bb}`);
  if (st.bl) parts.push(`border-left:${st.bl}`);
  return parts.join(';');
}

export function renderExcelTemplateToHtml(
  spec: ExcelTemplateSpec,
  docVars: Record<string, string>,
  lineItems: Record<string, string>[],
  opts: { title: string; landscape?: boolean }
): string {
  const totalWidth = Math.max(1, spec.colWidths.reduce((s, w) => s + w, 0));
  const colGroup = `<colgroup>${spec.colWidths
    .map((w) => `<col style="width:${((w / totalWidth) * 100).toFixed(2)}%"/>`)
    .join('')}</colgroup>`;

  // Pre-index merges for non-repeating rows
  const mergeStart = new Map<string, { rowspan: number; colspan: number }>();
  const mergeCovered = new Set<string>();
  for (const m of spec.merges) {
    const rs = m.er - m.sr + 1;
    const cs = m.ec - m.sc + 1;
    if (rs > 1 || cs > 1) {
      mergeStart.set(`${m.sr},${m.sc}`, { rowspan: rs, colspan: cs });
      for (let rr = m.sr; rr <= m.er; rr++) {
        for (let cc = m.sc; cc <= m.ec; cc++) {
          if (rr !== m.sr || cc !== m.sc) mergeCovered.add(`${rr},${cc}`);
        }
      }
    }
  }

  const renderSingleRow = (r: number, rowVars: Record<string, string>) => {
    const h = spec.rowHeights[r];
    let tds = '';
    for (let c = 0; c < spec.colCount; c++) {
      const key = `${r},${c}`;
      if (mergeCovered.has(key)) continue;
      const span = mergeStart.get(key);
      const cell = spec.cells[key];

      // Inherit outer borders of merged right/bottom boundary cells so Excel merged boxes keep all 4 borders!
      let mergedStyle: ExcelCellStyle | undefined = cell?.s ? { ...cell.s } : undefined;
      if (span) {
        const endR = r + span.rowspan - 1;
        const endC = c + span.colspan - 1;
        const rightCellSt = spec.cells[`${r},${endC}`]?.s;
        const bottomCellSt = spec.cells[`${endR},${c}`]?.s;
        if (rightCellSt?.br && (!mergedStyle || !mergedStyle.br)) {
          mergedStyle = { ...(mergedStyle || {}), br: rightCellSt.br };
        }
        if (bottomCellSt?.bb && (!mergedStyle || !mergedStyle.bb)) {
          mergedStyle = { ...(mergedStyle || {}), bb: bottomCellSt.bb };
        }
      }

      const css = cellStyleToCss(mergedStyle);
      const html = cell?.v ? substituteCellHtml(cell.v, rowVars) : '';
      tds += `<td${span && span.rowspan > 1 ? ` rowspan="${span.rowspan}"` : ''}${
        span && span.colspan > 1 ? ` colspan="${span.colspan}"` : ''
      }${css ? ` style="${css}"` : ''}>${html}</td>`;
    }
    return `<tr${h ? ` style="height:${h}pt"` : ''}>${tds}</tr>`;
  };

  let tbody = '';
  for (let r = 0; r < spec.rowCount; r++) {
    const repeatKind = detectRowRepeatKind(spec, r);
    if (repeatKind === 'none') {
      tbody += renderSingleRow(r, docVars);
    } else {
      const subset =
        repeatKind === 'parts'
          ? lineItems.filter((it) => it._kind === 'part')
          : repeatKind === 'labor'
          ? lineItems.filter((it) => it._kind !== 'part')
          : lineItems;

      if (subset.length === 0) {
        // Render 1 clean empty line if there are 0 items
        const blankVars: Record<string, string> = { ...docVars };
        ALL_ITEM_TAGS.forEach((k) => (blankVars[k] = ''));
        PART_ONLY_TAGS.forEach((k) => (blankVars[k] = ''));
        LABOR_ONLY_TAGS.forEach((k) => (blankVars[k] = ''));
        tbody += renderSingleRow(r, blankVars);
      } else {
        subset.forEach((itemVars, idx) => {
          tbody += renderSingleRow(r, {
            ...docVars,
            ...itemVars,
            stt: String(idx + 1),
            ten_vat_tu: itemVars.ten_hang || '',
            ma_vat_tu: itemVars.ma_hang || '',
            ten_nhan_cong: itemVars.ten_hang || ''
          });
        });
      }
    }
  }

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${escHtml(opts.title)}</title>
  <style>
    @page { size: A4${opts.landscape ? ' landscape' : ''}; margin: 9mm 10mm 10mm 10mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Times New Roman', Times, serif; font-size: 11.5pt; color: #111; margin: 0; }
    .xl-page { width: 100%; }
    table.xl-sheet { width: 100%; border-collapse: collapse; table-layout: fixed; }
    table.xl-sheet td { padding: 2.5px 4px; vertical-align: middle; word-wrap: break-word; overflow-wrap: break-word; line-height: 1.32; }
    table.xl-sheet img { max-width: 100%; height: auto; display: inline-block; }
    /* Support embedded block tables if user inserted {{bang_chi_tiet}} or {{bang_tong}} inside a merged Excel cell */
    table.grid { width: 100%; border-collapse: collapse; margin: 2px 0; }
    table.grid th, table.grid td { border: 1px solid #444; padding: 3px 4px; }
    table.grid th { background: #e8edf7; font-size: 10.5pt; text-align: center; }
    table.grid td.r { text-align: right; white-space: nowrap; }
    table.grid td.c { text-align: center; }
    table.totals { margin-left: auto; border-collapse: collapse; min-width: 55%; }
    table.totals td { padding: 2px 6px; }
    table.totals td.r { text-align: right; font-weight: 700; }
    table.totals tr.grand td { font-size: 12.5pt; font-weight: 700; border-top: 1.5px solid #111; color: #b91c1c; }
    @media screen {
      body { background: #e5e7eb; }
      .xl-page { background: #fff; max-width: ${opts.landscape ? '297mm' : '210mm'}; margin: 12px auto; padding: 10mm; box-shadow: 0 2px 8px rgba(0,0,0,.15); }
    }
  </style></head><body><div class="xl-page"><table class="xl-sheet">${colGroup}<tbody>${tbody}</tbody></table></div></body></html>`;
}

// ============================================================
// Generate Ready-to-Edit Styled Starter Excel (.xlsx) Workbook per DocType
// ============================================================

export const EXCEL_PLACEHOLDER_GUIDE: { code: string; desc: string }[] = [
  { code: '{{logo}}', desc: 'Logo Gara (tự chèn ảnh logo đã cài đặt)' },
  { code: '{{qr}}', desc: 'Ảnh mã QR thanh toán ngân hàng của Gara' },
  { code: '{{ten_gara}}', desc: 'Tên Gara / Doanh nghiệp' },
  { code: '{{slogan_gara}}', desc: 'Slogan / Chuyên ngành Gara' },
  { code: '{{dia_chi_gara}}', desc: 'Địa chỉ Gara' },
  { code: '{{sdt_gara}}', desc: 'Số điện thoại / Hotline Gara' },
  { code: '{{mst_gara}}', desc: 'Mã số thuế Gara' },
  { code: '{{ngan_hang}}', desc: 'Số tài khoản & Ngân hàng của Gara' },
  { code: '{{tieu_de}}', desc: 'Tiêu đề chính của phiếu' },
  { code: '{{so_phieu}}', desc: 'Số phiếu / Mã lệnh sửa chữa' },
  { code: '{{ngay}}', desc: 'Ngày lập phiếu (DD/MM/YYYY)' },
  { code: '{{ngay_thang_nam}}', desc: 'Ngày ... tháng ... năm ...' },
  { code: '{{khach_hang}}', desc: 'Tên khách hàng / Công ty / Đối tác' },
  { code: '{{sdt_khach}}', desc: 'Số điện thoại khách hàng / đối tác' },
  { code: '{{dia_chi_khach}}', desc: 'Địa chỉ khách hàng / đối tác' },
  { code: '{{mst_khach}}', desc: 'Mã số thuế khách hàng / đối tác' },
  { code: '{{bien_so}}', desc: 'Biển số xe' },
  { code: '{{hieu_xe}}', desc: 'Hãng xe – Dòng xe – Năm SX' },
  { code: '{{so_khung}}', desc: 'Số khung (VIN)' },
  { code: '{{so_may}}', desc: 'Số máy' },
  { code: '{{odo}}', desc: 'Số Km (ODO) vào xưởng' },
  { code: '{{gio_vao}}', desc: 'Thời gian xe vào xưởng' },
  { code: '{{hen_giao}}', desc: 'Thời gian hẹn giao xe' },
  { code: '{{co_van}}', desc: 'Cố vấn dịch vụ tiếp nhận' },
  { code: '{{ktv_chinh}}', desc: 'Kỹ thuật viên phụ trách chính' },
  { code: '{{tinh_trang_xe}}', desc: 'Tình trạng xe khi tiếp nhận' },
  { code: '{{yeu_cau_khach}}', desc: 'Yêu cầu sửa chữa của khách hàng' },
  { code: '{{chan_doan}}', desc: 'Chẩn đoán kỹ thuật' },
  { code: '{{stt}}', desc: '[Dòng lặp bảng] Số thứ tự tự động (1, 2, 3...)' },
  { code: '{{loai_hang}}', desc: '[Dòng lặp bảng] Loại (Phụ tùng / Nhân công / Gia công)' },
  { code: '{{ma_hang}}', desc: '[Dòng lặp bảng] Mã phụ tùng / Mã chứng từ' },
  { code: '{{ten_hang}}', desc: '[Dòng lặp bảng] Tên phụ tùng / Công việc / Diễn giải' },
  { code: '{{dvt}}', desc: '[Dòng lặp bảng] Đơn vị tính' },
  { code: '{{so_luong}}', desc: '[Dòng lặp bảng] Số lượng' },
  { code: '{{don_gia}}', desc: '[Dòng lặp bảng] Đơn giá' },
  { code: '{{ck_pt}}', desc: '[Dòng lặp bảng] % Chiết khấu dòng' },
  { code: '{{thanh_tien}}', desc: '[Dòng lặp bảng] Thành tiền trước thuế' },
  { code: '{{vat}}', desc: '[Dòng lặp bảng] Thuế suất VAT (0%, 8%, 10%)' },
  { code: '{{tong_dong}}', desc: '[Dòng lặp bảng] Tổng tiền dòng (gồm VAT)' },
  { code: '{{bao_hanh_dong}}', desc: '[Dòng lặp bảng] Bảo hành của từng dòng' },
  { code: '{{ktv}}', desc: '[Dòng lặp bảng] KTV thực hiện dòng công việc' },
  { code: '{{cong_truoc_thue}}', desc: 'Tổng cộng tiền hàng & dịch vụ trước thuế' },
  { code: '{{tong_vat_8}}', desc: 'Tổng tiền thuế GTGT 8%' },
  { code: '{{tong_vat_10}}', desc: 'Tổng tiền thuế GTGT 10%' },
  { code: '{{chiet_khau}}', desc: 'Chiết khấu tổng hóa đơn' },
  { code: '{{tong_cong}}', desc: 'TỔNG CỘNG THANH TOÁN (có thuế)' },
  { code: '{{da_thanh_toan}}', desc: 'Số tiền khách đã thanh toán' },
  { code: '{{con_no}}', desc: 'Số tiền còn phải thanh toán / dư nợ' },
  { code: '{{so_tien_bang_chu}}', desc: 'Số tiền tổng cộng đọc bằng chữ tiếng Việt' },
  { code: '{{bao_hanh}}', desc: 'Điều khoản bảo hành trên phiếu Quyết toán' },
  { code: '{{ghi_chu_cuoi}}', desc: 'Lời ghi chú / cam kết cuối phiếu' }
];

// Preset style IDs in generated starter xl/styles.xml:
// 0: Normal (11pt Times New Roman)
// 1: Garage Name (14pt Bold Navy #1E3A8A)
// 2: Italic subtext (10.5pt Italic)
// 3: Doc Title (17pt Bold Center #111111)
// 4: Centered Italic meta (11pt Italic Center)
// 5: Bold Left (11pt Bold)
// 6: Table Header (11pt Bold Center, Fill #D9E2F3, Thin Border)
// 7: Table Cell Center + Thin Border
// 8: Table Cell Left + Thin Border
// 9: Table Cell Right + Thin Border
// 10: Totals Label Right (11pt)
// 11: Totals Value Right Bold (11pt Bold)
// 12: Grand Total Label Right Bold Red (12pt Bold #B91C1C, Top Border)
// 13: Grand Total Value Right Bold Red (12pt Bold #B91C1C, Top Border)
// 14: Signature Title Bold Center (11pt Bold Center)
// 15: Dashed Box Left (11pt, Thin Border)

interface StarterCell {
  r: number;
  c: number;
  v: string;
  s?: number;
}

function xmlEsc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildWorksheetXml(
  colWidths: number[],
  cells: StarterCell[],
  merges: ExcelMergeSpec[],
  rowHeights: Record<number, number> = {}
): string {
  const colsXml = `<cols>${colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w + 0.8}" customWidth="1"/>`)
    .join('')}</cols>`;

  // Ensure every cell inside a merged range also gets a placeholder <c> with the same border style if style is bordered (6,7,8,9,15)
  const cellMap = new Map<string, StarterCell>();
  for (const c of cells) cellMap.set(`${c.r},${c.c}`, c);
  for (const m of merges) {
    const top = cellMap.get(`${m.sr},${m.sc}`);
    const bordered = top && top.s !== undefined && [6, 7, 8, 9, 15].includes(top.s);
    if (bordered) {
      for (let rr = m.sr; rr <= m.er; rr++) {
        for (let cc = m.sc; cc <= m.ec; cc++) {
          if (!cellMap.has(`${rr},${cc}`)) {
            cellMap.set(`${rr},${cc}`, { r: rr, c: cc, v: '', s: top!.s });
          }
        }
      }
    }
  }

  const byRow = new Map<number, StarterCell[]>();
  for (const cell of cellMap.values()) {
    const list = byRow.get(cell.r) || [];
    list.push(cell);
    byRow.set(cell.r, list);
  }
  const rowIndices = Array.from(byRow.keys()).sort((a, b) => a - b);

  let sheetData = '<sheetData>';
  for (const r of rowIndices) {
    const rowCells = (byRow.get(r) || []).sort((a, b) => a.c - b.c);
    const ht = rowHeights[r];
    sheetData += `<row r="${r + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>`;
    for (const cell of rowCells) {
      const addr = XLSX.utils.encode_cell({ r: cell.r, c: cell.c });
      const sAttr = cell.s ? ` s="${cell.s}"` : '';
      if (cell.v === '') {
        sheetData += `<c r="${addr}"${sAttr}/>`;
      } else {
        sheetData += `<c r="${addr}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${xmlEsc(cell.v)}</t></is></c>`;
      }
    }
    sheetData += '</row>';
  }
  sheetData += '</sheetData>';

  const mergesXml = merges.length
    ? `<mergeCells count="${merges.length}">${merges
        .map(
          (m) =>
            `<mergeCell ref="${XLSX.utils.encode_cell({ r: m.sr, c: m.sc })}:${XLSX.utils.encode_cell({
              r: m.er,
              c: m.ec
            })}"/>`
        )
        .join('')}</mergeCells>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${colsXml}
  ${sheetData}
  ${mergesXml}
  <pageMargins left="0.4" right="0.4" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
</worksheet>`;
}

const STARTER_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="7">
    <font><sz val="11"/><color rgb="FF111111"/><name val="Times New Roman"/></font>
    <font><b/><sz val="14"/><color rgb="FF1E3A8A"/><name val="Times New Roman"/></font>
    <font><i/><sz val="10.5"/><color rgb="FF333333"/><name val="Times New Roman"/></font>
    <font><b/><sz val="17"/><color rgb="FF111111"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FF111111"/><name val="Times New Roman"/></font>
    <font><b/><sz val="12"/><color rgb="FFB91C1C"/><name val="Times New Roman"/></font>
    <font><i/><sz val="11"/><color rgb="FF111111"/><name val="Times New Roman"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD9E2F3"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF333333"/></left>
      <right style="thin"><color rgb="FF333333"/></right>
      <top style="thin"><color rgb="FF333333"/></top>
      <bottom style="thin"><color rgb="FF333333"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left/><right/>
      <top style="medium"><color rgb="FF111111"/></top>
      <bottom/><diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="16">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;

export function buildSampleExcelTemplateBytes(
  docType: PrintDocType,
  _profile: GarageProfile,
  tpl: PrintTemplateConfig
): Uint8Array {
  const cells: StarterCell[] = [];
  const merges: ExcelMergeSpec[] = [];
  const rowHeights: Record<number, number> = {};
  const add = (r: number, c: number, v: string, s = 0) => cells.push({ r, c, v, s });
  const merge = (sr: number, sc: number, er: number, ec: number) => merges.push({ sr, sc, er, ec });

  // 8-column balanced A4 grid
  const colWidths =
    docType === 'repair_order'
      ? [6, 32, 10, 10, 20, 22]
      : docType === 'customer_debt' || docType === 'supplier_debt'
      ? [6, 13, 15, 13, 28, 15, 15, 16]
      : [6, 32, 8, 9, 14, 15, 8, 15];
  const lastCol = colWidths.length - 1;

  // Header block (rows 0..3)
  add(0, 0, '{{logo}}', 4);
  merge(0, 0, 3, 0);
  add(0, 1, '{{ten_gara}}', 1);
  merge(0, 1, 0, lastCol);
  add(1, 1, '{{slogan_gara}}', 2);
  merge(1, 1, 1, lastCol);
  add(2, 1, 'Địa chỉ: {{dia_chi_gara}}', 0);
  merge(2, 1, 2, lastCol);
  add(3, 1, 'Điện thoại: {{sdt_gara}}   |   MST: {{mst_gara}}', 0);
  merge(3, 1, 3, lastCol);

  // Title block (rows 5..6)
  rowHeights[5] = 26;
  add(5, 0, '{{tieu_de}}', 3);
  merge(5, 0, 5, lastCol);
  add(6, 0, 'Số phiếu: {{so_phieu}}   —   Ngày: {{ngay}}', 4);
  merge(6, 0, 6, lastCol);

  let r = 8;

  if (docType === 'quotation' || docType === 'settlement') {
    const mid = 4;
    add(r, 0, 'Khách hàng: {{khach_hang}}', 5);
    merge(r, 0, r, mid - 1);
    add(r, mid, 'Biển số xe: {{bien_so}}', 5);
    merge(r, mid, r, lastCol);
    r++;

    add(r, 0, 'Điện thoại: {{sdt_khach}}', 0);
    merge(r, 0, r, mid - 1);
    add(r, mid, 'Hãng / Dòng xe: {{hieu_xe}}', 0);
    merge(r, mid, r, lastCol);
    r++;

    add(r, 0, 'Địa chỉ: {{dia_chi_khach}}', 0);
    merge(r, 0, r, mid - 1);
    add(r, mid, 'Số Km (ODO): {{odo}} km', 0);
    merge(r, mid, r, lastCol);
    r++;

    add(r, 0, 'Mã số thuế: {{mst_khach}}', 0);
    merge(r, 0, r, mid - 1);
    add(r, mid, docType === 'settlement' ? 'Vào xưởng: {{gio_vao}}' : 'Yêu cầu: {{yeu_cau_khach}}', 0);
    merge(r, mid, r, lastCol);
    r += 2;

    // Table Header
    rowHeights[r] = 24;
    const headers = ['STT', 'Nội dung phụ tùng / công việc', 'ĐVT', 'SL', 'Đơn giá', 'Thành tiền', 'VAT', 'Bảo hành'];
    headers.forEach((h, c) => add(r, c, h, 6));
    r++;

    // Repeating Row!
    rowHeights[r] = 21;
    add(r, 0, '{{stt}}', 7);
    add(r, 1, '{{ten_hang}}', 8);
    add(r, 2, '{{dvt}}', 7);
    add(r, 3, '{{so_luong}}', 9);
    add(r, 4, '{{don_gia}}', 9);
    add(r, 5, '{{thanh_tien}}', 9);
    add(r, 6, '{{vat}}', 7);
    add(r, 7, '{{bao_hanh_dong}}', 7);
    r += 2;

    // Totals
    const totRow = (label: string, val: string, isGrand = false) => {
      add(r, 3, label, isGrand ? 12 : 10);
      merge(r, 3, r, 5);
      add(r, 6, val, isGrand ? 13 : 11);
      merge(r, 6, r, 7);
      if (isGrand) rowHeights[r] = 22;
      r++;
    };
    totRow('Cộng trước thuế:', '{{cong_truoc_thue}}');
    totRow('Tiền thuế GTGT 8%:', '{{tong_vat_8}}');
    totRow('Tiền thuế GTGT 10%:', '{{tong_vat_10}}');
    totRow('Chiết khấu / Giảm giá:', '{{chiet_khau}}');
    totRow('TỔNG CỘNG THANH TOÁN:', '{{tong_cong}} đ', true);
    if (docType === 'settlement') {
      totRow('Đã thanh toán:', '{{da_thanh_toan}}');
      totRow('Còn phải thanh toán:', '{{con_no}} đ');
    }

    r++;
    add(r, 0, 'Bằng chữ: {{so_tien_bang_chu}}', 2);
    merge(r, 0, r, lastCol);
    r++;

    if (docType === 'settlement') {
      add(r, 0, 'Bảo hành: {{bao_hanh}}', 0);
      merge(r, 0, r, lastCol);
      r++;
      add(r, 0, '{{qr}}', 0);
      add(r, 1, 'Thông tin chuyển khoản: {{ngan_hang}}', 0);
      merge(r, 1, r, lastCol);
      r++;
    }
  } else if (docType === 'repair_order') {
    add(r, 0, 'Khách hàng: {{khach_hang}}', 5);
    merge(r, 0, r, 3);
    add(r, 4, 'Biển số xe: {{bien_so}}', 5);
    merge(r, 4, r, 5);
    r++;
    add(r, 0, 'Điện thoại: {{sdt_khach}}', 0);
    merge(r, 0, r, 3);
    add(r, 4, 'Dòng xe: {{hieu_xe}}', 0);
    merge(r, 4, r, 5);
    r++;
    add(r, 0, 'Giờ vào xưởng: {{gio_vao}}', 0);
    merge(r, 0, r, 3);
    add(r, 4, 'ODO: {{odo}} km | Xăng: {{muc_xang}}', 0);
    merge(r, 4, r, 5);
    r++;
    add(r, 0, 'Cố vấn DV: {{co_van}} | KTV: {{ktv_chinh}}', 0);
    merge(r, 0, r, 3);
    add(r, 4, 'Hẹn giao: {{hen_giao}}', 0);
    merge(r, 4, r, 5);
    r += 2;

    rowHeights[r] = 28;
    add(r, 0, 'Tình trạng xe khi nhận: {{tinh_trang_xe}}', 15);
    merge(r, 0, r, 5);
    r++;
    rowHeights[r] = 34;
    add(r, 0, 'Yêu cầu của khách hàng: {{yeu_cau_khach}}', 15);
    merge(r, 0, r, 5);
    r++;
    rowHeights[r] = 30;
    add(r, 0, 'Chẩn đoán kỹ thuật: {{chan_doan}}', 15);
    merge(r, 0, r, 5);
    r += 2;

    rowHeights[r] = 24;
    ['STT', 'Hạng mục công việc / phụ tùng dự kiến', 'ĐVT', 'SL', 'KTV thực hiện', 'Ghi chú'].forEach((h, c) =>
      add(r, c, h, 6)
    );
    r++;
    rowHeights[r] = 21;
    add(r, 0, '{{stt}}', 7);
    add(r, 1, '{{ten_hang}}', 8);
    add(r, 2, '{{dvt}}', 7);
    add(r, 3, '{{so_luong}}', 9);
    add(r, 4, '{{ktv}}', 8);
    add(r, 5, '{{ghi_chu_dong}}', 8);
    r += 2;
  } else if (docType === 'customer_debt' || docType === 'supplier_debt') {
    add(r, 0, 'Đối tác: {{khach_hang}}', 5);
    merge(r, 0, r, 4);
    add(r, 5, 'Điện thoại: {{sdt_khach}}', 0);
    merge(r, 5, r, 7);
    r++;
    add(r, 0, 'Địa chỉ: {{dia_chi_khach}}', 0);
    merge(r, 0, r, 4);
    add(r, 5, 'Mã số thuế: {{mst_khach}}', 0);
    merge(r, 5, r, 7);
    r++;
    add(r, 0, 'Kỳ đối chiếu: Từ ngày {{tu_ngay}} đến ngày {{den_ngay}}   |   Số dư đầu kỳ: {{du_dau_ky}} đ', 5);
    merge(r, 0, r, 7);
    r += 2;

    rowHeights[r] = 24;
    ['STT', 'Ngày', 'Chứng từ', 'Biển số', 'Nội dung diễn giải', 'Phát sinh tăng', 'Đã thanh toán', 'Số dư'].forEach(
      (h, c) => add(r, c, h, 6)
    );
    r++;
    rowHeights[r] = 21;
    add(r, 0, '{{stt}}', 7);
    add(r, 1, '{{ngay_ct}}', 7);
    add(r, 2, '{{so_ct}}', 8);
    add(r, 3, '{{bien_so_dong}}', 7);
    add(r, 4, '{{dien_giai}}', 8);
    add(r, 5, '{{tang}}', 9);
    add(r, 6, '{{giam}}', 9);
    add(r, 7, '{{du_luy_ke}}', 9);
    r += 2;

    add(r, 3, 'Cộng phát sinh trong kỳ:', 10);
    merge(r, 3, r, 4);
    add(r, 5, '{{tong_phat_sinh_tang}}', 11);
    add(r, 6, '{{tong_da_thanh_toan}}', 11);
    r++;
    add(r, 3, 'SỐ DƯ NỢ CUỐI KỲ:', 12);
    merge(r, 3, r, 5);
    add(r, 6, '{{du_cuoi_ky}} đ', 13);
    merge(r, 6, r, 7);
    r++;
    add(r, 0, 'Bằng chữ: {{so_tien_bang_chu}}', 2);
    merge(r, 0, r, 7);
    r++;
  } else if (docType === 'stock_receipt') {
    add(r, 0, 'Nhà cung cấp / Đối tác: {{khach_hang}}', 5);
    merge(r, 0, r, 4);
    add(r, 5, 'Số HĐ / Phiếu giao: {{so_hd_ncc}}', 0);
    merge(r, 5, r, 7);
    r++;
    add(r, 0, 'Nghiệp vụ: {{loai_phieu_kho}}', 0);
    merge(r, 0, r, 4);
    add(r, 5, 'Ghi chú: {{yeu_cau_khach}}', 0);
    merge(r, 5, r, 7);
    r += 2;

    rowHeights[r] = 24;
    ['STT', 'Tên phụ tùng / vật tư', 'Mã hàng', 'ĐVT', 'Số lượng', 'Đơn giá', 'Thành tiền', 'VAT'].forEach((h, c) =>
      add(r, c, h, 6)
    );
    r++;
    rowHeights[r] = 21;
    add(r, 0, '{{stt}}', 7);
    add(r, 1, '{{ten_hang}}', 8);
    add(r, 2, '{{ma_hang}}', 7);
    add(r, 3, '{{dvt}}', 7);
    add(r, 4, '{{so_luong}}', 9);
    add(r, 5, '{{don_gia}}', 9);
    add(r, 6, '{{thanh_tien}}', 9);
    add(r, 7, '{{vat}}', 7);
    r += 2;

    add(r, 3, 'Cộng trước thuế:', 10);
    merge(r, 3, r, 5);
    add(r, 6, '{{cong_truoc_thue}}', 11);
    merge(r, 6, r, 7);
    r++;
    add(r, 3, 'Thuế GTGT (8% / 10%):', 10);
    merge(r, 3, r, 5);
    add(r, 6, '{{tong_vat}}', 11);
    merge(r, 6, r, 7);
    r++;
    add(r, 3, 'TỔNG CỘNG CÓ THUẾ:', 12);
    merge(r, 3, r, 5);
    add(r, 6, '{{tong_cong}} đ', 13);
    merge(r, 6, r, 7);
    r++;
    add(r, 0, 'Bằng chữ: {{so_tien_bang_chu}}', 2);
    merge(r, 0, r, 7);
    r++;
  } else if (docType === 'stock_audit') {
    add(r, 0, 'Phạm vi kiểm kê: {{pham_vi_kk}}', 5);
    merge(r, 0, r, 4);
    add(r, 5, 'Người kiểm đếm: {{nguoi_kiem_ke}}', 0);
    merge(r, 5, r, 7);
    r += 2;

    rowHeights[r] = 24;
    ['STT', 'Tên phụ tùng', 'Mã hàng', 'ĐVT', 'Tồn sổ sách', 'Đang trên xe', 'Thực tế đếm', 'Chênh lệch'].forEach(
      (h, c) => add(r, c, h, 6)
    );
    r++;
    rowHeights[r] = 21;
    add(r, 0, '{{stt}}', 7);
    add(r, 1, '{{ten_hang}}', 8);
    add(r, 2, '{{ma_hang}}', 7);
    add(r, 3, '{{dvt}}', 7);
    add(r, 4, '{{ton_so}}', 9);
    add(r, 5, '{{dang_tren_xe}}', 9);
    add(r, 6, '{{thuc_te}}', 9);
    add(r, 7, '{{chenh_lech}}', 9);
    r += 2;
  } else {
    // technician_commission
    add(r, 0, 'Kỳ tính hoa hồng: Từ ngày {{tu_ngay}} đến ngày {{den_ngay}}', 5);
    merge(r, 0, r, 7);
    r += 2;

    rowHeights[r] = 24;
    ['STT', 'Hạng mục công việc', 'Kỹ thuật viên', 'Biển số', 'Ngày QT', 'Tiền công', 'Mức HH', 'Được hưởng'].forEach(
      (h, c) => add(r, c, h, 6)
    );
    r++;
    rowHeights[r] = 21;
    add(r, 0, '{{stt}}', 7);
    add(r, 1, '{{ten_hang}}', 8);
    add(r, 2, '{{ktv}}', 8);
    add(r, 3, '{{bien_so_dong}}', 7);
    add(r, 4, '{{ngay_qt}}', 7);
    add(r, 5, '{{thanh_tien}}', 9);
    add(r, 6, '{{muc_hh}}', 7);
    add(r, 7, '{{tien_hh}}', 9);
    r += 2;

    add(r, 3, 'TỔNG TIỀN CÔNG / HOA HỒNG:', 12);
    merge(r, 3, r, 5);
    add(r, 6, '{{tong_cong}} đ', 13);
    merge(r, 6, r, 7);
    r++;
  }

  // Footer note + Date + Signatures
  add(r, 0, '{{ghi_chu_cuoi}}', 2);
  merge(r, 0, r, lastCol);
  r++;
  add(r, Math.max(0, lastCol - 2), '{{ngay_thang_nam}}', 4);
  merge(r, Math.max(0, lastCol - 2), r, lastCol);
  r += 2;

  const sigs = tpl.signatures?.length ? tpl.signatures : ['Khách hàng', 'Người lập phiếu', 'Chủ gara'];
  const spanPerSig = Math.max(1, Math.floor((lastCol + 1) / sigs.length));
  sigs.forEach((sigTitle, idx) => {
    const sc = idx * spanPerSig;
    const ec = idx === sigs.length - 1 ? lastCol : Math.min(lastCol, sc + spanPerSig - 1);
    if (sc <= lastCol) {
      add(r, sc, sigTitle, 14);
      if (ec > sc) merge(r, sc, r, ec);
      add(r + 1, sc, '(Ký, ghi rõ họ tên)', 4);
      if (ec > sc) merge(r + 1, sc, r + 1, ec);
    }
  });

  const sheet1Xml = buildWorksheetXml(colWidths, cells, merges, rowHeights);

  // Sheet 2: Cheat-sheet of {{...}} placeholders
  const guideCells: StarterCell[] = [
    { r: 0, c: 0, v: 'DANH SÁCH MÃ THÔNG SỐ TỰ ĐỘNG {{...}} DÙNG TRONG MẪU IN EXCEL', s: 1 },
    { r: 1, c: 0, v: 'Bạn copy mã cột A dán vào ô bất kỳ bên trang MauIn. Dòng nào chứa mã [Dòng lặp bảng] sẽ tự động lặp theo số phụ tùng/công việc.', s: 2 },
    { r: 3, c: 0, v: 'Mã thông số', s: 6 },
    { r: 3, c: 1, v: 'Ý nghĩa hiển thị khi in phiếu', s: 6 }
  ];
  EXCEL_PLACEHOLDER_GUIDE.forEach((g, idx) => {
    guideCells.push({ r: 4 + idx, c: 0, v: g.code, s: 8 });
    guideCells.push({ r: 4 + idx, c: 1, v: g.desc, s: 8 });
  });
  const sheet2Xml = buildWorksheetXml(
    [26, 68],
    guideCells,
    [
      { sr: 0, sc: 0, er: 0, ec: 1 },
      { sr: 1, sc: 0, er: 1, ec: 1 }
    ],
    { 0: 24, 3: 22 }
  );

  const enc = new TextEncoder();
  return buildStoredZip([
    {
      name: '[Content_Types].xml',
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`)
    },
    {
      name: '_rels/.rels',
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`)
    },
    {
      name: 'xl/workbook.xml',
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="MauIn" sheetId="1" r:id="rId1"/>
    <sheet name="MaThongSo" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`)
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`)
    },
    {
      name: 'xl/styles.xml',
      data: enc.encode(STARTER_STYLES_XML)
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: enc.encode(sheet1Xml)
    },
    {
      name: 'xl/worksheets/sheet2.xml',
      data: enc.encode(sheet2Xml)
    }
  ]);
}
