import { GarageProfile, PrintDocType, PrintTemplateConfig } from '../types';
import { formatDateTimeVN, formatDateVN, formatNumber, moneyToVietnameseWords } from './format';
import { renderExcelTemplateToHtml } from './excelTemplate';

export const DEFAULT_PROFILE: GarageProfile = {
  name: 'GARA Ô TÔ CỦA BẠN',
  subtitle: 'Chuyên sửa chữa - bảo dưỡng - đồng sơn ô tô các loại',
  address: 'Địa chỉ gara (vào Cài đặt để sửa)',
  phone: '0900 000 000',
  hotline: '',
  email: '',
  website: '',
  taxCode: '',
  bankName: '',
  bankAccount: '',
  bankOwner: '',
  logoDataUrl: '',
  headerBannerDataUrl: '',
  qrDataUrl: '',
  defaultMarkupPercent: 25,
  defaultVatRate: 8,
  quoteValidityDays: 7,
  defaultWarrantyNote: 'Phụ tùng thay thế được bảo hành theo tiêu chuẩn nhà sản xuất. Tiền công sửa chữa bảo hành 03 tháng hoặc 5.000 km tùy điều kiện nào đến trước.'
};

export const DOC_TYPE_LABELS: Record<PrintDocType, string> = {
  repair_order: 'Lệnh sửa chữa / Phiếu tiếp nhận xe',
  quotation: 'Báo giá sửa chữa',
  settlement: 'Quyết toán & Biên bản nghiệm thu',
  stock_receipt: 'Phiếu nhập / xuất kho',
  stock_audit: 'Biên bản kiểm kê kho',
  customer_debt: 'Biên bản đối chiếu công nợ khách hàng',
  supplier_debt: 'Biên bản đối chiếu công nợ nhà cung cấp',
  technician_commission: 'Bảng kê tiền công / hoa hồng thợ'
};

export const DEFAULT_TEMPLATES: Record<PrintDocType, PrintTemplateConfig> = {
  repair_order: {
    docType: 'repair_order',
    name: DOC_TYPE_LABELS.repair_order,
    mode: 'standard',
    title: 'LỆNH SỬA CHỮA',
    subtitle: 'Kiêm phiếu tiếp nhận xe',
    showLogo: true,
    showBanner: true,
    showQr: false,
    showTaxBreakdown: false,
    showOldPartsNote: false,
    showVehicleDetails: true,
    footerNote:
      'Quý khách vui lòng kiểm tra và mang theo tài sản cá nhân có giá trị. Gara không chịu trách nhiệm với tài sản không được ghi nhận khi tiếp nhận xe.',
    signatures: ['Khách hàng', 'Cố vấn dịch vụ', 'Kỹ thuật viên'],
    customHtml: ''
  },
  quotation: {
    docType: 'quotation',
    name: DOC_TYPE_LABELS.quotation,
    mode: 'standard',
    title: 'BÁO GIÁ SỬA CHỮA',
    subtitle: '',
    showLogo: true,
    showBanner: true,
    showQr: false,
    showTaxBreakdown: true,
    showOldPartsNote: false,
    showVehicleDetails: true,
    footerNote:
      'Báo giá có giá trị trong {{hieu_luc}} ngày. Giá trên đã bao gồm thuế GTGT theo từng hạng mục. Các hạng mục phát sinh (nếu có) sẽ được thông báo và chỉ thực hiện khi được Quý khách đồng ý.',
    signatures: ['Khách hàng xác nhận đồng ý', 'Người lập báo giá', 'Giám đốc / Chủ gara'],
    customHtml: ''
  },
  settlement: {
    docType: 'settlement',
    name: DOC_TYPE_LABELS.settlement,
    mode: 'standard',
    title: 'QUYẾT TOÁN SỬA CHỮA',
    subtitle: 'Kiêm biên bản nghiệm thu - bàn giao xe',
    showLogo: true,
    showBanner: true,
    showQr: true,
    showTaxBreakdown: true,
    showOldPartsNote: false,
    showVehicleDetails: true,
    footerNote:
      'Khách hàng đã kiểm tra, chạy thử xe và đồng ý nghiệm thu các hạng mục sửa chữa nêu trên. Xe được bàn giao trong tình trạng hoạt động bình thường.',
    signatures: ['Khách hàng nghiệm thu', 'Kỹ thuật viên / KCS', 'Kế toán', 'Giám đốc / Chủ gara'],
    customHtml: ''
  },
  stock_receipt: {
    docType: 'stock_receipt',
    name: DOC_TYPE_LABELS.stock_receipt,
    mode: 'standard',
    title: 'PHIẾU NHẬP KHO',
    subtitle: '',
    showLogo: true,
    showBanner: false,
    showQr: false,
    showTaxBreakdown: true,
    showOldPartsNote: false,
    showVehicleDetails: false,
    footerNote: '',
    signatures: ['Người giao hàng', 'Thủ kho', 'Kế toán', 'Chủ gara'],
    customHtml: ''
  },
  stock_audit: {
    docType: 'stock_audit',
    name: DOC_TYPE_LABELS.stock_audit,
    mode: 'standard',
    title: 'BIÊN BẢN KIỂM KÊ KHO PHỤ TÙNG',
    subtitle: '',
    showLogo: true,
    showBanner: false,
    showQr: false,
    showTaxBreakdown: false,
    showOldPartsNote: false,
    showVehicleDetails: false,
    footerNote: 'Các bên đã cùng kiểm đếm thực tế và thống nhất số liệu nêu trên.',
    signatures: ['Thủ kho', 'Người kiểm kê', 'Kế toán', 'Chủ gara'],
    customHtml: ''
  },
  customer_debt: {
    docType: 'customer_debt',
    name: DOC_TYPE_LABELS.customer_debt,
    mode: 'standard',
    title: 'BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ',
    subtitle: '',
    showLogo: true,
    showBanner: true,
    showQr: true,
    showTaxBreakdown: false,
    showOldPartsNote: false,
    showVehicleDetails: false,
    footerNote:
      'Đề nghị Quý khách kiểm tra, xác nhận và phản hồi trong vòng 07 ngày kể từ ngày nhận biên bản. Quá thời hạn trên, số liệu được coi là đã thống nhất.',
    signatures: ['Đại diện khách hàng', 'Kế toán gara', 'Giám đốc / Chủ gara'],
    customHtml: ''
  },
  supplier_debt: {
    docType: 'supplier_debt',
    name: DOC_TYPE_LABELS.supplier_debt,
    mode: 'standard',
    title: 'BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ',
    subtitle: '',
    showLogo: true,
    showBanner: true,
    showQr: false,
    showTaxBreakdown: false,
    showOldPartsNote: false,
    showVehicleDetails: false,
    footerNote: 'Hai bên cùng thống nhất số liệu công nợ nêu trên.',
    signatures: ['Đại diện nhà cung cấp', 'Kế toán gara', 'Giám đốc / Chủ gara'],
    customHtml: ''
  },
  technician_commission: {
    docType: 'technician_commission',
    name: DOC_TYPE_LABELS.technician_commission,
    mode: 'standard',
    title: 'BẢNG KÊ TIỀN CÔNG / HOA HỒNG KỸ THUẬT VIÊN',
    subtitle: '',
    showLogo: true,
    showBanner: false,
    showQr: false,
    showTaxBreakdown: false,
    showOldPartsNote: false,
    showVehicleDetails: false,
    footerNote: '',
    signatures: ['Kỹ thuật viên', 'Kế toán', 'Chủ gara'],
    customHtml: ''
  }
};

