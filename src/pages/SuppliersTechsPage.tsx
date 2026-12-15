import React, { useEffect, useState } from 'react';
import { Truck, Wrench, Plus, Edit3, Trash2, Printer, FileSpreadsheet } from 'lucide-react';
import { api } from '../api';
import { GarageProfile, PrintDocType, PrintTemplateConfig, Supplier, Technician } from '../types';
import {
  DateRange,
  EmptyState,
  Field,
  Modal,
  NumberInput,
  PageHeader,
  SearchBox,
  useConfirm,
  useToast
} from '../components/ui';
import { PrintPreviewModal } from '../components/PrintPreviewModal';
import { firstDayOfMonthISO, formatCurrency, formatDateVN, formatNumber, todayISO } from '../utils/format';
import { buildDocument } from '../utils/print';
import { saveExcelWorkbook } from '../utils/excel';

export function SuppliersTechsPage({
  profile,
  templates
}: {
  profile: GarageProfile;
  templates: Record<PrintDocType, PrintTemplateConfig>;
}) {
  const { notify } = useToast();
  const confirm = useConfirm();

  const [tab, setTab] = useState<'suppliers' | 'techs'>('suppliers');
  const [search, setSearch] = useState('');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [techs, setTechs] = useState<Technician[]>([]);

  const [editingSupplier, setEditingSupplier] = useState<Partial<Supplier> | null>(null);
  const [editingTech, setEditingTech] = useState<Partial<Technician> | null>(null);

  // Commission report
  const [comFrom, setComFrom] = useState(firstDayOfMonthISO());
  const [comTo, setComTo] = useState(todayISO());
  const [comTechId, setComTechId] = useState<number>(0);
  const [comReport, setComReport] = useState<any>({ lines: [], summary: [] });
  const [preview, setPreview] = useState<any>(null);

  const loadSuppliers = async () => {
    setSuppliers(await api<Supplier[]>('listSuppliers', search));
  };

  const loadTechs = async () => {
    setTechs(await api<Technician[]>('listTechnicians'));
  };

  const loadCommission = async () => {
    setComReport(await api<any>('getCommissionReport', comFrom, comTo, comTechId || undefined));
  };

  useEffect(() => {
    loadSuppliers();
    loadTechs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    if (tab === 'techs') loadCommission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, comFrom, comTo, comTechId]);

  const exportCommissionExcel = async () => {
    await saveExcelWorkbook(`HoaHongTho_${comFrom}_${comTo}.xlsx`, [
      {
        name: 'TongHop',
        colWidths: [14, 28, 12, 14, 18, 18],
        rows: [
          [`TỔNG HỢP SẢN LƯỢNG & HOA HỒNG THỢ (${formatDateVN(comFrom)} - ${formatDateVN(comTo)})`],
          [],
          ['Mã KTV', 'Họ tên Kỹ thuật viên', 'Số đầu xe', 'Số hạng mục', 'Doanh thu công', 'Hoa hồng được hưởng'],
          ...(comReport.summary || []).map((s: any) => [
            s.technician_code,
            s.technician_name,
            s.ro_count,
            s.job_count,
            s.labor_revenue,
            s.commission
          ])
        ]
      },
      {
        name: 'ChiTiet',
        colWidths: [14, 16, 14, 24, 36, 16, 12, 16],
        rows: [
          ['Ngày QT', 'Mã Lệnh SC', 'Biển số', 'Kỹ thuật viên', 'Hạng mục thực hiện', 'Tiền công', 'Mức hưởng', 'Hoa hồng'],
          ...(comReport.lines || []).map((l: any) => [
            formatDateVN(l.completed_at),
            l.ro_code,
            l.plate,
            l.technician_name,
            l.name,
            l.line_before_tax,
            l.commission_type === 'fixed' ? 'Khoán' : `${l.commission_value}%`,
            l.commission_amount
          ])
        ]
      }
    ]);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<Truck size={20} />}
        title="Nhà Cung Cấp, Đơn Vị Gia Công & Kỹ Thuật Viên (Thợ)"
        subtitle={`${suppliers.length} nhà cung cấp / đơn vị gia công • ${techs.length} kỹ thuật viên`}
        actions={
          <>
            <button
              className="btn-outline"
              onClick={() => setEditingTech({ specialty: 'Máy - Gầm', default_commission_pct: 30, status: 'active' })}
            >
              <Wrench size={16} /> + Thêm Kỹ thuật viên
            </button>
            <button
              className="btn-primary"
              onClick={() => setEditingSupplier({ supplier_type: 'parts', opening_debt: 0 })}
            >
              <Plus size={16} /> + Thêm Nhà cung cấp / Xưởng gia công
            </button>
          </>
        }
      />

      <div className="flex items-center justify-between border-b bg-white px-6">
        <div className="flex gap-1">
          <button className={`tab ${tab === 'suppliers' ? 'tab-active' : ''}`} onClick={() => setTab('suppliers')}>
            1. Nhà cung cấp phụ tùng & Gia công ngoài ({suppliers.length})
          </button>
          <button className={`tab ${tab === 'techs' ? 'tab-active' : ''}`} onClick={() => setTab('techs')}>
            2. Kỹ thuật viên & Bảng tính Hoa hồng Thợ ({techs.length})
          </button>
        </div>
        {tab === 'suppliers' && (
          <div className="py-2">
            <SearchBox value={search} onChange={setSearch} placeholder="Tìm tên NCC, SĐT, MST..." className="w-72" />
          </div>
        )}
      </div>

      {tab === 'suppliers' && (
        <div className="flex-1 overflow-auto p-6">
          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-24">Mã NCC</th>
                  <th>Tên Nhà cung cấp / Xưởng gia công</th>
                  <th className="w-36">Phân loại</th>
                  <th className="w-32">Điện thoại</th>
                  <th className="w-32 text-right">Tổng mua hàng</th>
                  <th className="w-32 text-right">Tổng gia công</th>
                  <th className="w-36 text-right">Công nợ phải trả</th>
                  <th className="w-24 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s: any) => (
                  <tr key={s.id}>
                    <td className="font-mono text-xs font-semibold">{s.code}</td>
                    <td>
                      <div className="font-semibold text-slate-800">{s.name}</div>
                      <div className="text-xs text-slate-400">
                        {[s.tax_code && `MST: ${s.tax_code}`, s.address, s.bank_info].filter(Boolean).join(' • ')}
                      </div>
                    </td>
                    <td>
                      <span className="badge border-slate-200 bg-slate-50 text-slate-700">
                        {s.supplier_type === 'outsource'
                          ? 'Gia công cơ khí ngoài'
                          : s.supplier_type === 'both'
                          ? 'Phụ tùng & Gia công'
                          : 'Đại lý Phụ tùng'}
                      </span>
                    </td>
                    <td>{s.phone}</td>
                    <td className="text-right">{formatCurrency(s.total_purchased)}</td>
                    <td className="text-right text-purple-700">{formatCurrency(s.total_outsource)}</td>
                    <td className={`text-right font-bold ${s.current_debt > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {formatCurrency(s.current_debt)}
                    </td>
                    <td className="text-right">
                      <div className="inline-flex gap-1">
                        <button className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => setEditingSupplier(s)}>
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          onClick={async () => {
                            if (!(await confirm({ message: `Xóa nhà cung cấp "${s.name}"?`, danger: true }))) return;
                            try {
                              await api('deleteSupplier', s.id);
                              loadSuppliers();
                            } catch (e: any) {
                              notify(e.message, 'error');
                            }
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!suppliers.length && (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState text="Chưa có nhà cung cấp nào" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'techs' && (
        <div className="flex-1 overflow-auto p-6 space-y-5">
          {/* Technician Roster */}
          <div className="card overflow-hidden">
            <div className="border-b bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase text-slate-600">
              Danh sách Kỹ thuật viên / Thợ sửa chữa
            </div>
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-24">Mã KTV</th>
                  <th>Họ và tên Kỹ thuật viên</th>
                  <th className="w-44">Tổ / Chuyên môn</th>
                  <th className="w-36">Số điện thoại</th>
                  <th className="w-40 text-center">% Hoa hồng công mặc định</th>
                  <th className="w-28 text-center">Trạng thái</th>
                  <th className="w-24 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {techs.map((t) => (
                  <tr key={t.id}>
                    <td className="font-mono text-xs font-semibold">{t.code}</td>
                    <td className="font-semibold">{t.name}</td>
                    <td>{t.specialty}</td>
                    <td>{t.phone}</td>
                    <td className="text-center font-bold text-blue-700">{formatNumber(t.default_commission_pct)}%</td>
                    <td className="text-center">
                      <span
                        className={`badge ${
                          t.status === 'active'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-100 text-slate-500'
                        }`}
                      >
                        {t.status === 'active' ? 'Đang làm việc' : 'Đã nghỉ'}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="inline-flex gap-1">
                        <button className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => setEditingTech(t)}>
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          onClick={async () => {
                            if (!(await confirm({ message: `Xóa / Ngừng kích hoạt KTV "${t.name}"?`, danger: true }))) return;
                            await api('deleteTechnician', t.id);
                            loadTechs();
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Technician Commission Statement */}
          <div className="card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-800">Bảng tổng hợp Sản lượng & Hoa hồng Thợ (Theo xe đã Quyết toán)</div>
                <div className="text-xs text-slate-500">Tự động cộng từ các hạng mục công sửa chữa đã nghiệm thu quyết toán</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <DateRange from={comFrom} to={comTo} onChange={(f, t) => { setComFrom(f); setComTo(t); }} />
                <select className="input w-48" value={comTechId} onChange={(e) => setComTechId(Number(e.target.value))}>
                  <option value={0}>Tất cả Kỹ thuật viên</option>
                  {techs.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button className="btn-success" onClick={exportCommissionExcel}>
                  <FileSpreadsheet size={16} /> Xuất Excel lương thợ
                </button>
                <button
                  className="btn-primary"
                  onClick={() => {
                    const built = buildDocument(
                      'technician_commission',
                      comReport,
                      profile,
                      templates.technician_commission
                    );
                    setPreview({
                      title: 'Bảng kê Tiền công & Hoa hồng Kỹ thuật viên',
                      html: built.html,
                      fileName: built.fileName,
                      onExportExcel: exportCommissionExcel
                    });
                  }}
                >
                  <Printer size={16} /> In Bảng đối chiếu hoa hồng
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {(comReport.summary || []).map((s: any) => (
                <div key={s.technician_id} className="rounded-lg border bg-slate-50 p-3">
                  <div className="font-bold text-slate-800">
                    {s.technician_name} <span className="text-xs font-normal text-slate-400">({s.technician_code})</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {s.ro_count} đầu xe • {s.job_count} hạng mục • Doanh thu công: <b>{formatCurrency(s.labor_revenue)}</b>
                  </div>
                  <div className="mt-1.5 text-base font-extrabold text-emerald-700">
                    Hoa hồng: {formatCurrency(s.commission)}
                  </div>
                </div>
              ))}
            </div>

            <div className="max-h-72 overflow-auto rounded border">
              <table className="table-base">
                <thead>
                  <tr>
                    <th className="w-24">Ngày QT</th>
                    <th className="w-32">Lệnh SC</th>
                    <th className="w-28">Biển số</th>
                    <th className="w-40">Kỹ thuật viên</th>
                    <th>Hạng mục công việc thực hiện</th>
                    <th className="w-28 text-right">Tiền công</th>
                    <th className="w-24 text-center">Mức hưởng</th>
                    <th className="w-28 text-right">Hoa hồng</th>
                  </tr>
                </thead>
                <tbody>
                  {(comReport.lines || []).map((l: any) => (
                    <tr key={l.id}>
                      <td>{formatDateVN(l.completed_at)}</td>
                      <td className="font-mono text-xs font-semibold text-blue-700">{l.ro_code}</td>
                      <td className="font-mono font-bold">{l.plate}</td>
                      <td className="font-medium">{l.technician_name}</td>
                      <td>{l.name}</td>
                      <td className="text-right">{formatCurrency(l.line_before_tax)}</td>
                      <td className="text-center text-xs">
                        {l.commission_type === 'fixed' ? 'Khoán gọn' : `${formatNumber(l.commission_value)}%`}
                      </td>
                      <td className="text-right font-bold text-emerald-700">{formatCurrency(l.commission_amount)}</td>
                    </tr>
                  ))}
                  {!comReport.lines?.length && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Chưa có dữ liệu hoa hồng thợ trong khoảng thời gian đã chọn
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {editingSupplier && (
        <Modal
          title={editingSupplier.id ? `Sửa Nhà cung cấp: ${editingSupplier.name}` : 'Thêm Nhà cung cấp / Xưởng gia công'}
          onClose={() => setEditingSupplier(null)}
          width="max-w-xl"
          footer={
            <>
              <button className="btn-outline" onClick={() => setEditingSupplier(null)}>
                Hủy
              </button>
              <button
                className="btn-primary"
                onClick={async () => {
                  try {
                    await api('saveSupplier', editingSupplier);
                    notify('Đã lưu nhà cung cấp');
                    setEditingSupplier(null);
                    loadSuppliers();
                  } catch (e: any) {
                    notify(e.message, 'error');
                  }
                }}
              >
                Lưu nhà cung cấp
              </button>
            </>
          }
        >
          <div className="p-5 grid grid-cols-2 gap-3">
            <Field label="Tên Nhà cung cấp / Xưởng gia công (*)" className="col-span-2">
              <input
                autoFocus
                className="input"
                value={editingSupplier.name || ''}
                onChange={(e) => setEditingSupplier({ ...editingSupplier, name: e.target.value })}
              />
            </Field>
            <Field label="Loại đối tác">
              <select
                className="input"
                value={editingSupplier.supplier_type || 'parts'}
                onChange={(e) => setEditingSupplier({ ...editingSupplier, supplier_type: e.target.value as any })}
              >
                <option value="parts">Đại lý Phụ tùng / Vật tư</option>
                <option value="outsource">Xưởng Gia công cơ khí ngoài</option>
                <option value="both">Cả Phụ tùng & Gia công ngoài</option>
              </select>
            </Field>
            <Field label="Số điện thoại">
              <input
                className="input"
                value={editingSupplier.phone || ''}
                onChange={(e) => setEditingSupplier({ ...editingSupplier, phone: e.target.value })}
              />
            </Field>
            <Field label="Mã số thuế">
              <input
                className="input"
                value={editingSupplier.tax_code || ''}
                onChange={(e) => setEditingSupplier({ ...editingSupplier, tax_code: e.target.value })}
              />
            </Field>
            <Field label="Công nợ phải trả đầu kỳ (VNĐ)">
              <NumberInput
                value={editingSupplier.opening_debt || 0}
                onChange={(v) => setEditingSupplier({ ...editingSupplier, opening_debt: v })}
              />
            </Field>
            <Field label="Địa chỉ" className="col-span-2">
              <input
                className="input"
                value={editingSupplier.address || ''}
                onChange={(e) => setEditingSupplier({ ...editingSupplier, address: e.target.value })}
              />
            </Field>
            <Field label="Thông tin Ngân hàng (STK - Ngân hàng)" className="col-span-2">
              <input
                className="input"
                value={editingSupplier.bank_info || ''}
                onChange={(e) => setEditingSupplier({ ...editingSupplier, bank_info: e.target.value })}
              />
            </Field>
          </div>
        </Modal>
      )}

      {editingTech && (
        <Modal
          title={editingTech.id ? `Sửa Kỹ thuật viên: ${editingTech.name}` : 'Thêm Kỹ thuật viên mới'}
          onClose={() => setEditingTech(null)}
          width="max-w-md"
          footer={
            <>
              <button className="btn-outline" onClick={() => setEditingTech(null)}>
                Hủy
              </button>
              <button
                className="btn-primary"
                onClick={async () => {
                  try {
                    await api('saveTechnician', editingTech);
                    notify('Đã lưu kỹ thuật viên');
                    setEditingTech(null);
                    loadTechs();
                  } catch (e: any) {
                    notify(e.message, 'error');
                  }
                }}
              >
                Lưu kỹ thuật viên
              </button>
            </>
          }
        >
          <div className="p-5 space-y-3">
            <Field label="Họ và tên Kỹ thuật viên (*)">
              <input
                autoFocus
                className="input"
                value={editingTech.name || ''}
                onChange={(e) => setEditingTech({ ...editingTech, name: e.target.value })}
              />
            </Field>
            <Field label="Tổ / Chuyên môn">
              <input
                className="input"
                value={editingTech.specialty || ''}
                onChange={(e) => setEditingTech({ ...editingTech, specialty: e.target.value })}
                placeholder="VD: Máy - Gầm, Điện - Điều hòa, Đồng - Sơn..."
              />
            </Field>
            <Field label="Số điện thoại">
              <input
                className="input"
                value={editingTech.phone || ''}
                onChange={(e) => setEditingTech({ ...editingTech, phone: e.target.value })}
              />
            </Field>
            <Field label="% Hoa hồng mặc định trên tiền công">
              <NumberInput
                value={editingTech.default_commission_pct ?? 30}
                onChange={(v) => setEditingTech({ ...editingTech, default_commission_pct: v })}
              />
            </Field>
          </div>
        </Modal>
      )}

      {preview && (
        <PrintPreviewModal
          title={preview.title}
          html={preview.html}
          fileName={preview.fileName}
          onExportExcel={preview.onExportExcel}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
