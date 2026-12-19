import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Settings,
  Upload,
  Download,
  RotateCcw,
  Save,
  Database,
  FolderOpen,
  Trash2,
  FileText,
  RefreshCw,
  CloudDownload,
  FileSpreadsheet,
  Image as ImageIcon
} from 'lucide-react';
import { api, native } from '../api';
import { GarageProfile, PrintDocType, PrintTemplateConfig } from '../types';
import { Field, Modal, NumberInput, PageHeader, VatPicker, useConfirm, useDebouncedValue, useToast } from '../components/ui';
import {
  buildDocument,
  DEFAULT_TEMPLATES,
  DOC_TYPE_LABELS,
  PLACEHOLDER_DOCS,
  sampleCustomTemplate
} from '../utils/print';
import { formatCurrency, formatDateVN, todayISO } from '../utils/format';
import {
  base64ToUint8,
  buildSampleExcelTemplateBytes,
  EXCEL_PLACEHOLDER_GUIDE,
  parseExcelTemplateBuffer,
  uint8ToBase64
} from '../utils/excelTemplate';

export function SettingsPage({
  profile,
  templates,
  onSaveProfile,
  onSaveTemplates
}: {
  profile: GarageProfile;
  templates: Record<PrintDocType, PrintTemplateConfig>;
  onSaveProfile: (p: GarageProfile) => Promise<void>;
  onSaveTemplates: (t: Record<PrintDocType, PrintTemplateConfig>) => Promise<void>;
}) {
  const { notify } = useToast();
  const confirm = useConfirm();
  const tplUploadRef = useRef<HTMLInputElement>(null);
  const excelTplUploadRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<'garage' | 'templates' | 'vat_memory' | 'backup'>('garage');
  const [formProfile, setFormProfile] = useState<GarageProfile>(profile);
  const [formTemplates, setFormTemplates] = useState<Record<PrintDocType, PrintTemplateConfig>>(templates);
  const [selectedDocType, setSelectedDocType] = useState<PrintDocType>('quotation');

  // VAT memory list
  const [vatRows, setVatRows] = useState<any[]>([]);
  // DB info & GitHub OTA Updater
  const [dbInfo, setDbInfo] = useState<{ path: string; dir: string; version: string } | null>(null);
  const [githubRepo, setGithubRepo] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<any>(null);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [keepLaborOnReset, setKeepLaborOnReset] = useState(true);
  const [keepCatalogsOnReset, setKeepCatalogsOnReset] = useState(false);

  useEffect(() => {
    setFormProfile(profile);
  }, [profile]);

  useEffect(() => {
    setFormTemplates(templates);
  }, [templates]);

  useEffect(() => {
    if (tab === 'vat_memory') api<any[]>('listVatMemory').then(setVatRows);
    if (tab === 'backup') {
      native().dbInfo().then(setDbInfo);
      native()
        .updaterConfig()
        .then((cfg) => setGithubRepo(cfg.repo || ''));
    }
  }, [tab]);

  useEffect(() => {
    return native().onUpdaterProgress((pct) => setDownloadPct(pct));
  }, []);

  const handleImageUpload = (key: 'logoDataUrl' | 'headerBannerDataUrl' | 'qrDataUrl') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setFormProfile((p) => ({ ...p, [key]: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const currentTpl = formTemplates[selectedDocType] || DEFAULT_TEMPLATES[selectedDocType];
  const debouncedTpl = useDebouncedValue(currentTpl, 300);
  const debouncedProfile = useDebouncedValue(formProfile, 300);
  const updateCurrentTpl = (patch: Partial<PrintTemplateConfig>) => {
    setFormTemplates((prev) => ({
      ...prev,
      [selectedDocType]: { ...prev[selectedDocType], ...patch }
    }));
  };

  // Sample data for Live A4 Print Template Preview
  const samplePreviewHtml = useMemo(() => {
    const sampleRo = {
      code: 'LSC2612-001',
      received_at: todayISO() + ' 08:30:00',
      completed_at: todayISO() + ' 16:45:00',
      promised_at: todayISO() + 'T17:00',
      customer_name: 'Công ty CP Vận tải Mẫu Minh Anh',
      customer_phone: '0909 123 456',
      customer_address: 'Số 168 Nguyễn Văn Linh, Hà Nội',
      customer_tax_code: '0108889999',
      plate: '30H-888.68',
      brand: 'Toyota',
      model: 'Camry 2.5Q',
      year: '2022',
      vin: 'JTNB11HK903123456',
      engine_no: 'A25A-987654',
      odo_in: 42500,
      fuel_level: '1/2',
      advisor_name: 'Nguyễn Minh Quân',
      lead_tech_name: 'Nguyễn Văn Hùng',
      vehicle_condition: 'Xước nhẹ cản trước bên phụ',
      customer_request: 'Bảo dưỡng cấp 40.000 km, kiểm tra phanh trước',
      diagnosis: 'Thay dầu máy, lọc nhớt, má phanh trước + láng đĩa',
      old_parts_action: 'returned_to_customer',
      old_parts_note: 'Đã đóng hộp để cốp sau',
      warranty_note: debouncedProfile.defaultWarrantyNote,
      subtotal_before_tax: 2520000,
      vat_8_amount: 141600,
      vat_10_amount: 75000,
      other_vat_amount: 0,
      discount_amount: 0,
      total_amount: 2736600,
      paid_amount: 2000000,
      debt_amount: 736600,
      items: [
        { item_type: 'part', part_sku: 'NHOT-5W30', name: 'Dầu nhớt tổng hợp 5W-30', unit: 'Lít', qty: 4.5, unit_price: 166667, discount_pct: 0, vat_rate: 10, line_before_tax: 750000, line_vat: 75000, line_total: 825000, warranty: '' },
        { item_type: 'part', part_sku: 'MAPHANH-CAM', name: 'Má phanh trước Toyota Camry', unit: 'Bộ', qty: 1, unit_price: 1120000, discount_pct: 0, vat_rate: 8, line_before_tax: 1120000, line_vat: 89600, line_total: 1209600, warranty: '6 tháng / 10.000 km' },
        { item_type: 'labor', name: 'Công bảo dưỡng & thay má phanh', unit: 'Lần', qty: 1, unit_price: 350000, discount_pct: 0, vat_rate: 8, line_before_tax: 350000, line_vat: 28000, line_total: 378000, technician_name: 'Nguyễn Văn Hùng', warranty: '3 tháng' },
        { item_type: 'outsource', name: 'Láng 2 đĩa phanh trước', unit: 'Bộ', qty: 1, unit_price: 300000, discount_pct: 0, vat_rate: 8, line_before_tax: 300000, line_vat: 24000, line_total: 324000, warranty: '' }
      ]
    };

    try {
      if (selectedDocType === 'repair_order' || selectedDocType === 'quotation' || selectedDocType === 'settlement') {
        return buildDocument(selectedDocType, sampleRo, debouncedProfile, debouncedTpl).html;
      }
      if (selectedDocType === 'stock_receipt') {
        return buildDocument(
          'stock_receipt',
          {
            code: 'PN2612-001',
            tx_type: 'import_supplier',
            supplier_name: 'Công ty Phụ tùng Thành Phát',
            supplier_tax_code: '0101234567',
            supplier_address: 'Số 12 Phố Huế, Hà Nội',
            supplier_phone: '024 3999 8888',
            supplier_invoice_no: 'HĐ 001588',
            tx_date: todayISO(),
            subtotal_before_tax: 5200000,
            vat_8_amount: 416000,
            vat_10_amount: 0,
            discount_amount: 0,
            total_amount: 5616000,
            paid_amount: 3000000,
            debt_amount: 2616000,
            items: [
              { part_sku: 'LOC-NHOT', part_name: 'Lọc nhớt Toyota chính hãng', input_unit: 'Cái', conversion_rate: 1, input_qty: 20, base_qty: 20, unit_price: 65000, vat_rate: 8, line_before_tax: 1300000, line_total: 1404000 },
              { part_sku: 'MAPHANH-TR', part_name: 'Má phanh trước Vios', input_unit: 'Bộ', conversion_rate: 1, input_qty: 7.5, base_qty: 7.5, unit_price: 520000, vat_rate: 8, line_before_tax: 3900000, line_total: 4212000 }
            ]
          },
          debouncedProfile,
          debouncedTpl
        ).html;
      }
      if (selectedDocType === 'stock_audit') {
        return buildDocument(
          'stock_audit',
          {
            code: 'KK2612-001',
            audit_date: todayISO(),
            scope_category: 'Toàn bộ kho',
            auditor_name: 'Thủ kho',
            status: 'balanced',
            items: [
              { part_sku: 'NHOT-5W30', part_name: 'Dầu nhớt Castrol 5W-30', location: 'Kệ A1', unit: 'Lít', system_qty: 189.8, on_ro_qty: 4.2, actual_qty: 189.5, diff_qty: -0.3, diff_value: -33000, reason: 'Hao hụt rót lẻ' }
            ]
          },
          debouncedProfile,
          debouncedTpl
        ).html;
      }
      if (selectedDocType === 'customer_debt' || selectedDocType === 'supplier_debt') {
        return buildDocument(
          selectedDocType,
          {
            entityType: selectedDocType === 'customer_debt' ? 'customer' : 'supplier',
            entity: { code: 'DT001', name: 'Công ty CP Vận tải Hà Thành', address: 'Mỹ Đình, Hà Nội', phone: '024 3777 6666', tax_code: '0109998887', vehicles: [{ plate: '29B-456.78' }] },
            fromDate: todayISO().slice(0, 8) + '01',
            toDate: todayISO(),
            openingBalance: 2000000,
            totalIncrease: 5400000,
            totalDecrease: 3000000,
            closingBalance: 4400000,
            entries: [
              { date: todayISO(), code: 'LSC2612-002', plate: '29B-456.78', type_label: 'Quyết toán', description: 'Bảo dưỡng xe 29B-456.78', increase: 5400000, decrease: 0, balance: 7400000 },
              { date: todayISO(), code: 'PT2612-001', plate: '29B-456.78', type_label: 'Thanh toán', description: 'Chuyển khoản đợt 1', increase: 0, decrease: 3000000, balance: 4400000 }
            ]
          },
          debouncedProfile,
          debouncedTpl
        ).html;
      }
      return buildDocument(
        'technician_commission',
        {
          fromDate: todayISO().slice(0, 8) + '01',
          toDate: todayISO(),
          lines: [
            { technician_name: 'Nguyễn Văn Hùng', completed_at: todayISO(), ro_code: 'LSC2612-001', plate: '30H-888.68', name: 'Công bảo dưỡng 40.000km', line_before_tax: 450000, commission_type: 'percent', commission_value: 30, commission_amount: 135000 }
          ]
        },
        debouncedProfile,
        debouncedTpl
      ).html;
    } catch {
      return '<html><body>Lỗi xem trước mẫu</body></html>';
    }
  }, [selectedDocType, debouncedProfile, debouncedTpl]);

  const handleUploadExcelTemplate = async (file: File) => {
    const buf = await file.arrayBuffer();
    const parsedSpec = await parseExcelTemplateBuffer(buf);
    updateCurrentTpl({
      mode: 'custom_excel',
      excelTemplate: parsedSpec,
      excelFileBase64: uint8ToBase64(new Uint8Array(buf)),
      excelFileName: file.name
    });
    notify(`Đã nạp mẫu phiếu Excel "${file.name}" (${parsedSpec.rowCount} dòng × ${parsedSpec.colCount} cột)! Bấm "Lưu tất cả Mẫu Phiếu In" để áp dụng.`);
  };

  const handleDownloadStarterExcelTemplate = async () => {
    const bytes = buildSampleExcelTemplateBytes(selectedDocType, formProfile, currentTpl);
    const res = await native().saveBinary(`Mau_${selectedDocType}_GaraPro.xlsx`, bytes, [
      { name: 'Excel Print Template (.xlsx)', extensions: ['xlsx'] }
    ]);
    if (res?.success) {
      notify('Đã tải mẫu Excel (.xlsx) về máy! Bạn mở bằng Excel để chỉnh sửa rồi bấm "Tải mẫu Excel lên".');
    }
  };

  const handleSwitchToExcelMode = async () => {
    if (currentTpl.excelTemplate) {
      updateCurrentTpl({ mode: 'custom_excel' });
      return;
    }
    const bytes = buildSampleExcelTemplateBytes(selectedDocType, formProfile, currentTpl);
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const parsedSpec = await parseExcelTemplateBuffer(buf);
    updateCurrentTpl({
      mode: 'custom_excel',
      excelTemplate: parsedSpec,
      excelFileBase64: uint8ToBase64(bytes),
      excelFileName: `Mau_${selectedDocType}_GaraPro.xlsx`
    });
  };

  const handleUploadCustomTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        await handleUploadExcelTemplate(file);
      } else if (lower.endsWith('.json')) {
        const content = await file.text();
        const parsed = JSON.parse(content);
        updateCurrentTpl({ ...parsed, docType: selectedDocType });
        notify(`Đã tải cấu hình mẫu in từ file ${file.name}!`);
      } else {
        const content = await file.text();
        updateCurrentTpl({
          mode: 'custom_html',
          customHtml: content
        });
        notify(`Đã tải mẫu phiếu HTML "${file.name}"!`);
      }
    } catch (err: any) {
      notify('Không đọc được file mẫu: ' + err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<Settings size={20} />}
        title="Cài Đặt Hệ Thống & Mẫu Phiếu In"
      />

      <div className="flex border-b bg-white px-6">
        <button className={`tab ${tab === 'garage' ? 'tab-active' : ''}`} onClick={() => setTab('garage')}>
          1. Hồ sơ Gara, Logo & QR Ngân hàng
        </button>
        <button className={`tab ${tab === 'templates' ? 'tab-active' : ''}`} onClick={() => setTab('templates')}>
          2. Tùy chỉnh & Tải lên Mẫu Phiếu In (8 loại chứng từ)
        </button>
        <button className={`tab ${tab === 'vat_memory' ? 'tab-active' : ''}`} onClick={() => setTab('vat_memory')}>
          3. Bộ nhớ Thuế VAT mặt hàng (8% / 10%)
        </button>
        <button className={`tab ${tab === 'backup' ? 'tab-active' : ''}`} onClick={() => setTab('backup')}>
          4. Sao lưu & Cập nhật từ xa (GitHub)
        </button>
      </div>

      {/* Tab 1: Garage Info */}
      {tab === 'garage' && (
        <div className="flex-1 overflow-auto p-6">
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="card p-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Tên Gara / Doanh nghiệp (*)" className="md:col-span-2">
                <input
                  className="input font-bold text-base"
                  value={formProfile.name}
                  onChange={(e) => setFormProfile({ ...formProfile, name: e.target.value })}
                />
              </Field>
              <Field label="Slogan / Chuyên ngành dưới tên Gara" className="md:col-span-2">
                <input
                  className="input"
                  value={formProfile.subtitle}
                  onChange={(e) => setFormProfile({ ...formProfile, subtitle: e.target.value })}
                />
              </Field>
              <Field label="Địa chỉ xưởng / Văn phòng" className="md:col-span-2">
                <input
                  className="input"
                  value={formProfile.address}
                  onChange={(e) => setFormProfile({ ...formProfile, address: e.target.value })}
                />
              </Field>
              <Field label="Số điện thoại chính">
                <input
                  className="input"
                  value={formProfile.phone}
                  onChange={(e) => setFormProfile({ ...formProfile, phone: e.target.value })}
                />
              </Field>
              <Field label="Hotline Cứu hộ / CSKH">
                <input
                  className="input"
                  value={formProfile.hotline}
                  onChange={(e) => setFormProfile({ ...formProfile, hotline: e.target.value })}
                />
              </Field>
              <Field label="Mã số thuế Gara">
                <input
                  className="input"
                  value={formProfile.taxCode}
                  onChange={(e) => setFormProfile({ ...formProfile, taxCode: e.target.value })}
                />
              </Field>
              <Field label="Email / Website">
                <input
                  className="input"
                  value={formProfile.email}
                  onChange={(e) => setFormProfile({ ...formProfile, email: e.target.value })}
                />
              </Field>

              <div className="md:col-span-2 border-t pt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <Field label="Ngân hàng thụ hưởng">
                  <input
                    className="input"
                    placeholder="VD: Vietcombank - CN Hà Nội"
                    value={formProfile.bankName}
                    onChange={(e) => setFormProfile({ ...formProfile, bankName: e.target.value })}
                  />
                </Field>
                <Field label="Số tài khoản">
                  <input
                    className="input font-mono font-bold"
                    value={formProfile.bankAccount}
                    onChange={(e) => setFormProfile({ ...formProfile, bankAccount: e.target.value })}
                  />
                </Field>
                <Field label="Tên chủ tài khoản">
                  <input
                    className="input"
                    value={formProfile.bankOwner}
                    onChange={(e) => setFormProfile({ ...formProfile, bankOwner: e.target.value })}
                  />
                </Field>
              </div>

              <div className="md:col-span-2 border-t pt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <Field label="Thuế VAT mặc định mặt hàng mới">
                  <div className="pt-1">
                    <VatPicker
                      compact={false}
                      value={formProfile.defaultVatRate ?? 8}
                      onChange={(v) => setFormProfile({ ...formProfile, defaultVatRate: v })}
                    />
                  </div>
                </Field>
                <Field label="% Lợi nhuận gợi ý Giá bán khi nhập mã mới">
                  <NumberInput
                    value={formProfile.defaultMarkupPercent}
                    onChange={(v) => setFormProfile({ ...formProfile, defaultMarkupPercent: v })}
                  />
                </Field>
                <Field label="Số ngày hiệu lực Báo giá">
                  <NumberInput
                    decimals={0}
                    value={formProfile.quoteValidityDays}
                    onChange={(v) => setFormProfile({ ...formProfile, quoteValidityDays: v })}
                  />
                </Field>
              </div>

              <Field label="Điều khoản bảo hành mặc định trên phiếu Quyết toán" className="md:col-span-2">
                <textarea
                  rows={2}
                  className="input"
                  value={formProfile.defaultWarrantyNote}
                  onChange={(e) => setFormProfile({ ...formProfile, defaultWarrantyNote: e.target.value })}
                />
              </Field>
            </div>

            {/* Image uploads: Logo, Header Banner, Bank QR */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                { key: 'logoDataUrl' as const, title: '1. Logo Gara' },
                { key: 'headerBannerDataUrl' as const, title: '2. Ảnh Banner Tiêu đề' },
                { key: 'qrDataUrl' as const, title: '3. Ảnh Mã QR Ngân hàng' }
              ].map((box) => (
                <div key={box.key} className="card p-4 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="font-bold text-slate-800">{box.title}</div>
                  </div>
                  <div className="flex h-32 items-center justify-center rounded border bg-slate-50 p-2">
                    {formProfile[box.key] ? (
                      <img src={formProfile[box.key]} alt={box.title} className="max-h-28 object-contain" />
                    ) : (
                      <div className="flex flex-col items-center text-xs text-slate-400">
                        <ImageIcon size={24} />
                        <span>Chưa tải ảnh</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="btn-outline cursor-pointer text-xs flex-1">
                      <Upload size={14} /> Tải ảnh lên
                      <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload(box.key)} />
                    </label>
                    {formProfile[box.key] && (
                      <button
                        className="btn-ghost text-xs text-rose-600"
                        onClick={() => setFormProfile({ ...formProfile, [box.key]: '' })}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                className="btn-primary px-6 py-2"
                onClick={async () => {
                  await onSaveProfile(formProfile);
                  notify('Đã lưu thông tin Gara & hình ảnh mẫu in!');
                }}
              >
                <Save size={16} /> Lưu thông tin Gara
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Customizable & Uploadable Print Templates with Live Preview */}
      {tab === 'templates' && (
        <div className="flex flex-1 min-h-0 overflow-hidden p-4 gap-4">
          {/* Left Editor */}
          <div className="flex w-[490px] shrink-0 flex-col overflow-auto rounded-lg border bg-white p-4 space-y-4">
            <Field label="Chọn loại mẫu phiếu cần tùy chỉnh / tải lên">
              <select
                className="input font-bold text-blue-700"
                value={selectedDocType}
                onChange={(e) => setSelectedDocType(e.target.value as PrintDocType)}
              >
                {(Object.keys(DOC_TYPE_LABELS) as PrintDocType[]).map((k) => (
                  <option key={k} value={k}>
                    {DOC_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </Field>

            {/* Upload / Download Template Buttons */}
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
              <div className="text-xs font-bold text-emerald-900">Tùy chỉnh mẫu phiếu in bằng File Excel (.xlsx):</div>
              <div className="flex flex-wrap gap-1.5">
                <input
                  ref={excelTplUploadRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={handleUploadCustomTemplate}
                />
                <input
                  ref={tplUploadRef}
                  type="file"
                  accept=".xlsx,.xls,.html,.htm,.json"
                  className="hidden"
                  onChange={handleUploadCustomTemplate}
                />
                <button
                  type="button"
                  className="btn-success py-1 text-xs"
                  onClick={() => excelTplUploadRef.current?.click()}
                >
                  <Upload size={13} /> Tải mẫu Excel lên (.xlsx)
                </button>
                <button
                  type="button"
                  className="btn-outline bg-white py-1 text-xs"
                  onClick={handleDownloadStarterExcelTemplate}
                >
                  <FileSpreadsheet size={13} /> Tải mẫu Excel gốc về sửa (.xlsx)
                </button>
                <button
                  type="button"
                  className="btn-ghost py-1 text-xs text-rose-600"
                  onClick={async () => {
                    if (!(await confirm({ message: 'Khôi phục mẫu phiếu này về mặc định chuẩn?' }))) return;
                    setFormTemplates((prev) => ({ ...prev, [selectedDocType]: { ...DEFAULT_TEMPLATES[selectedDocType] } }));
                  }}
                >
                  <RotateCcw size={13} /> Mặc định
                </button>
              </div>
            </div>

            <Field label="Chế độ biểu mẫu">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateCurrentTpl({ mode: 'standard' })}
                  className={`rounded border p-2 text-xs font-semibold ${
                    currentTpl.mode === 'standard' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'text-slate-600'
                  }`}
                >
                  1. Mẫu chuẩn
                </button>
                <button
                  type="button"
                  onClick={handleSwitchToExcelMode}
                  className={`rounded border p-2 text-xs font-semibold ${
                    currentTpl.mode === 'custom_excel'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'text-slate-600'
                  }`}
                >
                  2. Mẫu Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentTpl({
                      mode: 'custom_html',
                      customHtml: currentTpl.customHtml?.trim() || sampleCustomTemplate(selectedDocType)
                    })
                  }
                  className={`rounded border p-2 text-xs font-semibold ${
                    currentTpl.mode === 'custom_html' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'text-slate-600'
                  }`}
                >
                  3. Mẫu HTML
                </button>
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-2">
              <Field label="Tiêu đề chính trên phiếu">
                <input
                  className="input-sm font-bold"
                  value={currentTpl.title}
                  onChange={(e) => updateCurrentTpl({ title: e.target.value })}
                />
              </Field>
              <Field label="Tiêu đề phụ">
                <input
                  className="input-sm"
                  value={currentTpl.subtitle}
                  onChange={(e) => updateCurrentTpl({ subtitle: e.target.value })}
                />
              </Field>
            </div>

            {currentTpl.mode === 'standard' ? (
              <>
                <div className="grid grid-cols-2 gap-2 rounded border bg-slate-50 p-2.5 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={currentTpl.showLogo}
                      onChange={(e) => updateCurrentTpl({ showLogo: e.target.checked })}
                    />
                    Hiện Logo Gara
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={currentTpl.showBanner}
                      onChange={(e) => updateCurrentTpl({ showBanner: e.target.checked })}
                    />
                    Dùng ảnh Banner (nếu đã tải)
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={currentTpl.showQr}
                      onChange={(e) => updateCurrentTpl({ showQr: e.target.checked })}
                    />
                    Hiện mã QR chuyển khoản
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={currentTpl.showTaxBreakdown}
                      onChange={(e) => updateCurrentTpl({ showTaxBreakdown: e.target.checked })}
                    />
                    Tách dòng VAT 8% & 10%
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={currentTpl.showVehicleDetails}
                      onChange={(e) => updateCurrentTpl({ showVehicleDetails: e.target.checked })}
                    />
                    Hiện Số khung / Số máy
                  </label>
                </div>

                <Field label="Lời ghi chú / Cam kết cuối phiếu">
                  <textarea
                    rows={3}
                    className="input-sm text-xs"
                    value={currentTpl.footerNote}
                    onChange={(e) => updateCurrentTpl({ footerNote: e.target.value })}
                  />
                </Field>

                <Field label="Các cột chữ ký (ngăn cách bằng dấu phẩy)">
                  <input
                    className="input-sm text-xs"
                    value={(currentTpl.signatures || []).join(', ')}
                    onChange={(e) =>
                      updateCurrentTpl({
                        signatures: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                      })
                    }
                  />
                </Field>
              </>
            ) : currentTpl.mode === 'custom_excel' ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-emerald-200 bg-slate-50 p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      File Excel đang áp dụng:{' '}
                      <span className="text-emerald-700">{currentTpl.excelFileName || `Mau_${selectedDocType}.xlsx`}</span>
                    </span>
                    {currentTpl.excelTemplate && (
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        {currentTpl.excelTemplate.rowCount} dòng × {currentTpl.excelTemplate.colCount} cột
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="btn-success py-1 text-xs"
                      onClick={() => excelTplUploadRef.current?.click()}
                    >
                      <Upload size={13} /> Chọn file Excel đã sửa (.xlsx)
                    </button>
                    {currentTpl.excelFileBase64 && (
                      <button
                        type="button"
                        className="btn-outline bg-white py-1 text-xs"
                        onClick={async () => {
                          const bytes = base64ToUint8(currentTpl.excelFileBase64!);
                          await native().saveBinary(
                            currentTpl.excelFileName || `Mau_${selectedDocType}_DangDung.xlsx`,
                            bytes,
                            [{ name: 'Excel Print Template (.xlsx)', extensions: ['xlsx'] }]
                          );
                        }}
                      >
                        <Download size={13} /> Tải file đang dùng về sửa tiếp
                      </button>
                    )}
                  </div>

                  <label className="flex items-center gap-1.5 pt-1 font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={!!currentTpl.excelLandscape}
                      onChange={(e) => updateCurrentTpl({ excelLandscape: e.target.checked })}
                    />
                    In khổ giấy ngang (A4 Landscape)
                  </label>
                </div>

                <details className="rounded border bg-slate-50 p-2 text-xs" open>
                  <summary className="cursor-pointer font-semibold text-emerald-800">
                    Bảng mã thông số tự động {'{{...}}'} đặt trong ô Excel
                  </summary>
                  <div className="mt-2 max-h-48 overflow-auto space-y-1">
                    {EXCEL_PLACEHOLDER_GUIDE.map((p) => (
                      <div key={p.code} className="flex justify-between gap-2 border-b pb-0.5">
                        <code className="selectable font-bold text-rose-700">{p.code}</code>
                        <span className="text-right text-slate-600">{p.desc}</span>
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    className="btn-outline py-1 text-xs"
                    onClick={() => tplUploadRef.current?.click()}
                  >
                    <Upload size={13} /> Tải file .html / .json
                  </button>
                  <button
                    type="button"
                    className="btn-outline py-1 text-xs"
                    onClick={async () => {
                      const content = currentTpl.customHtml?.trim() || sampleCustomTemplate(selectedDocType);
                      await native().saveText(`Mau_${selectedDocType}_GaraPro.html`, content, [
                        { name: 'HTML Print Template', extensions: ['html'] }
                      ]);
                    }}
                  >
                    <Download size={13} /> Xuất mẫu .html
                  </button>
                </div>
                <Field label="Mã nguồn HTML mẫu phiếu">
                  <textarea
                    rows={10}
                    className="input font-mono text-xs"
                    value={currentTpl.customHtml}
                    onChange={(e) => updateCurrentTpl({ customHtml: e.target.value })}
                  />
                </Field>
                <details className="rounded border bg-slate-50 p-2 text-xs">
                  <summary className="cursor-pointer font-semibold text-blue-700">
                    Xem danh sách Mã thông số tự động {'{{...}}'} (Click chèn đầy đủ thông số)
                  </summary>
                  <div className="mt-2 max-h-40 overflow-auto space-y-1">
                    {PLACEHOLDER_DOCS.map((p) => (
                      <div key={p.key} className="flex justify-between gap-2 border-b pb-0.5">
                        <code className="font-bold text-rose-700">{`{{${p.key}}}`}</code>
                        <span className="text-slate-600 text-right">{p.desc}</span>
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            )}

            <button
              className="btn-primary w-full py-2"
              onClick={async () => {
                await onSaveTemplates(formTemplates);
                notify('Đã lưu cấu hình mẫu phiếu in!');
              }}
            >
              <Save size={16} /> Lưu tất cả Mẫu Phiếu In
            </button>
          </div>

          {/* Right Live A4 Preview */}
          <div className="flex flex-1 flex-col overflow-hidden rounded-lg border bg-slate-200">
            <div className="flex items-center justify-between border-b bg-white px-4 py-2 text-xs font-semibold text-slate-600">
              <span className="flex items-center gap-1.5">
                <FileText size={14} className="text-blue-600" /> Xem trước khổ A4: {DOC_TYPE_LABELS[selectedDocType]}
              </span>
            </div>
            <div className="flex-1 p-3">
              <iframe title="live-tpl-preview" srcDoc={samplePreviewHtml} className="h-full w-full rounded bg-white shadow" />
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: VAT Memory */}
      {tab === 'vat_memory' && (
        <div className="flex-1 overflow-auto p-6">
          <div className="mx-auto max-w-4xl space-y-3">
            <div className="card overflow-hidden">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Tên mặt hàng / Công dịch vụ đã ghi nhớ</th>
                    <th className="w-28">Loại</th>
                    <th className="w-28 text-center">Thuế ghi nhớ</th>
                    <th className="w-32 text-right">Đơn giá gần nhất</th>
                    <th className="w-36">Cập nhật lúc</th>
                    <th className="w-16"></th>
                  </tr>
                </thead>
                <tbody>
                  {vatRows.map((r) => (
                    <tr key={r.name_key}>
                      <td className="font-medium">{r.display_name}</td>
                      <td className="text-xs text-slate-500">
                        {r.item_type === 'part' ? 'Phụ tùng' : r.item_type === 'outsource' ? 'Gia công' : 'Nhân công'}
                      </td>
                      <td className="text-center">
                        <span
                          className={`badge ${
                            r.vat_rate === 10
                              ? 'border-orange-200 bg-orange-50 text-orange-700'
                              : 'border-blue-200 bg-blue-50 text-blue-700'
                          }`}
                        >
                          {r.vat_rate}%
                        </span>
                      </td>
                      <td className="text-right">{formatCurrency(r.last_price)}</td>
                      <td className="text-xs text-slate-400">{formatDateVN(r.updated_at)}</td>
                      <td className="text-right">
                        <button
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          onClick={async () => {
                            await api('deleteVatMemory', r.name_key);
                            setVatRows(await api<any[]>('listVatMemory'));
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Database Backup, Restore & Remote GitHub Auto-Update */}
      {tab === 'backup' && (
        <div className="flex-1 overflow-auto p-6 space-y-5">
          {/* Remote GitHub OTA Auto-Update Card */}
          <div className="mx-auto max-w-2xl card p-6 space-y-4 border-emerald-200">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-emerald-50 p-3 text-emerald-600">
                <CloudDownload size={24} />
              </div>
              <div>
                <div className="text-base font-bold text-slate-800">Cập nhật Phần mềm qua GitHub</div>
                <div className="text-xs text-slate-500">
                  Phiên bản hiện tại: <b>v{dbInfo?.version || '1.0.0'}</b>
                </div>
              </div>
            </div>

            <div className="flex gap-2 items-end">
              <Field label="Kho phát hành trên GitHub (owner/repository)" className="flex-1">
                <input
                  className="input font-mono text-xs"
                  placeholder="VD: ten-tai-khoan/gara-pro-desktop"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                />
              </Field>
              <button
                disabled={checkingUpdate || downloadPct !== null}
                className="btn-primary"
                onClick={async () => {
                  setCheckingUpdate(true);
                  setUpdateInfo(null);
                  try {
                    const res = await native().updaterCheck(githubRepo);
                    if (!res.ok) {
                      notify(res.error, 'error');
                    } else {
                      setUpdateInfo(res);
                      if (res.hasUpdate) notify(`Phát hiện bản cập nhật mới v${res.latestVersion}!`);
                      else notify(`Phần mềm đang ở phiên bản mới nhất (v${res.currentVersion})`);
                    }
                  } finally {
                    setCheckingUpdate(false);
                  }
                }}
              >
                <RefreshCw size={15} className={checkingUpdate ? 'animate-spin' : ''} /> Kiểm tra bản cập nhật
              </button>
            </div>

            {updateInfo && (
              <div
                className={`rounded-lg border p-3.5 text-xs space-y-2 ${
                  updateInfo.hasUpdate ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-sm">
                  <span>
                    {updateInfo.hasUpdate
                      ? `Đã có phiên bản mới: v${updateInfo.latestVersion} (${updateInfo.releaseName})`
                      : `Bạn đang dùng bản mới nhất (v${updateInfo.currentVersion})`}
                  </span>
                </div>
                {updateInfo.releaseNotes && (
                  <div className="whitespace-pre-line rounded bg-white p-2.5 text-slate-600 border">
                    {updateInfo.releaseNotes}
                  </div>
                )}
                {updateInfo.hasUpdate && updateInfo.downloadUrl && (
                  <div className="pt-1">
                    <button
                      className="btn-success"
                      onClick={async () => {
                        const res = await native().updaterInstall(updateInfo.downloadUrl, updateInfo.assetName);
                        if (res?.ok) {
                          notify('Đang tải bộ cài mới nhất trên trình duyệt Chrome. Tải xong bạn nhấp mở file để nâng cấp (giữ nguyên 100% dữ liệu)!');
                        } else {
                          notify(res?.error || 'Lỗi mở link tải', 'error');
                        }
                      }}
                    >
                      <CloudDownload size={16} /> Tải bản cài đặt mới nhất
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mx-auto max-w-2xl card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-blue-50 p-3 text-blue-600">
                <Database size={24} />
              </div>
              <div>
                <div className="text-base font-bold text-slate-800">Sao lưu & Khôi phục Dữ liệu</div>
              </div>
            </div>

            {dbInfo && (
              <div className="rounded-lg bg-slate-100 p-3 text-xs space-y-1">
                <div>
                  <b>Đường dẫn file dữ liệu hiện tại:</b> <span className="selectable font-mono">{dbInfo.path}</span>
                </div>
                <div>
                  <b>Phiên bản phần mềm:</b> {dbInfo.version}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                className="btn-primary"
                onClick={async () => {
                  const res = await native().backup();
                  if (res?.success) notify(`Đã sao lưu dữ liệu ra file: ${res.filePath}`);
                }}
              >
                <Download size={16} /> Sao lưu dữ liệu ra file (.db)
              </button>

              <button
                className="btn-warning"
                onClick={async () => {
                  if (
                    !(await confirm({
                      title: 'Khôi phục dữ liệu từ bản sao lưu',
                      message:
                        'Dữ liệu hiện tại sẽ được tự động tạo 1 bản sao dự phòng trước khi nạp file khôi phục. Bạn có muốn tiếp tục chọn file .db không?'
                    }))
                  )
                    return;
                  const res = await native().restore();
                  if (res?.success) {
                    notify('Đã khôi phục dữ liệu thành công! Đang tải lại...');
                    setTimeout(() => window.location.reload(), 800);
                  }
                }}
              >
                <Upload size={16} /> Khôi phục dữ liệu từ file (.db)
              </button>

              <button className="btn-outline" onClick={() => native().openDataFolder()}>
                <FolderOpen size={16} /> Mở thư mục chứa dữ liệu & sao lưu tự động
              </button>
            </div>

            <div className="border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/60 p-3.5">
                <div>
                  <div className="text-sm font-bold text-rose-800">Xóa dữ liệu Demo (Làm mới để dùng thực tế)</div>
                  <div className="text-xs text-rose-700">
                    Xóa toàn bộ lệnh sửa chữa, công nợ, khách hàng & tồn kho mẫu; giữ nguyên Thông tin Gara và Mẫu phiếu in.
                  </div>
                </div>
                <button className="btn-danger" onClick={() => setShowResetModal(true)}>
                  <Trash2 size={15} /> Xóa dữ liệu Demo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showResetModal && (
        <Modal
          title="Xóa dữ liệu Demo & Làm mới phần mềm"
          onClose={() => setShowResetModal(false)}
          width="max-w-lg"
          footer={
            <>
              <button className="btn-outline" onClick={() => setShowResetModal(false)}>
                Hủy
              </button>
              <button
                className="btn-danger"
                onClick={async () => {
                  try {
                    await api('resetBusinessData', {
                      keepLaborCatalog: keepLaborOnReset,
                      keepCatalogs: keepCatalogsOnReset
                    });
                    setShowResetModal(false);
                    notify('Đã xóa sạch dữ liệu Demo! Đang làm mới phần mềm...');
                    setTimeout(() => window.location.reload(), 600);
                  } catch (e: any) {
                    notify(e.message, 'error');
                  }
                }}
              >
                <Trash2 size={15} /> Xác nhận Xóa dữ liệu Demo
              </button>
            </>
          }
        >
          <div className="p-5 space-y-3 text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div>• Toàn bộ Lệnh sửa chữa, Phiếu thu/chi công nợ, Phiếu kho, Kiểm kê, Khách hàng & Xe mẫu sẽ được xóa sạch.</div>
              <div>• <b>Thông tin Gara, Logo, Mã QR ngân hàng và Mẫu phiếu in</b> vẫn được giữ nguyên 100%.</div>
              <div>• Hệ thống tự động lưu 1 bản dự phòng vào thư mục <code>TuDongSaoLuu</code> trước khi xóa.</div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex cursor-pointer items-center gap-2 rounded border p-2.5 text-xs font-medium hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={keepLaborOnReset}
                  onChange={(e) => setKeepLaborOnReset(e.target.checked)}
                />
                <span>Giữ lại Bảng giá Nhân công hiện có (Bỏ tích nếu muốn xóa trắng cả Bảng Nhân công)</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded border p-2.5 text-xs font-medium hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={keepCatalogsOnReset}
                  onChange={(e) => setKeepCatalogsOnReset(e.target.checked)}
                />
                <span>Giữ lại Danh mục Phụ tùng, Nhà cung cấp & Thợ (đưa số lượng tồn kho và công nợ về 0)</span>
              </label>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