export const PLACEHOLDER_DOCS: { key: string; desc: string }[] = [
  { key: 'noi_dung', desc: 'TOÀN BỘ nội dung chuẩn của phiếu (thông tin + bảng + tổng tiền) — dùng để đảm bảo không thiếu thông số' },
  { key: 'dau_trang', desc: 'Khối đầu trang chuẩn (logo + thông tin gara)' },
  { key: 'logo', desc: 'Ảnh logo gara (thẻ <img>)' },
  { key: 'banner', desc: 'Ảnh banner tiêu đề (thẻ <img>)' },
  { key: 'qr', desc: 'Ảnh mã QR thanh toán (thẻ <img>)' },
  { key: 'ten_gara', desc: 'Tên gara' },
  { key: 'slogan_gara', desc: 'Dòng giới thiệu / slogan' },
  { key: 'dia_chi_gara', desc: 'Địa chỉ gara' },
  { key: 'sdt_gara', desc: 'Điện thoại / hotline gara' },
  { key: 'email_gara', desc: 'Email / website gara' },
  { key: 'mst_gara', desc: 'Mã số thuế gara' },
  { key: 'ngan_hang', desc: 'Thông tin tài khoản ngân hàng' },
  { key: 'tieu_de', desc: 'Tiêu đề phiếu' },
  { key: 'tieu_de_phu', desc: 'Tiêu đề phụ' },
  { key: 'so_phieu', desc: 'Số phiếu / mã chứng từ' },
  { key: 'ngay', desc: 'Ngày lập phiếu' },
  { key: 'thong_tin', desc: 'Khối thông tin khách hàng/xe/nhà cung cấp' },
  { key: 'khach_hang', desc: 'Tên khách hàng / đối tác' },
  { key: 'sdt_khach', desc: 'Điện thoại khách hàng' },
  { key: 'dia_chi_khach', desc: 'Địa chỉ khách hàng' },
  { key: 'mst_khach', desc: 'Mã số thuế khách hàng' },
  { key: 'bien_so', desc: 'Biển số xe' },
  { key: 'hieu_xe', desc: 'Hãng / dòng xe' },
  { key: 'so_khung', desc: 'Số khung (VIN)' },
  { key: 'so_may', desc: 'Số máy' },
  { key: 'odo', desc: 'Số km ODO' },
  { key: 'bang_chi_tiet', desc: 'Bảng chi tiết đầy đủ (vật tư + nhân công + gia công / hàng hóa)' },
  { key: 'bang_vat_tu', desc: 'Bảng riêng phụ tùng - vật tư' },
  { key: 'bang_nhan_cong', desc: 'Bảng riêng tiền công' },
  { key: 'bang_gia_cong', desc: 'Bảng riêng gia công ngoài' },
  { key: 'bang_tong', desc: 'Khối tổng tiền (trước thuế, VAT 8%, VAT 10%, chiết khấu, tổng)' },
  { key: 'cong_truoc_thue', desc: 'Cộng tiền trước thuế' },
  { key: 'tong_vat_8', desc: 'Tiền thuế VAT 8%' },
  { key: 'tong_vat_10', desc: 'Tiền thuế VAT 10%' },
  { key: 'chiet_khau', desc: 'Chiết khấu' },
  { key: 'tong_cong', desc: 'Tổng tiền thanh toán' },
  { key: 'da_thanh_toan', desc: 'Đã thanh toán' },
  { key: 'con_no', desc: 'Còn phải thanh toán / dư nợ' },
  { key: 'so_tien_bang_chu', desc: 'Số tiền bằng chữ' },
  { key: 'bao_hanh', desc: 'Ghi chú bảo hành' },
  { key: 'ghi_chu_cuoi', desc: 'Ghi chú cuối phiếu' },
  { key: 'chu_ky', desc: 'Khối chữ ký' }
];

// ============================================================
// HTML helpers
// ============================================================

export const esc = (s: any) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (n: any) => Math.round(Number(n || 0)).toLocaleString('vi-VN');
const qtyFmt = (n: any) => formatNumber(Number(n || 0), 3);

const BASE_CSS = `
  @page { size: A4; margin: 10mm 11mm 12mm 11mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Times New Roman', Times, serif; font-size: 12.5px; color: #111; margin: 0; }
  .doc { width: 100%; }
  .hdr { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #1e3a8a; padding-bottom: 8px; margin-bottom: 10px; }
  .hdr img.logo { max-height: 70px; max-width: 120px; object-fit: contain; }
  .hdr .gi { flex: 1; }
  .hdr .gname { font-size: 17px; font-weight: bold; color: #1e3a8a; text-transform: uppercase; }
  .hdr .gsub { font-style: italic; font-size: 12px; color: #333; }
  .hdr .gline { font-size: 12px; }
  .banner { width: 100%; max-height: 130px; object-fit: contain; margin-bottom: 8px; display:block; }
  .title { text-align: center; margin: 8px 0 2px; font-size: 20px; font-weight: bold; letter-spacing: .5px; }
  .subtitle { text-align: center; font-style: italic; margin-bottom: 2px; }
  .meta { text-align: center; font-size: 12px; margin-bottom: 10px; }
  table.info { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  table.info td { padding: 2px 4px; vertical-align: top; }
  table.info td.k { white-space: nowrap; color: #333; width: 1%; }
  table.info td.v { font-weight: 600; }
  table.grid { width: 100%; border-collapse: collapse; margin: 4px 0 8px; }
  table.grid th, table.grid td { border: 1px solid #555; padding: 3px 4px; }
  table.grid th { background: #e8edf7; font-size: 11.5px; text-align: center; }
  table.grid td.r { text-align: right; white-space: nowrap; }
  table.grid td.c { text-align: center; }
  table.grid tr.sec td { background: #f3f4f6; font-weight: bold; }
  table.grid tr.sum td { font-weight: bold; background: #fafafa; }
  table.totals { margin-left: auto; border-collapse: collapse; min-width: 52%; }
  table.totals td { padding: 2px 6px; }
  table.totals td.r { text-align: right; white-space: nowrap; font-weight: 600; }
  table.totals tr.grand td { font-size: 14px; font-weight: bold; border-top: 1.5px solid #111; color: #b91c1c; }
  .words { font-style: italic; margin: 4px 0 8px; }
  .box { border: 1px dashed #777; padding: 6px 8px; margin: 6px 0; }
  .note { font-size: 12px; margin: 6px 0; white-space: pre-line; }
  .sign { display: flex; justify-content: space-around; margin-top: 18px; text-align: center; page-break-inside: avoid; }
  .sign div { flex: 1; }
  .sign b { display: block; }
  .sign i { font-size: 11px; }
  .sign .space { height: 70px; }
  .right-date { text-align: right; font-style: italic; margin-top: 10px; }
  .qr { display: flex; gap: 10px; align-items: center; border: 1px solid #ccc; padding: 6px; margin-top: 6px; page-break-inside: avoid; }
  .qr img { width: 105px; height: 105px; object-fit: contain; }
  .chk { font-family: 'Segoe UI Symbol', 'Arial Unicode MS', sans-serif; }
  .neg { color: #b91c1c; }
  .pos { color: #047857; }
  .muted { color: #555; }
  @media screen { body { background: #e5e7eb; } .doc { background: white; max-width: 210mm; margin: 12px auto; padding: 12mm; box-shadow: 0 2px 8px rgba(0,0,0,.15);} }
`;

