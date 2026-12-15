import React, { useEffect, useMemo, useState } from 'react';
import { Users, Car, Plus, Edit3, Trash2, History, Printer, Wrench, Building2, User } from 'lucide-react';
import { api } from '../api';
import { Customer, GarageProfile, Vehicle } from '../types';
import {
  AutocompleteInput,
  Combobox,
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
import { formatCurrency, formatDateVN, formatNumber, matchesSearch, RO_STATUS_META } from '../utils/format';
import { buildReportHtml, esc } from '../utils/print';
import { saveExcelWorkbook } from '../utils/excel';

export function CustomersVehiclesPage({
  profile,
  onOpenRepairOrder,
  onCreateRoForVehicle
}: {
  profile: GarageProfile;
  onOpenRepairOrder: (roId: number) => void;
  onCreateRoForVehicle: (vehicle: Vehicle) => void;
}) {
  const { notify } = useToast();
  const confirm = useConfirm();

  const [tab, setTab] = useState<'customers' | 'vehicles'>('customers');
  const [search, setSearch] = useState('');
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [allVehicles, setAllVehicles] = useState<Vehicle[]>([]);

  const [editingCustomer, setEditingCustomer] = useState<Partial<Customer> | null>(null);
  const [editingVehicle, setEditingVehicle] = useState<Partial<Vehicle> | null>(null);
  const [viewingCustomerId, setViewingCustomerId] = useState<number | null>(null);
  const [viewingVehicleId, setViewingVehicleId] = useState<number | null>(null);
  const [preview, setPreview] = useState<any>(null);

  const loadData = async () => {
    const [cList, vList] = await Promise.all([
      api<Customer[]>('listCustomers', ''),
      api<Vehicle[]>('listVehicles', '')
    ]);
    setAllCustomers(cList);
    setAllVehicles(vList);
  };

  useEffect(() => {
    loadData();
    const onRefresh = (e: any) => {
      if (e.detail === 'customers') loadData();
    };
    window.addEventListener('garapro:refresh', onRefresh);
    return () => window.removeEventListener('garapro:refresh', onRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const customers = useMemo(
    () =>
      allCustomers.filter((c: any) =>
        matchesSearch(`${c.name} ${c.phone || ''} ${c.code} ${c.tax_code || ''} ${c.plates || ''} ${c.address || ''}`, search)
      ),
    [allCustomers, search]
  );

  const vehicles = useMemo(
    () =>
      allVehicles.filter((v: any) =>
        matchesSearch(
          `${v.plate} ${v.brand || ''} ${v.model || ''} ${v.year || ''} ${v.vin || ''} ${v.customer_name || ''} ${v.customer_phone || ''}`,
          search
        )
      ),
    [allVehicles, search]
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<Users size={20} />}
        title="Khách Hàng & Hồ Sơ Lịch Sử Xe"
        subtitle={`${customers.length} khách hàng • ${vehicles.length} đầu xe đang quản lý`}
        actions={
          <>
            <button
              className="btn-outline"
              onClick={() =>
                setEditingVehicle({
                  customer_id: allCustomers[0]?.id || 0,
                  last_odo: 0
                })
              }
            >
              <Car size={16} /> + Thêm xe mới
            </button>
            <button
              className="btn-primary"
              onClick={() => setEditingCustomer({ type: 'individual', opening_debt: 0 })}
            >
              <Plus size={16} /> + Thêm khách hàng
            </button>
          </>
        }
      />

      <div className="flex items-center justify-between border-b bg-white px-6">
        <div className="flex gap-1">
          <button className={`tab ${tab === 'customers' ? 'tab-active' : ''}`} onClick={() => setTab('customers')}>
            1. Danh sách Khách hàng ({customers.length})
          </button>
          <button className={`tab ${tab === 'vehicles' ? 'tab-active' : ''}`} onClick={() => setTab('vehicles')}>
            2. Hồ sơ Xe & Lịch sử sửa chữa ({vehicles.length})
          </button>
        </div>
        <div className="py-2">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Tìm biển số (VD: gõ 12345 ra 30H-123.45), tên khách, SĐT, MST..."
            className="w-96"
          />
        </div>
      </div>

      {tab === 'customers' && (
        <div className="flex-1 overflow-auto p-6">
          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-24">Mã KH</th>
                  <th>Tên khách hàng / Doanh nghiệp</th>
                  <th className="w-32">Điện thoại</th>
                  <th>Các biển số xe sở hữu</th>
                  <th className="w-20 text-center">Số lần SC</th>
                  <th className="w-32 text-right">Tổng doanh số</th>
                  <th className="w-32 text-right">Dư nợ hiện tại</th>
                  <th className="w-36 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c: any) => (
                  <tr key={c.id}>
                    <td className="font-mono text-xs font-semibold">{c.code}</td>
                    <td>
                      <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                        {c.type === 'company' ? <Building2 size={14} className="text-blue-600" /> : <User size={14} className="text-slate-400" />}
                        <span
                          className="cursor-pointer hover:text-blue-600 hover:underline"
                          onClick={() => setViewingCustomerId(c.id)}
                        >
                          {c.name}
                        </span>
                      </div>
                      {(c.tax_code || c.address) && (
                        <div className="text-xs text-slate-400">
                          {c.tax_code ? `MST: ${c.tax_code} • ` : ''}
                          {c.address}
                        </div>
                      )}
                    </td>
                    <td className="font-medium">{c.phone}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {(c.plates ? String(c.plates).split(', ') : []).map((pl) => (
                          <span key={pl} className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-bold text-blue-700">
                            {pl}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="text-center font-medium">{c.ro_count || 0}</td>
                    <td className="text-right font-medium text-slate-700">{formatCurrency(c.total_revenue)}</td>
                    <td className={`text-right font-bold ${c.current_debt > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {c.current_debt ? formatCurrency(c.current_debt) : '0 đ'}
                    </td>
                    <td className="text-right">
                      <div className="inline-flex gap-1">
                        <button
                          title="Xem lịch sử sửa chữa toàn bộ xe của khách này"
                          className="btn-outline px-2 py-1 text-xs"
                          onClick={() => setViewingCustomerId(c.id)}
                        >
                          <History size={13} /> Lịch sử
                        </button>
                        <button
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                          onClick={() => setEditingCustomer(c)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          onClick={async () => {
                            if (!(await confirm({ message: `Xóa khách hàng "${c.name}"?`, danger: true }))) return;
                            try {
                              await api('deleteCustomer', c.id);
                              notify('Đã xóa khách hàng');
                              loadData();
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
                {!customers.length && (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState text="Chưa có khách hàng nào" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'vehicles' && (
        <div className="flex-1 overflow-auto p-6">
          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-32">Biển số xe</th>
                  <th>Hãng – Dòng xe – Đời</th>
                  <th className="w-44">Số khung (VIN) / Số máy</th>
                  <th>Chủ sở hữu</th>
                  <th className="w-28 text-right">ODO gần nhất</th>
                  <th className="w-24 text-center">Số lần vào</th>
                  <th className="w-28">Lần cuối</th>
                  <th className="w-52 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v: any) => (
                  <tr key={v.id}>
                    <td>
                      <span
                        onClick={() => setViewingVehicleId(v.id)}
                        className="cursor-pointer rounded border-2 border-slate-700 bg-white px-2 py-0.5 font-mono text-xs font-extrabold text-slate-900 hover:border-blue-600 hover:text-blue-700"
                      >
                        {v.plate}
                      </span>
                    </td>
                    <td>
                      <div className="font-semibold text-slate-800">
                        {[v.brand, v.model].filter(Boolean).join(' ') || 'Chưa rõ dòng xe'}
                      </div>
                      <div className="text-xs text-slate-400">{[v.year && `Đời ${v.year}`, v.color && `Màu ${v.color}`].filter(Boolean).join(' • ')}</div>
                    </td>
                    <td className="font-mono text-xs text-slate-500">
                      <div>{v.vin || '-'}</div>
                      {v.engine_no && <div>SM: {v.engine_no}</div>}
                    </td>
                    <td>
                      <div className="font-medium">{v.customer_name}</div>
                      <div className="text-xs text-slate-400">{v.customer_phone}</div>
                    </td>
                    <td className="text-right font-semibold">{v.last_odo ? formatNumber(v.last_odo, 0) + ' km' : '-'}</td>
                    <td className="text-center font-bold text-blue-700">{v.ro_count || 0}</td>
                    <td className="text-xs text-slate-500">{v.last_visit ? formatDateVN(v.last_visit) : '-'}</td>
                    <td className="text-right">
                      <div className="inline-flex gap-1">
                        <button
                          className="btn-outline px-2 py-1 text-xs"
                          onClick={() => setViewingVehicleId(v.id)}
                        >
                          <History size={13} /> Hồ sơ SC
                        </button>
                        <button
                          className="btn-primary px-2 py-1 text-xs"
                          onClick={() => onCreateRoForVehicle(v)}
                        >
                          <Wrench size={13} /> + Lập lệnh
                        </button>
                        <button
                          className="rounded p-1 text-slate-500 hover:bg-slate-100"
                          onClick={() => setEditingVehicle(v)}
                        >
                          <Edit3 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!vehicles.length && (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState text="Chưa có xe nào" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Edit Customer */}
      {editingCustomer && (
        <CustomerEditorModal
          customer={editingCustomer}
          onClose={() => setEditingCustomer(null)}
          onSaved={() => {
            setEditingCustomer(null);
            loadData();
          }}
        />
      )}

      {/* Modal: Edit Vehicle */}
      {editingVehicle && (
        <VehicleEditorModal
          vehicle={editingVehicle}
          customers={allCustomers}
          existingVehicles={allVehicles}
          onClose={() => setEditingVehicle(null)}
          onSaved={() => {
            setEditingVehicle(null);
            loadData();
          }}
        />
      )}

      {/* Modal: Customer Full History */}
      {viewingCustomerId && (
        <CustomerHistoryModal
          customerId={viewingCustomerId}
          profile={profile}
          onClose={() => setViewingCustomerId(null)}
          onOpenRo={(id) => {
            setViewingCustomerId(null);
            onOpenRepairOrder(id);
          }}
          onAddVehicle={(cid) => {
            setViewingCustomerId(null);
            setEditingVehicle({ customer_id: cid, last_odo: 0 });
          }}
          onPreview={setPreview}
        />
      )}

      {/* Modal: Vehicle Timeline History */}
      {viewingVehicleId && (
        <VehicleHistoryModal
          vehicleId={viewingVehicleId}
          profile={profile}
          onClose={() => setViewingVehicleId(null)}
          onOpenRo={(id) => {
            setViewingVehicleId(null);
            onOpenRepairOrder(id);
          }}
          onPreview={setPreview}
        />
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

function CustomerEditorModal({
  customer,
  onClose,
  onSaved
}: {
  customer: Partial<Customer>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useToast();
  const [form, setForm] = useState<any>({ ...customer });

  const save = async () => {
    try {
      await api('saveCustomer', form);
      notify('Đã lưu thông tin khách hàng');
      onSaved();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <Modal
      title={form.id ? `Sửa khách hàng: ${form.name}` : 'Thêm khách hàng mới'}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Hủy
          </button>
          <button className="btn-primary" onClick={save}>
            Lưu khách hàng
          </button>
        </>
      }
    >
      <div className="p-5 grid grid-cols-2 gap-3">
        <Field label="Phân loại khách hàng">
          <select className="input" value={form.type || 'individual'} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="individual">Khách hàng cá nhân</option>
            <option value="company">Doanh nghiệp / Công ty vận tải</option>
          </select>
        </Field>
        <Field label="Số điện thoại">
          <input className="input" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="09xx xxx xxx" />
        </Field>
        <Field label="Tên khách hàng / Tên công ty (*)" className="col-span-2">
          <input autoFocus className="input" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Mã số thuế (Nếu xuất HĐ)">
          <input className="input" value={form.tax_code || ''} onChange={(e) => setForm({ ...form, tax_code: e.target.value })} />
        </Field>
        <Field label="Dư nợ đầu kỳ (VNĐ)">
          <NumberInput value={form.opening_debt || 0} onChange={(v) => setForm({ ...form, opening_debt: v })} />
        </Field>
        <Field label="Địa chỉ" className="col-span-2">
          <input className="input" value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </Field>
        <Field label="Ghi chú" className="col-span-2">
          <textarea rows={2} className="input" value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function VehicleEditorModal({
  vehicle,
  customers,
  existingVehicles,
  onClose,
  onSaved
}: {
  vehicle: Partial<Vehicle>;
  customers: Customer[];
  existingVehicles: Vehicle[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useToast();
  const [form, setForm] = useState<any>({ ...vehicle });

  const save = async () => {
    try {
      await api('saveVehicle', form);
      notify('Đã lưu hồ sơ xe');
      onSaved();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <Modal
      title={form.id ? `Sửa hồ sơ xe: ${form.plate}` : 'Thêm hồ sơ xe mới'}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Hủy
          </button>
          <button className="btn-primary" onClick={save}>
            Lưu hồ sơ xe
          </button>
        </>
      }
    >
      <div className="p-5 grid grid-cols-2 gap-3">
        <Field label="Chủ sở hữu xe (*)" className="col-span-2">
          <Combobox
            value={form.customer_id}
            placeholder="Chọn khách hàng sở hữu xe..."
            options={customers.map((c) => ({ value: c.id, label: c.name, sub: `${c.code} • ${c.phone || ''}` }))}
            onChange={(val) => setForm({ ...form, customer_id: val })}
          />
        </Field>
        <Field label="Biển số xe (*) — Gõ tự gợi ý xe đã có">
          <AutocompleteInput
            autoFocus
            className="input font-mono font-bold uppercase"
            value={form.plate || ''}
            placeholder="VD: 30H-123.45"
            options={existingVehicles.map((v) => ({
              value: v.id,
              label: v.plate,
              sub: `${[v.brand, v.model, v.year].filter(Boolean).join(' ')} • Chủ xe: ${v.customer_name || ''}`,
              right: 'Đã có hồ sơ',
              data: v
            }))}
            onChange={(val) => setForm({ ...form, plate: val.toUpperCase() })}
            onPick={(opt) => {
              setForm({ ...opt.data });
              notify(`Đã nạp hồ sơ xe ${opt.data.plate} để cập nhật`);
            }}
          />
        </Field>
        <Field label="Số Km (ODO) hiện tại">
          <NumberInput decimals={0} value={form.last_odo || 0} onChange={(v) => setForm({ ...form, last_odo: v })} />
        </Field>
        <Field label="Hãng xe">
          <input className="input" value={form.brand || ''} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Toyota, Hyundai, Mazda..." />
        </Field>
        <Field label="Dòng xe">
          <input className="input" value={form.model || ''} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Vios 1.5G, Accent, CX-5..." />
        </Field>
        <Field label="Năm sản xuất">
          <input className="input" value={form.year || ''} onChange={(e) => setForm({ ...form, year: e.target.value })} placeholder="2022" />
        </Field>
        <Field label="Màu sơn">
          <input className="input" value={form.color || ''} onChange={(e) => setForm({ ...form, color: e.target.value })} placeholder="Trắng" />
        </Field>
        <Field label="Số khung (VIN)">
          <input className="input font-mono" value={form.vin || ''} onChange={(e) => setForm({ ...form, vin: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Số máy">
          <input className="input font-mono" value={form.engine_no || ''} onChange={(e) => setForm({ ...form, engine_no: e.target.value.toUpperCase() })} />
        </Field>
      </div>
    </Modal>
  );
}

function CustomerHistoryModal({
  customerId,
  profile,
  onClose,
  onOpenRo,
  onAddVehicle,
  onPreview
}: {
  customerId: number;
  profile: GarageProfile;
  onClose: () => void;
  onOpenRo: (id: number) => void;
  onAddVehicle: (customerId: number) => void;
  onPreview: (p: any) => void;
}) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    api('getCustomer', customerId).then(setData);
  }, [customerId]);

  if (!data) return null;

  const printHistory = () => {
    const body = `<table class="info">
      <tr><td class="k">Khách hàng:</td><td class="v">${esc(data.name)} (${esc(data.code)})</td><td class="k">Điện thoại:</td><td class="v">${esc(data.phone)}</td></tr>
      <tr><td class="k">Địa chỉ:</td><td class="v">${esc(data.address)}</td><td class="k">Dư nợ hiện tại:</td><td class="v">${formatCurrency(data.current_debt)}</td></tr>
    </table>
    <table class="grid"><thead><tr><th>STT</th><th>Ngày vào</th><th>Lệnh SC</th><th>Biển số</th><th>ODO</th><th>Nội dung yêu cầu</th><th>Tổng tiền</th><th>Còn nợ</th></tr></thead>
    <tbody>${(data.repair_orders || [])
      .map(
        (r: any, i: number) =>
          `<tr><td class="c">${i + 1}</td><td class="c">${formatDateVN(r.received_at)}</td><td>${esc(r.code)}</td><td class="c"><b>${esc(
            r.plate
          )}</b></td><td class="r">${formatNumber(r.odo_in, 0)}</td><td>${esc(r.customer_request)}</td><td class="r">${Math.round(
            r.total_amount
          ).toLocaleString('vi-VN')}</td><td class="r">${Math.round(r.debt_amount).toLocaleString('vi-VN')}</td></tr>`
      )
      .join('')}</tbody></table>`;
    onPreview({
      title: `Lịch sử sửa chữa khách hàng: ${data.name}`,
      html: buildReportHtml(profile, 'LỊCH SỬ SỬA CHỮA THEO KHÁCH HÀNG', data.name, body),
      fileName: `LichSuKhachHang_${data.code}.pdf`,
      onExportExcel: async () => {
        await saveExcelWorkbook(`LichSuKhachHang_${data.code}.xlsx`, [
          {
            name: 'LichSu',
            colWidths: [6, 14, 16, 14, 12, 38, 16, 16],
            rows: [
              ['LỊCH SỬ SỬA CHỮA KHÁCH HÀNG:', data.name, 'SĐT:', data.phone],
              [],
              ['STT', 'Ngày vào', 'Mã Lệnh', 'Biển số', 'Số Km', 'Yêu cầu sửa chữa', 'Tổng tiền', 'Còn nợ'],
              ...(data.repair_orders || []).map((r: any, i: number) => [
                i + 1,
                formatDateVN(r.received_at),
                r.code,
                r.plate,
                r.odo_in,
                r.customer_request,
                r.total_amount,
                r.debt_amount
              ])
            ]
          }
        ]);
      }
    });
  };

  return (
    <Modal
      title={`Hồ sơ & Lịch sử Khách hàng: ${data.name} (${data.code})`}
      onClose={onClose}
      width="max-w-4xl"
      footer={
        <>
          <button className="btn-outline" onClick={() => onAddVehicle(data.id)}>
            + Thêm xe cho khách này
          </button>
          <button className="btn-primary" onClick={printHistory}>
            <Printer size={16} /> In / Xuất Excel Lịch sử khách hàng
          </button>
        </>
      }
    >
      <div className="p-5 space-y-4">
        <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-100 p-3 text-sm">
          <div>
            Số xe sở hữu: <b>{data.vehicles?.length || 0} xe</b>
          </div>
          <div>
            Tổng doanh số lũy kế: <b className="text-blue-700">{formatCurrency(data.total_revenue)}</b>
          </div>
          <div>
            Dư nợ hiện tại: <b className="text-rose-600">{formatCurrency(data.current_debt)}</b>
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-bold uppercase text-slate-500">Danh sách xe của khách hàng:</div>
          <div className="flex flex-wrap gap-2">
            {(data.vehicles || []).map((v: any) => (
              <div key={v.id} className="rounded-lg border bg-white px-3 py-2 text-xs shadow-sm">
                <div className="font-mono text-sm font-bold text-blue-700">{v.plate}</div>
                <div className="text-slate-600">{[v.brand, v.model, v.year].filter(Boolean).join(' ')}</div>
                <div className="text-slate-400">ODO: {formatNumber(v.last_odo, 0)} km • {v.ro_count} lần vào</div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-bold uppercase text-slate-500">Toàn bộ lịch sử các lần sửa chữa:</div>
          <div className="max-h-80 overflow-auto rounded border">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-28">Ngày</th>
                  <th className="w-32">Mã lệnh</th>
                  <th className="w-28">Biển số</th>
                  <th className="w-24 text-right">ODO</th>
                  <th>Yêu cầu sửa chữa</th>
                  <th className="w-32">Trạng thái</th>
                  <th className="w-28 text-right">Tổng tiền</th>
                </tr>
              </thead>
              <tbody>
                {(data.repair_orders || []).map((r: any) => (
                  <tr key={r.id} className="cursor-pointer" onClick={() => onOpenRo(r.id)}>
                    <td>{formatDateVN(r.received_at)}</td>
                    <td className="font-mono text-xs font-bold text-blue-700">{r.code}</td>
                    <td className="font-mono font-bold">{r.plate}</td>
                    <td className="text-right">{formatNumber(r.odo_in, 0)}</td>
                    <td className="text-xs">{r.customer_request}</td>
                    <td>
                      <span className={`badge ${RO_STATUS_META[r.status]?.badge || ''}`}>
                        {RO_STATUS_META[r.status]?.shortLabel || r.status}
                      </span>
                    </td>
                    <td className="text-right font-semibold">{formatCurrency(r.total_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function VehicleHistoryModal({
  vehicleId,
  profile,
  onClose,
  onOpenRo,
  onPreview
}: {
  vehicleId: number;
  profile: GarageProfile;
  onClose: () => void;
  onOpenRo: (id: number) => void;
  onPreview: (p: any) => void;
}) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    api('getVehicleHistory', vehicleId).then(setData);
  }, [vehicleId]);

  if (!data) return null;
  const { vehicle, orders } = data;

  const printVehicleHistory = () => {
    const body = `<table class="info">
      <tr><td class="k">Biển số xe:</td><td class="v">${esc(vehicle.plate)}</td><td class="k">Chủ xe:</td><td class="v">${esc(vehicle.customer_name)} (${esc(vehicle.customer_phone)})</td></tr>
      <tr><td class="k">Hãng / Dòng xe:</td><td class="v">${esc([vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(' '))}</td><td class="k">Số khung / Số máy:</td><td class="v">${esc([vehicle.vin, vehicle.engine_no].filter(Boolean).join(' / '))}</td></tr>
    </table>
    ${orders
      .map(
        (o: any) => `<div style="margin-top:10px;font-weight:bold">Lần vào: ${formatDateVN(o.received_at)} — Lệnh ${esc(
          o.code
        )} — ODO: ${formatNumber(o.odo_in, 0)} km — Tổng: ${formatCurrency(o.total_amount)}</div>
        <table class="grid"><thead><tr><th>STT</th><th>Hạng mục phụ tùng / công sửa chữa</th><th>ĐVT</th><th>SL</th><th>Thành tiền</th><th>Bảo hành</th></tr></thead>
        <tbody>${(o.items || [])
          .map(
            (it: any, idx: number) =>
              `<tr><td class="c">${idx + 1}</td><td>${esc(it.name)}</td><td class="c">${esc(it.unit)}</td><td class="r">${formatNumber(
                it.qty
              )}</td><td class="r">${Math.round(it.line_total).toLocaleString('vi-VN')}</td><td class="c">${esc(it.warranty)}</td></tr>`
          )
          .join('')}</tbody></table>`
      )
      .join('')}`;
    onPreview({
      title: `Hồ sơ lịch sử xe ${vehicle.plate}`,
      html: buildReportHtml(profile, `HỒ SƠ LỊCH SỬ SỬA CHỮA XE ${vehicle.plate}`, '', body),
      fileName: `LichSuXe_${vehicle.plate}.pdf`
    });
  };

  return (
    <Modal
      title={`Lịch sử bảo dưỡng & sửa chữa xe: ${vehicle.plate} (${[vehicle.brand, vehicle.model].filter(Boolean).join(' ')})`}
      onClose={onClose}
      width="max-w-4xl"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Đóng
          </button>
          <button className="btn-primary" onClick={printVehicleHistory}>
            <Printer size={16} /> In Sổ Lịch Sử Xe
          </button>
        </>
      }
    >
      <div className="p-5 space-y-4">
        <div className="grid grid-cols-3 gap-3 rounded-lg bg-blue-50/70 border border-blue-100 p-3 text-sm">
          <div>
            Chủ xe: <b>{vehicle.customer_name}</b> ({vehicle.customer_phone})
          </div>
          <div>
            Số khung (VIN): <b className="font-mono">{vehicle.vin || 'Chưa cập nhật'}</b>
          </div>
          <div>
            ODO gần nhất: <b>{formatNumber(vehicle.last_odo, 0)} km</b> • <b>{orders.length}</b> lần vào xưởng
          </div>
        </div>

        <div className="space-y-3">
          {orders.map((o: any) => (
            <div key={o.id} className="rounded-lg border bg-white p-3.5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                <div className="flex items-center gap-2">
                  <span
                    onClick={() => onOpenRo(o.id)}
                    className="cursor-pointer font-mono text-sm font-bold text-blue-700 hover:underline"
                  >
                    {o.code}
                  </span>
                  <span className="text-xs text-slate-500">• Ngày vào: {formatDateVN(o.received_at)}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold">
                    ODO: {formatNumber(o.odo_in, 0)} km
                  </span>
                  <span className={`badge ${RO_STATUS_META[o.status]?.badge || ''}`}>
                    {RO_STATUS_META[o.status]?.shortLabel || o.status}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-800">{formatCurrency(o.total_amount)}</div>
              </div>
              {o.customer_request && (
                <div className="mt-1.5 text-xs text-slate-600">
                  <b>Yêu cầu:</b> {o.customer_request}
                </div>
              )}
              <div className="mt-2 overflow-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left text-slate-400">
                      <th className="py-1">Hạng mục đã thực hiện / thay thế</th>
                      <th className="w-16">SL</th>
                      <th className="w-28">KTV</th>
                      <th className="w-32">Bảo hành</th>
                      <th className="w-28 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(o.items || []).map((it: any) => (
                      <tr key={it.id} className="border-b border-slate-50">
                        <td className="py-1 font-medium">{it.name}</td>
                        <td>
                          {formatNumber(it.qty, 2)} {it.unit}
                        </td>
                        <td className="text-slate-500">{it.technician_name || '-'}</td>
                        <td className="text-emerald-700">{it.warranty || '-'}</td>
                        <td className="text-right font-medium">{formatCurrency(it.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {!orders.length && <EmptyState text="Xe này chưa có lịch sử lệnh sửa chữa nào" />}
        </div>
      </div>
    </Modal>
  );
}