function wrapHtml(content: string, title: string, extraCss = '') {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title>
  <style>${BASE_CSS}${extraCss}</style></head><body><div class="doc">${content}</div></body></html>`;
}

function headerHtml(p: GarageProfile, t: PrintTemplateConfig) {
  if (t.showBanner && p.headerBannerDataUrl) {
    return `<img class="banner" src="${p.headerBannerDataUrl}"/>`;
  }
  const lines: string[] = [];
  if (p.address) lines.push(`Địa chỉ: ${esc(p.address)}`);
  const phones = [p.phone, p.hotline].filter(Boolean).join(' - ');
  if (phones) lines.push(`Điện thoại: ${esc(phones)}`);
  const contacts = [p.email, p.website].filter(Boolean).join(' - ');
  if (contacts) lines.push(`Email/Web: ${esc(contacts)}`);
  if (p.taxCode) lines.push(`Mã số thuế: ${esc(p.taxCode)}`);
  return `<div class="hdr">
    ${t.showLogo && p.logoDataUrl ? `<img class="logo" src="${p.logoDataUrl}"/>` : ''}
    <div class="gi">
      <div class="gname">${esc(p.name)}</div>
      ${p.subtitle ? `<div class="gsub">${esc(p.subtitle)}</div>` : ''}
      ${lines.map((l) => `<div class="gline">${l}</div>`).join('')}
    </div>
  </div>`;
}

function signaturesHtml(sigs: string[]) {
  if (!sigs?.length) return '';
  return `<div class="sign">${sigs
    .map((s) => `<div><b>${esc(s)}</b><i>(Ký, ghi rõ họ tên)</i><div class="space"></div></div>`)
    .join('')}</div>`;
}

function bankLine(p: GarageProfile) {
  if (!p.bankAccount) return '';
  return `STK: <b>${esc(p.bankAccount)}</b>${p.bankName ? ' - ' + esc(p.bankName) : ''}${p.bankOwner ? ' - Chủ TK: ' + esc(p.bankOwner) : ''}`;
}

function qrHtml(p: GarageProfile, t: PrintTemplateConfig, content = '') {
  if (!t.showQr || (!p.qrDataUrl && !p.bankAccount)) return '';
  return `<div class="qr">${p.qrDataUrl ? `<img src="${p.qrDataUrl}"/>` : ''}<div><b>Thông tin thanh toán chuyển khoản</b><br/>${bankLine(
    p
  )}${content ? '<br/>' + content : ''}</div></div>`;
}

function longDate(dateStr?: string) {
  const d = dateStr ? new Date(dateStr.slice(0, 10) + 'T00:00:00') : new Date();
  if (isNaN(d.getTime())) return '';
  return `Ngày ${String(d.getDate()).padStart(2, '0')} tháng ${String(d.getMonth() + 1).padStart(2, '0')} năm ${d.getFullYear()}`;
}

function replaceVars(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_m, k) => (vars[k] !== undefined ? vars[k] : ''));
}

// ============================================================
// Document assembly
// ============================================================

interface Built {
  vars: Record<string, string>;
  body: string; // main content without header/title/signatures
  landscape?: boolean;
  fileName: string;
}

function buildExcelLineItems(docType: PrintDocType, data: any, opts: any = {}): Record<string, string>[] {
  if (!data) return [];
  if (docType === 'repair_order' || docType === 'quotation' || docType === 'settlement') {
    return (data.items || []).map((i: any) => ({
      _kind: i.item_type || 'part',
      loai_hang: i.item_type === 'part' ? 'Phụ tùng' : i.item_type === 'outsource' ? 'Gia công' : 'Nhân công',
      ma_hang: i.part_sku || '',
      ten_hang: i.name || '',
      dvt: i.unit || '',
      so_luong: qtyFmt(i.qty),
      don_gia: money(i.unit_price),
      ck_pt: Number(i.discount_pct) ? formatNumber(i.discount_pct) + '%' : '',
      thanh_tien: money(i.line_before_tax),
      vat: formatNumber(i.vat_rate) + '%',
      tien_vat_dong: money(i.line_vat),
      tong_dong: money(i.line_total),
      bao_hanh_dong: i.warranty || '',
      ktv: i.technician_name || '',
      ghi_chu_dong: ''
    }));
  }
  if (docType === 'stock_receipt') {
    return (data.items || []).map((i: any) => ({
      _kind: 'part',
      loai_hang: 'Phụ tùng',
      ma_hang: i.part_sku || '',
      ten_hang: i.part_name || '',
      dvt: i.input_unit || '',
      so_luong: qtyFmt(i.input_qty),
      don_gia: money(i.unit_price),
      ck_pt: '',
      thanh_tien: money(i.line_before_tax),
      vat: formatNumber(i.vat_rate) + '%',
      tien_vat_dong: money(i.line_vat),
      tong_dong: money(i.line_total),
      bao_hanh_dong: '',
      ktv: '',
      ghi_chu_dong: ''
    }));
  }
  if (docType === 'stock_audit') {
    const blank = !!opts?.countSheet;
    const hideSystem = blank && opts?.hideSystem;
    const list = (data.items || []).filter((i: any) =>
      opts?.onlyDiff ? i.actual_qty !== null && Math.abs(i.diff_qty) > 0.0001 : true
    );
    return list.map((i: any) => ({
      _kind: 'part',
      ma_hang: i.part_sku || '',
      ten_hang: i.part_name || '',
      vi_tri: i.location || '',
      dvt: i.unit || '',
      so_luong: blank ? '' : i.actual_qty === null ? '' : qtyFmt(i.actual_qty),
      ton_so: hideSystem ? '' : qtyFmt(i.system_qty),
      dang_tren_xe: Number(i.on_ro_qty) ? qtyFmt(i.on_ro_qty) : '',
      thuc_te: blank ? '' : i.actual_qty === null ? '' : qtyFmt(i.actual_qty),
      chenh_lech:
        blank || i.actual_qty === null || !i.diff_qty ? '' : (i.diff_qty > 0 ? '+' : '') + qtyFmt(i.diff_qty),
      gia_tri_lech: blank || !i.diff_value ? '' : money(i.diff_value),
      ghi_chu_dong: i.reason || ''
    }));
  }
  if (docType === 'customer_debt' || docType === 'supplier_debt') {
    return (data.entries || []).map((x: any) => ({
      _kind: 'debt',
      ngay_ct: formatDateVN(x.date),
      so_ct: x.code || '',
      ma_hang: x.code || '',
      bien_so_dong: x.plate || '',
      dien_giai: `${x.type_label ? x.type_label + ': ' : ''}${x.description || ''}`,
      ten_hang: `${x.type_label ? x.type_label + ': ' : ''}${x.description || ''}`,
      tang: x.increase ? money(x.increase) : '',
      giam: x.decrease ? money(x.decrease) : '',
      du_luy_ke: money(x.balance),
      thanh_tien: money(x.balance)
    }));
  }
  if (docType === 'technician_commission') {
    return (data.lines || []).map((l: any) => ({
      _kind: 'labor',
      ktv: l.technician_name || '',
      ngay_qt: formatDateVN(l.completed_at),
      ma_lenh: l.ro_code || '',
      ma_hang: l.ro_code || '',
      bien_so_dong: l.plate || '',
      ten_hang: l.name || '',
      thanh_tien: money(l.line_before_tax),
      muc_hh: l.commission_type === 'fixed' ? 'Khoán' : formatNumber(l.commission_value) + '%',
      tien_hh: money(l.commission_amount),
      tong_dong: money(l.commission_amount)
    }));
  }
  return [];
}

function assemble(
  p: GarageProfile,
  t: PrintTemplateConfig,
  b: Built,
  docType: PrintDocType,
  rawData: any,
  opts: any = {}
): string {
  const header = headerHtml(p, t);
  const footerNote = replaceVars(t.footerNote || '', { ...b.vars, hieu_luc: String(p.quoteValidityDays || 7) });
  const sig = signaturesHtml(t.signatures);
  const vars: Record<string, string> = {
    ...b.vars,
    dau_trang: header,
    logo: p.logoDataUrl ? `<img src="${p.logoDataUrl}" style="max-height:72px"/>` : '',
    banner: p.headerBannerDataUrl ? `<img src="${p.headerBannerDataUrl}" style="width:100%"/>` : '',
    qr: p.qrDataUrl ? `<img src="${p.qrDataUrl}" style="width:105px;height:105px"/>` : '',
    ten_gara: esc(p.name),
    slogan_gara: esc(p.subtitle),
    dia_chi_gara: esc(p.address),
    sdt_gara: esc([p.phone, p.hotline].filter(Boolean).join(' - ')),
    email_gara: esc([p.email, p.website].filter(Boolean).join(' - ')),
    mst_gara: esc(p.taxCode),
    ngan_hang: bankLine(p),
    tieu_de: esc(t.title),
    tieu_de_phu: esc(t.subtitle),
    ghi_chu_cuoi: esc(footerNote),
    ngay_thang_nam: longDate(b.vars.ngay_iso),
    chu_ky: sig,
    noi_dung: b.body,
    hieu_luc: String(p.quoteValidityDays || 7)
  };
  if (t.mode === 'custom_excel' && t.excelTemplate) {
    return renderExcelTemplateToHtml(t.excelTemplate, vars, buildExcelLineItems(docType, rawData, opts), {
      title: t.title,
      landscape: !!t.excelLandscape || !!b.landscape
    });
  }
  if (t.mode === 'custom_html' && t.customHtml?.trim()) {
    const html = replaceVars(t.customHtml, vars);
    if (/<html/i.test(html)) return html;
    return wrapHtml(html, t.title);
  }
  const content = `
    ${header}
    <div class="title">${esc(t.title)}</div>
    ${t.subtitle ? `<div class="subtitle">${esc(t.subtitle)}</div>` : ''}
    <div class="meta">Số: <b>${b.vars.so_phieu || ''}</b> &nbsp;&nbsp; ${b.vars.ngay ? 'Ngày: ' + b.vars.ngay : ''}</div>
    ${b.body}
    ${footerNote ? `<div class="note">${esc(footerNote)}</div>` : ''}
    <div class="right-date">${longDate(b.vars.ngay_iso)}</div>
    ${sig}
  `;
  return wrapHtml(content, t.title, b.landscape ? '@page { size: A4 landscape; }' : '');
}

// ------------------------------------------------------------
// Repair order based docs
// ------------------------------------------------------------

function roInfoTable(ro: any, t: PrintTemplateConfig, extraRows: [string, string][] = []) {
  const vehicle = [ro.brand, ro.model, ro.year].filter(Boolean).join(' ');
  const rows: [string, string, string, string][] = [
    ['Khách hàng:', esc(ro.customer_name), 'Biển số xe:', `<span style="font-size:14px">${esc(ro.plate)}</span>`],
    ['Điện thoại:', esc(ro.customer_phone), 'Hãng / Dòng xe:', esc(vehicle)],
    ['Địa chỉ:', esc(ro.customer_address), 'Số km (ODO):', ro.odo_in ? formatNumber(ro.odo_in, 0) + ' km' : '']
  ];
  if (ro.customer_tax_code || t.showVehicleDetails) {
    rows.push([
      'Mã số thuế:',
      esc(ro.customer_tax_code),
      t.showVehicleDetails ? 'Số khung / Số máy:' : '',
      t.showVehicleDetails ? esc([ro.vin, ro.engine_no].filter(Boolean).join(' / ')) : ''
    ]);
  }
  for (let i = 0; i < extraRows.length; i += 2) {
    const a = extraRows[i];
    const b = extraRows[i + 1] || ['', ''];
    rows.push([a[0], a[1], b[0], b[1]]);
  }
  return `<table class="info">${rows
    .map((r) => `<tr><td class="k">${r[0]}</td><td class="v">${r[1]}</td><td class="k">${r[2]}</td><td class="v">${r[3]}</td></tr>`)
    .join('')}</table>`;
}

function itemsTable(items: any[], opts: { prices: boolean; showWarranty: boolean; showTech?: boolean }) {
  const groups: { key: string; label: string }[] = [
    { key: 'part', label: 'PHỤ TÙNG - VẬT TƯ THAY THẾ' },
    { key: 'labor', label: 'TIỀN CÔNG SỬA CHỮA - DỊCH VỤ' },
    { key: 'outsource', label: 'GIA CÔNG NGOÀI' }
  ];
  const tables: Record<string, string> = {};
  const head = opts.prices
    ? `<tr><th style="width:28px">STT</th><th>Nội dung</th><th style="width:42px">ĐVT</th><th style="width:44px">SL</th><th style="width:78px">Đơn giá</th><th style="width:38px">CK%</th><th style="width:86px">Thành tiền</th><th style="width:38px">VAT</th>${
        opts.showWarranty ? '<th style="width:80px">Bảo hành</th>' : ''
      }</tr>`
    : `<tr><th style="width:28px">STT</th><th>Nội dung công việc / phụ tùng</th><th style="width:50px">ĐVT</th><th style="width:50px">SL</th>${
        opts.showTech ? '<th style="width:120px">KTV thực hiện</th>' : ''
      }<th style="width:110px">Ghi chú</th></tr>`;
  const cols = opts.prices ? 8 + (opts.showWarranty ? 1 : 0) : 5 + (opts.showTech ? 1 : 0);
  let full = '';
  let stt = 0;
  for (const g of groups) {
    const list = items.filter((i) => i.item_type === g.key);
    if (!list.length) {
      tables[g.key] = '';
      continue;
    }
    let rows = '';
    let sub = 0;
    list.forEach((i, idx) => {
      stt++;
      sub += Number(i.line_before_tax || 0);
      rows += opts.prices
        ? `<tr><td class="c">${idx + 1}</td><td>${esc(i.name)}${i.part_sku ? ` <span class="muted">(${esc(i.part_sku)})</span>` : ''}</td><td class="c">${esc(
            i.unit
          )}</td><td class="r">${qtyFmt(i.qty)}</td><td class="r">${money(i.unit_price)}</td><td class="c">${
            Number(i.discount_pct) ? formatNumber(i.discount_pct) : ''
          }</td><td class="r">${money(i.line_before_tax)}</td><td class="c">${formatNumber(i.vat_rate)}%</td>${
            opts.showWarranty ? `<td class="c">${esc(i.warranty)}</td>` : ''
          }</tr>`
        : `<tr><td class="c">${idx + 1}</td><td>${esc(i.name)}</td><td class="c">${esc(i.unit)}</td><td class="r">${qtyFmt(i.qty)}</td>${
            opts.showTech ? `<td>${esc(i.technician_name || '')}</td>` : ''
          }<td></td></tr>`;
    });
    const secRow = `<tr class="sec"><td colspan="${cols}">${g.label}</td></tr>`;
    const subRow = opts.prices
      ? `<tr class="sum"><td colspan="6" class="r">Cộng ${g.label.toLowerCase()} (trước thuế):</td><td class="r">${money(sub)}</td><td colspan="${
          cols - 7
        }"></td></tr>`
      : '';
    full += secRow + rows + subRow;
    tables[g.key] = `<table class="grid"><thead>${head}</thead><tbody>${secRow}${rows}${subRow}</tbody></table>`;
  }
  void stt;
  const fullTable = `<table class="grid"><thead>${head}</thead><tbody>${full || `<tr><td colspan="${cols}" class="c muted">Chưa có hạng mục</td></tr>`}</tbody></table>`;
  return { fullTable, parts: tables.part || '', labor: tables.labor || '', outsource: tables.outsource || '' };
}

function totalsTable(o: {
  subtotal: number;
  vat8: number;
  vat10: number;
  vatOther?: number;
  discount: number;
  total: number;
  paid?: number;
  debt?: number;
  showTax: boolean;
  showPaid?: boolean;
}) {
  const rows: string[] = [];
  rows.push(`<tr><td>Cộng tiền hàng/dịch vụ trước thuế:</td><td class="r">${money(o.subtotal)}</td></tr>`);
  if (o.showTax) {
    if (o.vat8) rows.push(`<tr><td>Tiền thuế GTGT 8%:</td><td class="r">${money(o.vat8)}</td></tr>`);
    if (o.vat10) rows.push(`<tr><td>Tiền thuế GTGT 10%:</td><td class="r">${money(o.vat10)}</td></tr>`);
    if (o.vatOther) rows.push(`<tr><td>Tiền thuế GTGT khác:</td><td class="r">${money(o.vatOther)}</td></tr>`);
  } else {
    const v = o.vat8 + o.vat10 + (o.vatOther || 0);
    if (v) rows.push(`<tr><td>Tiền thuế GTGT:</td><td class="r">${money(v)}</td></tr>`);
  }
  if (o.discount) rows.push(`<tr><td>Chiết khấu / giảm giá:</td><td class="r">- ${money(o.discount)}</td></tr>`);
  rows.push(`<tr class="grand"><td>TỔNG CỘNG THANH TOÁN:</td><td class="r">${money(o.total)} đ</td></tr>`);
  if (o.showPaid) {
    rows.push(`<tr><td>Đã thanh toán:</td><td class="r">${money(o.paid)}</td></tr>`);
    rows.push(`<tr><td><b>Còn phải thanh toán:</b></td><td class="r" style="color:#b91c1c">${money(o.debt)} đ</td></tr>`);
  }
  return `<table class="totals">${rows.join('')}</table>`;
}

function roVars(ro: any): Record<string, string> {
  const totalVat = Number(ro.vat_8_amount || 0) + Number(ro.vat_10_amount || 0) + Number(ro.other_vat_amount || 0);
  return {
    so_phieu: esc(ro.code),
    ngay: formatDateVN(ro.received_at),
    ngay_iso: (ro.received_at || '').slice(0, 10),
    gio_vao: formatDateTimeVN(ro.received_at),
    hen_giao: formatDateTimeVN(ro.promised_at),
    ngay_hoan_thanh: formatDateTimeVN(ro.completed_at),
    khach_hang: esc(ro.customer_name),
    sdt_khach: esc(ro.customer_phone),
    dia_chi_khach: esc(ro.customer_address),
    mst_khach: esc(ro.customer_tax_code),
    bien_so: esc(ro.plate),
    hieu_xe: esc([ro.brand, ro.model, ro.year].filter(Boolean).join(' ')),
    so_khung: esc(ro.vin),
    so_may: esc(ro.engine_no),
    odo: ro.odo_in ? formatNumber(ro.odo_in, 0) : '',
    muc_xang: esc(ro.fuel_level || ''),
    co_van: esc(ro.advisor_name || ''),
    ktv_chinh: esc(ro.lead_tech_name || ''),
    tinh_trang_xe: esc(ro.vehicle_condition || ''),
    yeu_cau_khach: esc(ro.customer_request || ''),
    chan_doan: esc(ro.diagnosis || ''),
    cong_truoc_thue: money(ro.subtotal_before_tax),
    tong_vat_8: money(ro.vat_8_amount),
    tong_vat_10: money(ro.vat_10_amount),
    tong_vat: money(totalVat),
    chiet_khau: money(ro.discount_amount),
    tong_cong: money(ro.total_amount),
    da_thanh_toan: money(ro.paid_amount),
    con_no: money(ro.debt_amount),
    so_tien_bang_chu: esc(moneyToVietnameseWords(ro.total_amount)),
    bao_hanh: esc(ro.warranty_note || '')
  };
}

function buildRepairOrder(ro: any, p: GarageProfile, t: PrintTemplateConfig): Built {
  const vars = roVars(ro);
  const info = roInfoTable(ro, t, [
    ['Mức nhiên liệu:', esc(ro.fuel_level)],
    ['Hẹn giao xe:', esc(ro.promised_at ? ro.promised_at.replace('T', ' ').split(' ').reverse().join(' ').replace(/(\d{4})-(\d{2})-(\d{2})/, '$3/$2/$1') : '')],
    ['Cố vấn dịch vụ:', esc(ro.advisor_name)],
    ['KTV phụ trách:', esc(ro.lead_tech_name || '')]
  ]);
  const tbl = itemsTable(ro.items || [], { prices: false, showWarranty: false, showTech: true });
  const body = `${info}
    <div class="box"><b>Tình trạng xe khi tiếp nhận:</b> ${esc(ro.vehicle_condition) || '................................................'}</div>
    <div class="box"><b>Yêu cầu của khách hàng:</b><br/>${esc(ro.customer_request).replace(/\n/g, '<br/>') || '<br/><br/>'}</div>
    ${ro.diagnosis ? `<div class="box"><b>Chẩn đoán kỹ thuật:</b><br/>${esc(ro.diagnosis).replace(/\n/g, '<br/>')}</div>` : ''}
    ${(ro.items || []).length ? '<b>Hạng mục công việc dự kiến:</b>' + tbl.fullTable : ''}`;
  return {
    vars: { ...vars, thong_tin: info, bang_chi_tiet: tbl.fullTable, bang_vat_tu: tbl.parts, bang_nhan_cong: tbl.labor, bang_gia_cong: tbl.outsource },
    body,
    fileName: `LenhSuaChua_${ro.code}_${ro.plate}.pdf`
  };
}

function buildQuotation(ro: any, p: GarageProfile, t: PrintTemplateConfig): Built {
  const vars = roVars(ro);
  const info = roInfoTable(ro, t, ro.customer_request ? [['Yêu cầu sửa chữa:', esc(ro.customer_request)]] : []);
  const tbl = itemsTable(ro.items || [], { prices: true, showWarranty: true });
  const totals = totalsTable({
    subtotal: ro.subtotal_before_tax,
    vat8: ro.vat_8_amount,
    vat10: ro.vat_10_amount,
    vatOther: ro.other_vat_amount,
    discount: ro.discount_amount,
    total: ro.total_amount,
    showTax: t.showTaxBreakdown
  });
  const words = `<div class="words">Bằng chữ: <b>${esc(moneyToVietnameseWords(ro.total_amount))}</b></div>`;
  const body = `${info}${tbl.fullTable}${totals}${words}${qrHtml(p, t)}`;
  return {
    vars: {
      ...vars,
      ngay: formatDateVN(new Date().toISOString()),
      ngay_iso: new Date().toISOString().slice(0, 10),
      thong_tin: info,
      bang_chi_tiet: tbl.fullTable,
      bang_vat_tu: tbl.parts,
      bang_nhan_cong: tbl.labor,
      bang_gia_cong: tbl.outsource,
      bang_tong: totals + words
    },
    body,
    fileName: `BaoGia_${ro.code}_${ro.plate}.pdf`
  };
}

function buildSettlement(ro: any, p: GarageProfile, t: PrintTemplateConfig): Built {
  const vars = roVars(ro);
  const info = roInfoTable(ro, t, [
    ['Ngày nhận xe:', formatDateVN(ro.received_at)],
    ['Ngày hoàn thành:', formatDateVN(ro.completed_at)]
  ]);
  const tbl = itemsTable(ro.items || [], { prices: true, showWarranty: true });
  const totals = totalsTable({
    subtotal: ro.subtotal_before_tax,
    vat8: ro.vat_8_amount,
    vat10: ro.vat_10_amount,
    vatOther: ro.other_vat_amount,
    discount: ro.discount_amount,
    total: ro.total_amount,
    paid: ro.paid_amount,
    debt: ro.debt_amount,
    showTax: t.showTaxBreakdown,
    showPaid: true
  });
  const words = `<div class="words">Tổng cộng bằng chữ: <b>${esc(moneyToVietnameseWords(ro.total_amount))}</b></div>`;
  const warranty = ro.warranty_note || p.defaultWarrantyNote;
  const warrantyHtml = warranty ? `<div class="note"><b>Bảo hành:</b> ${esc(warranty)}</div>` : '';
  const body = `${info}${tbl.fullTable}${totals}${words}${warrantyHtml}${qrHtml(
    p,
    t,
    ro.debt_amount > 0 ? `Nội dung CK: <b>${esc(ro.plate)} ${esc(ro.code)}</b> — Số tiền: <b>${money(ro.debt_amount)} đ</b>` : ''
  )}`;
  return {
    vars: {
      ...vars,
      ngay: formatDateVN(ro.completed_at || ro.received_at),
      ngay_iso: (ro.completed_at || ro.received_at || '').slice(0, 10),
      thong_tin: info,
      bang_chi_tiet: tbl.fullTable,
      bang_vat_tu: tbl.parts,
      bang_nhan_cong: tbl.labor,
      bang_gia_cong: tbl.outsource,
      bang_tong: totals + words,
      phu_tung_cu: '',
      bao_hanh: esc(warranty)
    },
    body,
    fileName: `QuyetToan_${ro.code}_${ro.plate}.pdf`
  };
}

// ------------------------------------------------------------
// Stock docs
// ------------------------------------------------------------

export const TX_TYPE_LABELS: Record<string, string> = {
  import_supplier: 'Nhập mua từ NCC',
  import_direct_ro: 'Nhập nóng - xuất thẳng cho xe',
  return_to_supplier: 'Xuất trả hàng NCC',
  export_retail: 'Xuất kho khác (bán lẻ/nội bộ/hủy)',
  export_ro: 'Xuất cho lệnh sửa chữa',
  return_from_ro: 'Hoàn trả từ lệnh sửa chữa',
  audit_adjust: 'Điều chỉnh kiểm kê',
  opening: 'Tồn đầu kỳ'
};

const TX_TITLES: Record<string, string> = {
  import_supplier: 'PHIẾU NHẬP KHO',
  import_direct_ro: 'PHIẾU NHẬP KHO (XUẤT THẲNG CHO XE)',
  return_to_supplier: 'PHIẾU XUẤT TRẢ HÀNG NHÀ CUNG CẤP',
  export_retail: 'PHIẾU XUẤT KHO'
};

function buildStockReceipt(tx: any, p: GarageProfile, t: PrintTemplateConfig): Built {
  const info = `<table class="info">
    <tr><td class="k">Loại phiếu:</td><td class="v">${esc(TX_TYPE_LABELS[tx.tx_type])}</td><td class="k">Số HĐ/phiếu NCC:</td><td class="v">${esc(
    tx.supplier_invoice_no
  )}</td></tr>
    ${
      tx.supplier_name
        ? `<tr><td class="k">Nhà cung cấp:</td><td class="v">${esc(tx.supplier_name)}</td><td class="k">MST:</td><td class="v">${esc(
            tx.supplier_tax_code
          )}</td></tr><tr><td class="k">Địa chỉ:</td><td class="v">${esc(tx.supplier_address)}</td><td class="k">Điện thoại:</td><td class="v">${esc(
            tx.supplier_phone
          )}</td></tr>`
        : ''
    }
    ${
      tx.repair_order_code
        ? `<tr><td class="k">Xuất thẳng cho lệnh:</td><td class="v">${esc(tx.repair_order_code)}</td><td class="k">Biển số:</td><td class="v">${esc(
            tx.vehicle_plate
          )}</td></tr>`
        : ''
    }
    ${tx.notes ? `<tr><td class="k">Diễn giải:</td><td class="v" colspan="3">${esc(tx.notes)}</td></tr>` : ''}
  </table>`;
  let rows = '';
  (tx.items || []).forEach((i: any, idx: number) => {
    const conv = Number(i.conversion_rate) > 1 ? `<br/><span class="muted">= ${qtyFmt(i.base_qty)} ${esc(i.base_unit || '')}</span>` : '';
    rows += `<tr><td class="c">${idx + 1}</td><td>${esc(i.part_sku)}</td><td>${esc(i.part_name)}</td><td class="c">${esc(
      i.input_unit
    )}</td><td class="r">${qtyFmt(i.input_qty)}${conv}</td><td class="r">${money(i.unit_price)}</td><td class="r">${money(
      i.line_before_tax
    )}</td><td class="c">${formatNumber(i.vat_rate)}%</td><td class="r">${money(i.line_total)}</td></tr>`;
  });
  const table = `<table class="grid"><thead><tr><th style="width:28px">STT</th><th style="width:90px">Mã hàng</th><th>Tên phụ tùng / vật tư</th><th style="width:48px">ĐVT</th><th style="width:70px">Số lượng</th><th style="width:80px">Đơn giá</th><th style="width:90px">Thành tiền</th><th style="width:40px">VAT</th><th style="width:92px">Tổng có thuế</th></tr></thead><tbody>${rows}</tbody></table>`;
  const isImport = tx.tx_type === 'import_supplier' || tx.tx_type === 'import_direct_ro';
  const totals = totalsTable({
    subtotal: tx.subtotal_before_tax,
    vat8: tx.vat_8_amount,
    vat10: tx.vat_10_amount,
    discount: tx.discount_amount,
    total: tx.total_amount,
    paid: tx.paid_amount,
    debt: tx.debt_amount,
    showTax: t.showTaxBreakdown,
    showPaid: isImport
  });
  const words = `<div class="words">Bằng chữ: <b>${esc(moneyToVietnameseWords(tx.total_amount))}</b></div>`;
  return {
    vars: {
      so_phieu: esc(tx.code),
      ngay: formatDateVN(tx.tx_date),
      ngay_iso: tx.tx_date,
      khach_hang: esc(tx.supplier_name || ''),
      loai_phieu_kho: esc(TX_TYPE_LABELS[tx.tx_type] || ''),
      so_hd_ncc: esc(tx.supplier_invoice_no || ''),
      yeu_cau_khach: esc(tx.notes || ''),
      thong_tin: info,
      bang_chi_tiet: table,
      bang_tong: totals + words,
      cong_truoc_thue: money(tx.subtotal_before_tax),
      tong_vat_8: money(tx.vat_8_amount),
      tong_vat_10: money(tx.vat_10_amount),
      tong_vat: money(Number(tx.vat_8_amount || 0) + Number(tx.vat_10_amount || 0)),
      chiet_khau: money(tx.discount_amount),
      tong_cong: money(tx.total_amount),
      da_thanh_toan: money(tx.paid_amount),
      con_no: money(tx.debt_amount),
      so_tien_bang_chu: esc(moneyToVietnameseWords(tx.total_amount))
    },
    body: info + table + totals + words,
    fileName: `${tx.code}.pdf`
  };
}

function buildStockAudit(a: any, p: GarageProfile, t: PrintTemplateConfig, opts: any = {}): Built {
  const blank = !!opts.countSheet;
  const hideSystem = blank && opts.hideSystem;
  const items = (a.items || []).filter((i: any) => (opts.onlyDiff ? i.actual_qty !== null && Math.abs(i.diff_qty) > 0.0001 : true));
  let rows = '';
  let totalPlus = 0;
  let totalMinus = 0;
  items.forEach((i: any, idx: number) => {
    if (i.diff_value > 0) totalPlus += i.diff_value;
    else totalMinus += i.diff_value;
    rows += `<tr><td class="c">${idx + 1}</td><td>${esc(i.part_sku)}</td><td>${esc(i.part_name)}</td><td class="c">${esc(
      i.location || ''
    )}</td><td class="c">${esc(i.unit)}</td>${hideSystem ? '' : `<td class="r">${qtyFmt(i.system_qty)}</td>`}<td class="r">${
      Number(i.on_ro_qty) ? qtyFmt(i.on_ro_qty) : ''
    }</td><td class="r">${blank ? '' : i.actual_qty === null ? '' : qtyFmt(i.actual_qty)}</td>${
      blank
        ? '<td></td>'
        : `<td class="r ${i.diff_qty < 0 ? 'neg' : i.diff_qty > 0 ? 'pos' : ''}">${
            i.actual_qty === null || !i.diff_qty ? '' : (i.diff_qty > 0 ? '+' : '') + qtyFmt(i.diff_qty)
          }</td><td class="r">${i.diff_value ? money(i.diff_value) : ''}</td><td>${esc(i.reason || '')}</td>`
    }</tr>`;
  });
  const head = `<tr><th style="width:28px">STT</th><th style="width:85px">Mã hàng</th><th>Tên phụ tùng</th><th style="width:55px">Vị trí</th><th style="width:40px">ĐVT</th>${
    hideSystem ? '' : '<th style="width:58px">Tồn sổ sách</th>'
  }<th style="width:55px">Đang trên xe</th><th style="width:60px">Thực tế</th>${
    blank ? '<th style="width:120px">Ghi chú</th>' : '<th style="width:55px">Chênh lệch</th><th style="width:80px">Giá trị lệch</th><th style="width:100px">Lý do</th>'
  }</tr>`;
  const table = `<table class="grid"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
  const info = `<table class="info"><tr><td class="k">Phạm vi kiểm kê:</td><td class="v">${esc(
    a.scope_category || 'Toàn bộ kho'
  )}</td><td class="k">Người kiểm kê:</td><td class="v">${esc(a.auditor_name)}</td></tr>
  <tr><td class="k">Trạng thái:</td><td class="v">${a.status === 'balanced' ? 'Đã cân bằng kho' : 'Đang kiểm kê'}</td><td class="k">Số mã hàng:</td><td class="v">${items.length}</td></tr></table>
  ${blank ? '<div class="note"><i>Cột "Đang trên xe" là số lượng đã xuất cho các xe đang sửa trong xưởng (không nằm trên kệ).</i></div>' : ''}`;
  const sum = blank
    ? ''
    : `<table class="totals"><tr><td>Tổng giá trị thừa:</td><td class="r pos">${money(totalPlus)}</td></tr><tr><td>Tổng giá trị thiếu:</td><td class="r neg">${money(
        totalMinus
      )}</td></tr><tr class="grand"><td>Chênh lệch thuần:</td><td class="r">${money(totalPlus + totalMinus)} đ</td></tr></table>`;
  return {
    vars: {
      so_phieu: esc(a.code),
      ngay: formatDateVN(a.audit_date),
      ngay_iso: a.audit_date,
      pham_vi_kk: esc(a.scope_category || 'Toàn bộ kho'),
      nguoi_kiem_ke: esc(a.auditor_name || ''),
      thong_tin: info,
      bang_chi_tiet: table,
      bang_tong: sum
    },
    body: info + table + sum,
    fileName: `${blank ? 'PhieuDem_' : 'BienBanKiemKe_'}${a.code}.pdf`
  };
}

// ------------------------------------------------------------
// Debt statement
// ------------------------------------------------------------

function buildDebtStatement(st: any, p: GarageProfile, t: PrintTemplateConfig): Built {
  const e = st.entity;
  const isCustomer = st.entityType === 'customer';
  const partyA = `<table class="info">
    <tr><td class="k"><b>BÊN A:</b></td><td class="v" colspan="3">${esc(p.name)}</td></tr>
    <tr><td class="k">Địa chỉ:</td><td class="v">${esc(p.address)}</td><td class="k">MST:</td><td class="v">${esc(p.taxCode)}</td></tr>
    <tr><td class="k">Điện thoại:</td><td class="v" colspan="3">${esc([p.phone, p.hotline].filter(Boolean).join(' - '))}</td></tr>
    <tr><td class="k"><b>BÊN B:</b></td><td class="v" colspan="3">${esc(e.name)} ${e.code ? `(${esc(e.code)})` : ''}</td></tr>
    <tr><td class="k">Địa chỉ:</td><td class="v">${esc(e.address)}</td><td class="k">MST:</td><td class="v">${esc(e.tax_code)}</td></tr>
    <tr><td class="k">Điện thoại:</td><td class="v">${esc(e.phone)}</td><td class="k">${isCustomer ? 'Xe:' : 'Người liên hệ:'}</td><td class="v">${
    isCustomer ? esc((e.vehicles || []).map((v: any) => v.plate).join(', ')) : esc(e.contact_person || '')
  }</td></tr>
  </table>
  <div class="note">Hai bên cùng tiến hành đối chiếu công nợ ${
    isCustomer ? 'dịch vụ sửa chữa, bảo dưỡng xe' : 'mua bán phụ tùng, vật tư, dịch vụ gia công'
  } từ ngày <b>${formatDateVN(st.fromDate)}</b> đến ngày <b>${formatDateVN(st.toDate)}</b> như sau:</div>`;
  let rows = `<tr class="sum"><td colspan="${isCustomer ? 5 : 4}">Số dư đầu kỳ</td><td class="r"></td><td class="r"></td><td class="r">${money(
    st.openingBalance
  )}</td></tr>`;
  st.entries.forEach((x: any, idx: number) => {
    rows += `<tr><td class="c">${idx + 1}</td><td class="c">${formatDateVN(x.date)}</td><td>${esc(x.code)}</td>${
      isCustomer ? `<td class="c">${esc(x.plate || '')}</td>` : ''
    }<td>${esc(x.type_label)}: ${esc(x.description)}</td><td class="r">${x.increase ? money(x.increase) : ''}</td><td class="r">${
      x.decrease ? money(x.decrease) : ''
    }</td><td class="r">${money(x.balance)}</td></tr>`;
  });
  rows += `<tr class="sum"><td colspan="${isCustomer ? 5 : 4}" class="r">Cộng phát sinh trong kỳ</td><td class="r">${money(
    st.totalIncrease
  )}</td><td class="r">${money(st.totalDecrease)}</td><td></td></tr>`;
  rows += `<tr class="sum"><td colspan="${isCustomer ? 5 : 4}" class="r">SỐ DƯ CUỐI KỲ</td><td></td><td></td><td class="r" style="color:#b91c1c">${money(
    st.closingBalance
  )}</td></tr>`;
  const table = `<table class="grid"><thead><tr><th style="width:28px">STT</th><th style="width:70px">Ngày</th><th style="width:95px">Chứng từ</th>${
    isCustomer ? '<th style="width:75px">Biển số</th>' : ''
  }<th>Diễn giải</th><th style="width:85px">${isCustomer ? 'Phát sinh nợ' : 'Phát sinh tăng'}</th><th style="width:85px">${
    isCustomer ? 'Đã thanh toán' : 'Đã trả / giảm'
  }</th><th style="width:90px">Số dư</th></tr></thead><tbody>${rows}</tbody></table>`;
  const closing = st.closingBalance;
  const summary = `<div class="box">
    Số dư đầu kỳ: <b>${money(st.openingBalance)} đ</b> &nbsp;|&nbsp; Phát sinh tăng: <b>${money(st.totalIncrease)} đ</b> &nbsp;|&nbsp; Đã thanh toán: <b>${money(
    st.totalDecrease
  )} đ</b><br/>
    <b>Tính đến ngày ${formatDateVN(st.toDate)}, ${
    isCustomer ? (closing >= 0 ? 'Bên B còn nợ Bên A' : 'Bên A còn nợ Bên B') : closing >= 0 ? 'Bên A còn nợ Bên B' : 'Bên B còn nợ Bên A'
  } số tiền: <span style="color:#b91c1c;font-size:14px">${money(Math.abs(closing))} đồng</span></b><br/>
    <i>Bằng chữ: ${esc(moneyToVietnameseWords(Math.abs(closing)))}</i></div>`;
  const qr = isCustomer && closing > 0 ? qrHtml(p, t, `Nội dung CK: <b>${esc(e.code || '')} TT cong no</b> — Số tiền: <b>${money(closing)} đ</b>`) : '';
  return {
    vars: {
      so_phieu: `DCCN-${esc(e.code || e.id)}-${st.toDate.replace(/-/g, '')}`,
      ngay: formatDateVN(st.toDate),
      ngay_iso: st.toDate,
      tu_ngay: formatDateVN(st.fromDate),
      den_ngay: formatDateVN(st.toDate),
      du_dau_ky: money(st.openingBalance),
      tong_phat_sinh_tang: money(st.totalIncrease),
      tong_da_thanh_toan: money(st.totalDecrease),
      du_cuoi_ky: money(closing),
      khach_hang: esc(e.name),
      sdt_khach: esc(e.phone),
      dia_chi_khach: esc(e.address),
      mst_khach: esc(e.tax_code),
      thong_tin: partyA,
      bang_chi_tiet: table,
      bang_tong: summary,
      tong_cong: money(closing),
      con_no: money(closing),
      so_tien_bang_chu: esc(moneyToVietnameseWords(Math.abs(closing)))
    },
    body: partyA + table + summary + qr,
    fileName: `DoiChieuCongNo_${(e.code || '') + '_' + (e.name || '').replace(/[^\p{L}\p{N}]+/gu, '_')}_${st.toDate}.pdf`
  };
}

function buildCommission(rep: any, p: GarageProfile, t: PrintTemplateConfig): Built {
  let html = '';
  const groups: Record<string, any[]> = {};
  for (const l of rep.lines) (groups[l.technician_name] = groups[l.technician_name] || []).push(l);
  let grand = 0;
  for (const name of Object.keys(groups)) {
    const list = groups[name];
    let rows = '';
    let sumLabor = 0;
    let sumCom = 0;
    list.forEach((l, i) => {
      sumLabor += l.line_before_tax;
      sumCom += l.commission_amount;
      rows += `<tr><td class="c">${i + 1}</td><td class="c">${formatDateVN(l.completed_at)}</td><td>${esc(l.ro_code)}</td><td class="c">${esc(
        l.plate
      )}</td><td>${esc(l.name)}</td><td class="r">${money(l.line_before_tax)}</td><td class="c">${
        l.commission_type === 'fixed' ? 'Khoán' : formatNumber(l.commission_value) + '%'
      }</td><td class="r">${money(l.commission_amount)}</td></tr>`;
    });
    grand += sumCom;
    html += `<div style="margin-top:8px"><b>Kỹ thuật viên: ${esc(name)}</b></div>
    <table class="grid"><thead><tr><th style="width:28px">STT</th><th style="width:70px">Ngày QT</th><th style="width:95px">Lệnh SC</th><th style="width:75px">Biển số</th><th>Hạng mục</th><th style="width:85px">Tiền công</th><th style="width:50px">Mức</th><th style="width:85px">Được hưởng</th></tr></thead>
    <tbody>${rows}<tr class="sum"><td colspan="5" class="r">Cộng</td><td class="r">${money(sumLabor)}</td><td></td><td class="r">${money(
      sumCom
    )}</td></tr></tbody></table>`;
  }
  const info = `<div class="note">Kỳ tính: từ ngày <b>${formatDateVN(rep.fromDate)}</b> đến ngày <b>${formatDateVN(rep.toDate)}</b></div>`;
  const total = `<table class="totals"><tr class="grand"><td>TỔNG TIỀN CÔNG / HOA HỒNG:</td><td class="r">${money(grand)} đ</td></tr></table>
  <div class="words">Bằng chữ: <b>${esc(moneyToVietnameseWords(grand))}</b></div>`;
  return {
    vars: {
      so_phieu: `HH-${rep.toDate.replace(/-/g, '')}`,
      ngay: formatDateVN(rep.toDate),
      ngay_iso: rep.toDate,
      tu_ngay: formatDateVN(rep.fromDate),
      den_ngay: formatDateVN(rep.toDate),
      tong_cong: money(grand),
      so_tien_bang_chu: esc(moneyToVietnameseWords(grand)),
      bang_chi_tiet: html,
      bang_tong: total,
      thong_tin: info
    },
    body: info + (html || '<div class="note">Không có dữ liệu trong kỳ.</div>') + total,
    fileName: `HoaHongTho_${rep.fromDate}_${rep.toDate}.pdf`
  };
}

// ============================================================
// Public API
// ============================================================

export function buildDocument(
  docType: PrintDocType,
  data: any,
  profile: GarageProfile,
  template: PrintTemplateConfig,
  opts: any = {}
): { html: string; fileName: string; landscape: boolean } {
  const t = { ...DEFAULT_TEMPLATES[docType], ...template };
  let built: Built;
  switch (docType) {
    case 'repair_order':
      built = buildRepairOrder(data, profile, t);
      break;
    case 'quotation':
      built = buildQuotation(data, profile, t);
      break;
    case 'settlement':
      built = buildSettlement(data, profile, t);
      break;
    case 'stock_receipt':
      built = buildStockReceipt(data, profile, { ...t, title: t.title === DEFAULT_TEMPLATES.stock_receipt.title ? TX_TITLES[data.tx_type] || t.title : t.title });
      t.title = t.title === DEFAULT_TEMPLATES.stock_receipt.title ? TX_TITLES[data.tx_type] || t.title : t.title;
      break;
    case 'stock_audit':
      built = buildStockAudit(data, profile, t, opts);
      if (opts.countSheet) {
        t.title = 'PHIẾU ĐẾM KIỂM KÊ KHO';
        t.signatures = ['Người đếm', 'Thủ kho'];
        t.footerNote = '';
      }
      break;
    case 'customer_debt':
    case 'supplier_debt':
      built = buildDebtStatement(data, profile, t);
      break;
    case 'technician_commission':
      built = buildCommission(data, profile, t);
      break;
    default:
      throw new Error('Loại phiếu không hỗ trợ');
  }
  const isLandscape = t.mode === 'custom_excel' ? !!t.excelLandscape || !!built.landscape : !!built.landscape;
  return { html: assemble(profile, t, built, docType, data, opts), fileName: built.fileName, landscape: isLandscape };
}

/** Generic report (tables) with garage header — used for XNT, revenue, debt summary... */
export function buildReportHtml(
  profile: GarageProfile,
  title: string,
  subtitle: string,
  bodyHtml: string,
  opts: { landscape?: boolean; signatures?: string[] } = {}
) {
  const t = { ...DEFAULT_TEMPLATES.stock_audit, showBanner: false };
  const content = `${headerHtml(profile, t)}<div class="title">${esc(title)}</div>${
    subtitle ? `<div class="subtitle">${esc(subtitle)}</div>` : ''
  }<div style="height:6px"></div>${bodyHtml}<div class="right-date">${longDate()}</div>${signaturesHtml(
    opts.signatures || ['Người lập biểu', 'Kế toán', 'Chủ gara']
  )}`;
  return wrapHtml(content, title, opts.landscape ? '@page { size: A4 landscape; }' : '');
}

export function sampleCustomTemplate(docType: PrintDocType) {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>{{tieu_de}}</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { font-family: 'Times New Roman', serif; font-size: 13px; color:#111; }
  .top { display:flex; align-items:center; gap:16px; border-bottom: 3px double #b91c1c; padding-bottom:8px; }
  .top .name { font-size: 20px; font-weight:bold; color:#b91c1c; }
  h1 { text-align:center; margin: 10px 0 0; font-size: 22px; }
  .sub { text-align:center; font-style: italic; }
  table.grid { width:100%; border-collapse: collapse; }
  table.grid th, table.grid td { border:1px solid #444; padding:3px 4px; }
  table.grid th { background:#fde8e8; }
  td.r { text-align:right; } td.c { text-align:center; }
  table.info { width:100%; } table.info td.v { font-weight: bold; }
  table.totals { margin-left:auto; } table.totals td.r { text-align:right; font-weight:bold; }
  table.totals tr.grand td { color:#b91c1c; font-size:15px; border-top: 1px solid #111; }
  .box { border:1px dashed #888; padding:6px; margin:6px 0; }
  .sign { display:flex; justify-content:space-around; text-align:center; margin-top:20px; }
  .sign div { flex:1 } .sign .space { height:70px }
  .qr img { width:100px; }
</style>
</head>
<body>
  <!-- MẪU PHIẾU TÙY CHỈNH: ${DOC_TYPE_LABELS[docType]}
       Bạn có thể sửa giao diện tùy ý. Các mã {{...}} sẽ được phần mềm tự động điền dữ liệu.
       Gợi ý: giữ lại {{thong_tin}}, {{bang_chi_tiet}}, {{bang_tong}} (hoặc {{noi_dung}}) để đảm bảo đầy đủ thông số. -->
  <div class="top">
    {{logo}}
    <div>
      <div class="name">{{ten_gara}}</div>
      <div><i>{{slogan_gara}}</i></div>
      <div>Địa chỉ: {{dia_chi_gara}}</div>
      <div>Điện thoại: {{sdt_gara}} &nbsp; MST: {{mst_gara}}</div>
    </div>
  </div>
  <h1>{{tieu_de}}</h1>
  <div class="sub">{{tieu_de_phu}}</div>
  <div class="sub">Số: <b>{{so_phieu}}</b> — Ngày: {{ngay}}</div>
  <br/>
  {{thong_tin}}
  {{bang_chi_tiet}}
  {{bang_tong}}
  {{phu_tung_cu}}
  <p><i>{{ghi_chu_cuoi}}</i></p>
  {{chu_ky}}
</body>
</html>`;
}
