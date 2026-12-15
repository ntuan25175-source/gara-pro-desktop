import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Car,
  Plus,
  Edit3,
  Trash2,
  History,
  Printer,
  Wrench,
  Building2,
  User,
  FileSpreadsheet,
  Upload,
  Download,
  CheckSquare,
  ClipboardPaste
} from 'lucide-react';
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
import { compactPlate, formatCurrency, formatDateVN, formatNumber, matchesSearch, RO_STATUS_META } from '../utils/format';
import { buildReportHtml, esc } from '../utils/print';
import { saveExcelWorkbook } from '../utils/excel';
import { ParsedVehicleExcelRow, parseVehicleClipboardText, parseVehicleExcelBuffer } from '../utils/importers';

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

  // Multi-select checkboxes for bulk operations
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<number[]>([]);
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<number[]>([]);

  // Modals
  const [editingCustomer, setEditingCustomer] = useState<Partial<Customer> | null>(null);
  const [editingVehicle, setEditingVehicle] = useState<Partial<Vehicle> | null>(null);
  const [viewingCustomerId, setViewingCustomerId] = useState<number | null>(null);
  const [viewingVehicleId, setViewingVehicleId] = useState<number | null>(null);
  const [preview, setPreview] = useState<any>(null);

  // Bulk Excel Upload / Paste Modal & Bulk Inline Grid Editor Modal
  const [bulkExcelState, setBulkExcelState] = useState<{ open: boolean; defaultCustomerId?: number | null }>({ open: false });
  const [bulkEditVehicles, setBulkEditVehicles] = useState<any[] | null>(null);

  const broadcastRefresh = () => {
    window.dispatchEvent(new CustomEvent('garapro:refresh', { detail: 'repair_orders' }));
    window.dispatchEvent(new CustomEvent('garapro:refresh', { detail: 'debt' }));
  };

  const loadData = async () => {
    const [cList, vList] = await Promise.all([
      api<Customer[]>('listCustomers', ''),
      api<Vehicle[]>('listVehicles', '')
    ]);
    setAllCustomers(cList);
    setAllVehicles(vList);
    setSelectedVehicleIds((prev) => prev.filter((id) => vList.some((v) => v.id === id)));
    setSelectedCustomerIds((prev) => prev.filter((id) => cList.some((c) => c.id === id)));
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

  const exportVehiclesToExcel = async (list: any[], fileName = 'Danh_Sach_Khach_Hang_Va_Xe_GaraPro.xlsx') => {
    const custMap = new Map<number, any>(allCustomers.map((c) => [c.id, c]));
    await saveExcelWorkbook(fileName, [
      {
        name: 'DanhSachXe',
        colWidths: [10, 16, 15, 20, 10, 12, 22, 18, 14, 12, 28, 15, 14, 16, 30, 24, 18],
        rows: [
          [
            'ID Xe',
            'Biển số xe',
            'Hãng xe',
            'Dòng xe',
            'Năm SX',
            'Màu sơn',
            'Số khung (VIN)',
            'Số máy',
            'Số Km (ODO)',
            'Mã KH',
            'Tên khách hàng',
            'Điện thoại',
            'Loại KH',
            'Mã số thuế',
            'Địa chỉ',
            'Ghi chú',
            'Thao tác'
          ],
          ...list.map((v) => {
            const c = custMap.get(v.customer_id) || {};
            return [
              v.id || '',
              v.plate || '',
              v.brand || '',
              v.model || '',
              v.year || '',
              v.color || '',
              v.vin || '',
              v.engine_no || '',
              v.last_odo || 0,
              c.code || '',
              v.customer_name || c.name || '',
              v.customer_phone || c.phone || '',
              (v.customer_type || c.type) === 'company' ? 'Công ty' : 'Cá nhân',
              v.customer_tax_code || c.tax_code || '',
              v.customer_address || c.address || '',
              v.notes || '',
              ''
            ];
          })
        ]
      }
    ]);
    notify('Đã xuất file Excel! Bạn có thể sửa/thêm dòng hoặc gõ "XOA" vào cột Thao tác rồi tải lên lại.');
  };

  const downloadExcelSample = async () => {
    await saveExcelWorkbook('Mau_Nhap_Sua_Xoa_Hang_Loat_Xe_GaraPro.xlsx', [
      {
        name: 'MauDanhSachXe',
        colWidths: [16, 15, 20, 10, 12, 22, 18, 14, 28, 15, 14, 16, 28, 22, 18],
        rows: [
          [
            'Biển số xe',
            'Hãng xe',
            'Dòng xe',
            'Năm SX',
            'Màu sơn',
            'Số khung (VIN)',
            'Số máy',
            'Số Km (ODO)',
            'Tên khách hàng',
            'Điện thoại',
            'Loại KH',
            'Mã số thuế',
            'Địa chỉ',
            'Ghi chú',
            'Thao tác'
          ],
          [
            '30K-567.89',
            'Toyota',
            'Innova Cross 2.0V',
            '2024',
            'Trắng',
            'RL4AB123456789012',
            '2NR987654',
            18500,
            'Công ty CP Vận tải Minh Phát',
            '0903111222',
            'Công ty',
            '0109876543',
            'Cầu Giấy, Hà Nội',
            'Xe hợp đồng tháng',
            ''
          ],
          [
            '30K-567.90',
            'Hyundai',
            'Custin 1.5T',
            '2023',
            'Đen',
            '',
            '',
            32000,
            'Công ty CP Vận tải Minh Phát',
            '0903111222',
            'Công ty',
            '0109876543',
            'Cầu Giấy, Hà Nội',
            '',
            ''
          ],
          [
            '29A-686.86',
            'Mazda',
            'CX-5 2.0 Luxury',
            '2022',
            'Đỏ',
            '',
            '',
            41000,
            'Anh Phạm Hoàng Nam',
            '0912888999',
            'Cá nhân',
            '',
            'Thanh Xuân, Hà Nội',
            'Khách thân thiết',
            ''
          ]
        ]
      }
    ]);
  };

  const handleBulkDeleteVehicles = async (ids: number[]) => {
    if (!ids.length) return;
    if (
      !(await confirm({
        title: `Xóa hàng loạt ${ids.length} xe đã chọn`,
        message: `Bạn có chắc muốn xóa ${ids.length} hồ sơ xe đang chọn không? (Các xe đã phát sinh lệnh sửa chữa sẽ được hệ thống giữ lại an toàn để bảo toàn sổ sách).`,
        danger: true
      }))
    )
      return;
    try {
      const res = await api<{ deleted: number; skipped: { plate: string; ro_count: number }[] }>('bulkDeleteVehicles', ids);
      if (res.skipped.length > 0) {
        notify(
          `Đã xóa ${res.deleted} xe. Giữ lại ${res.skipped.length} xe đã có lịch sử sửa chữa (${res.skipped
            .slice(0, 4)
            .map((s) => s.plate)
            .join(', ')}${res.skipped.length > 4 ? '...' : ''}).`,
          res.deleted > 0 ? 'info' : 'error'
        );
      } else {
        notify(`Đã xóa thành công ${res.deleted} hồ sơ xe!`);
      }
      setSelectedVehicleIds([]);
      await loadData();
      broadcastRefresh();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleBulkDeleteCustomers = async (ids: number[]) => {
    if (!ids.length) return;
    if (
      !(await confirm({
        title: `Xóa hàng loạt ${ids.length} khách hàng đã chọn`,
        message: `Bạn có chắc muốn xóa ${ids.length} khách hàng (cùng các xe chưa phát sinh lệnh sửa chữa của họ) không?`,
        danger: true
      }))
    )
      return;
    try {
      const res = await api<{ deleted: number; skipped: { name: string; reason: string }[] }>('bulkDeleteCustomers', ids);
      if (res.skipped.length > 0) {
        notify(
          `Đã xóa ${res.deleted} khách hàng. Giữ lại ${res.skipped.length} KH đã có giao dịch (${res.skipped
            .slice(0, 3)
            .map((s) => s.name)
            .join(', ')}${res.skipped.length > 3 ? '...' : ''}).`,
          res.deleted > 0 ? 'info' : 'error'
        );
      } else {
        notify(`Đã xóa thành công ${res.deleted} khách hàng!`);
      }
      setSelectedCustomerIds([]);
      await loadData();
      broadcastRefresh();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const allVisibleVehiclesSelected =
    vehicles.length > 0 && vehicles.every((v) => selectedVehicleIds.includes(v.id));
  const allVisibleCustomersSelected =
    customers.length > 0 && customers.every((c) => selectedCustomerIds.includes(c.id));

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<Users size={20} />}
        title="Khách Hàng & Hồ Sơ Lịch Sử Xe"
        subtitle={`${customers.length} khách hàng • ${vehicles.length} đầu xe đang quản lý • Hỗ trợ Thêm / Sửa / Xóa hàng loạt & Excel`}
        actions={
          <>
            <button
              className="btn-success"
              onClick={() => setBulkExcelState({ open: true, defaultCustomerId: null })}
            >
              <Upload size={16} /> Nhập / Sửa / Xóa Xe từ Excel
            </button>
            <button
              className="btn-outline"
              onClick={() => exportVehiclesToExcel(vehicles)}
              title="Xuất toàn bộ xe & khách hàng ra Excel để sửa hàng loạt rồi tải lên lại"
            >
              <Download size={16} /> Xuất Excel (Sửa hàng loạt)
            </button>
            <button
              className="btn-outline"
              onClick={() =>
                setEditingVehicle({
                  customer_id: allCustomers[0]?.id || 0,
                  last_odo: 0
                })
              }
            >
              <Car size={16} /> + Thêm xe lẻ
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-white px-6">
        <div className="flex gap-1">
          <button className={`tab ${tab === 'customers' ? 'tab-active' : ''}`} onClick={() => setTab('customers')}>
            1. Danh sách Khách hàng ({customers.length})
          </button>
          <button className={`tab ${tab === 'vehicles' ? 'tab-active' : ''}`} onClick={() => setTab('vehicles')}>
            2. Hồ sơ Xe & Lịch sử sửa chữa ({vehicles.length})
          </button>
        </div>
        <div className="flex items-center gap-2 py-2">
          {tab === 'vehicles' && vehicles.length > 0 && (
            <button
              className="btn-outline py-1.5 text-xs"
              onClick={() => {
                const target = selectedVehicleIds.length
                  ? allVehicles.filter((v) => selectedVehicleIds.includes(v.id))
                  : vehicles;
                setBulkEditVehicles(target.map((v) => ({ ...v })));
              }}
            >
              <Edit3 size={14} /> Sửa bảng hàng loạt ({selectedVehicleIds.length || vehicles.length} xe)
            </button>
          )}
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Tìm biển số (VD: gõ 12345 ra 30H-123.45), tên khách, SĐT, MST..."
            className="w-96"
          />
        </div>
      </div>

      {/* Bulk Toolbar for Tab 1 (Customers) */}
      {tab === 'customers' && selectedCustomerIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-blue-50 px-6 py-2 text-sm">
          <div className="flex items-center gap-2 font-semibold text-blue-900">
            <CheckSquare size={16} className="text-blue-600" />
            <span>Đã chọn {selectedCustomerIds.length} khách hàng</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-outline bg-white py-1 text-xs"
              onClick={() => {
                const subset = allVehicles.filter((v) => selectedCustomerIds.includes(v.customer_id));
                exportVehiclesToExcel(subset, 'Xe_Cua_Khach_Hang_Da_Chon.xlsx');
              }}
            >
              <FileSpreadsheet size={14} /> Xuất danh sách xe của {selectedCustomerIds.length} KH ra Excel
            </button>
            <button
              className="btn-danger py-1 text-xs"
              onClick={() => handleBulkDeleteCustomers(selectedCustomerIds)}
            >
              <Trash2 size={14} /> Xóa {selectedCustomerIds.length} khách hàng đã chọn
            </button>
            <button className="btn-ghost py-1 text-xs" onClick={() => setSelectedCustomerIds([])}>
              Bỏ chọn
            </button>
          </div>
        </div>
      )}

      {/* Bulk Toolbar for Tab 2 (Vehicles) */}
      {tab === 'vehicles' && selectedVehicleIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-blue-50 px-6 py-2 text-sm">
          <div className="flex items-center gap-2 font-semibold text-blue-900">
            <CheckSquare size={16} className="text-blue-600" />
            <span>Đã chọn {selectedVehicleIds.length} đầu xe</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-primary py-1 text-xs"
              onClick={() => {
                const selectedRows = allVehicles.filter((v) => selectedVehicleIds.includes(v.id)).map((v) => ({ ...v }));
                setBulkEditVehicles(selectedRows);
              }}
            >
              <Edit3 size={14} /> Sửa hàng loạt ({selectedVehicleIds.length} xe)
            </button>
            <button
              className="btn-outline bg-white py-1 text-xs"
              onClick={() => {
                const selectedRows = allVehicles.filter((v) => selectedVehicleIds.includes(v.id));
                exportVehiclesToExcel(selectedRows, `Danh_Sach_${selectedRows.length}_Xe_Da_Chon.xlsx`);
              }}
            >
              <Download size={14} /> Xuất {selectedVehicleIds.length} xe ra Excel
            </button>
            <button
              className="btn-danger py-1 text-xs"
              onClick={() => handleBulkDeleteVehicles(selectedVehicleIds)}
            >
              <Trash2 size={14} /> Xóa hàng loạt ({selectedVehicleIds.length} xe)
            </button>
            <button className="btn-ghost py-1 text-xs" onClick={() => setSelectedVehicleIds([])}>
              Bỏ chọn
            </button>
          </div>
        </div>
      )}

      {tab === 'customers' && (
        <div className="flex-1 overflow-auto p-6">
          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleCustomersSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedCustomerIds(Array.from(new Set([...selectedCustomerIds, ...customers.map((c) => c.id)])));
                        } else {
                          const vis = new Set(customers.map((c) => c.id));
                          setSelectedCustomerIds(selectedCustomerIds.filter((id) => !vis.has(id)));
                        }
                      }}
                    />
                  </th>
                  <th className="w-24">Mã KH</th>
                  <th>Tên khách hàng / Doanh nghiệp</th>
                  <th className="w-32">Điện thoại</th>
                  <th>Các biển số xe sở hữu</th>
                  <th className="w-20 text-center">Số lần SC</th>
                  <th className="w-32 text-right">Tổng doanh số</th>
                  <th className="w-32 text-right">Dư nợ hiện tại</th>
                  <th className="w-52 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c: any) => {
                  const checked = selectedCustomerIds.includes(c.id);
                  return (
                    <tr key={c.id} className={checked ? 'bg-blue-50/60' : ''}>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedCustomerIds([...selectedCustomerIds, c.id]);
                            else setSelectedCustomerIds(selectedCustomerIds.filter((id) => id !== c.id));
                          }}
                        />
                      </td>
                      <td className="font-mono text-xs font-semibold">{c.code}</td>
                      <td>
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                          {c.type === 'company' ? (
                            <Building2 size={14} className="text-blue-600" />
                          ) : (
                            <User size={14} className="text-slate-400" />
                          )}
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
                            <span
                              key={pl}
                              className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-bold text-blue-700"
                            >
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
                        <div className="inline-flex items-center gap-1">
                          <button
                            title="Nhập / Sửa / Xóa hàng loạt xe bằng Excel cho khách hàng này"
                            className="btn-outline border-emerald-300 px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-50"
                            onClick={() => setBulkExcelState({ open: true, defaultCustomerId: c.id })}
                          >
                            <FileSpreadsheet size={13} /> Excel Xe
                          </button>
                          <button
                            title="Xem danh sách xe & lịch sử sửa chữa của khách này"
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
                                broadcastRefresh();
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
                  );
                })}
                {!customers.length && (
                  <tr>
                    <td colSpan={9}>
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
                  <th className="w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleVehiclesSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedVehicleIds(Array.from(new Set([...selectedVehicleIds, ...vehicles.map((v) => v.id)])));
                        } else {
                          const vis = new Set(vehicles.map((v) => v.id));
                          setSelectedVehicleIds(selectedVehicleIds.filter((id) => !vis.has(id)));
                        }
                      }}
                    />
                  </th>
                  <th className="w-32">Biển số xe</th>
                  <th>Hãng – Dòng xe – Đời</th>
                  <th className="w-44">Số khung (VIN) / Số máy</th>
                  <th>Chủ sở hữu</th>
                  <th className="w-28 text-right">ODO gần nhất</th>
                  <th className="w-24 text-center">Số lần vào</th>
                  <th className="w-28">Lần cuối</th>
                  <th className="w-56 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v: any) => {
                  const checked = selectedVehicleIds.includes(v.id);
                  return (
                    <tr key={v.id} className={checked ? 'bg-blue-50/60' : ''}>
                      <td className="text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedVehicleIds([...selectedVehicleIds, v.id]);
                            else setSelectedVehicleIds(selectedVehicleIds.filter((id) => id !== v.id));
                          }}
                        />
                      </td>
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
                        <div className="text-xs text-slate-400">
                          {[v.year && `Đời ${v.year}`, v.color && `Màu ${v.color}`].filter(Boolean).join(' • ')}
                        </div>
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
                        <div className="inline-flex items-center gap-1">
                          <button className="btn-outline px-2 py-1 text-xs" onClick={() => setViewingVehicleId(v.id)}>
                            <History size={13} /> Hồ sơ SC
                          </button>
                          <button className="btn-primary px-2 py-1 text-xs" onClick={() => onCreateRoForVehicle(v)}>
                            <Wrench size={13} /> + Lập lệnh
                          </button>
                          <button
                            title="Sửa hồ sơ xe"
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                            onClick={() => setEditingVehicle(v)}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            title="Xóa xe"
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            onClick={async () => {
                              if (!(await confirm({ message: `Xóa xe biển số "${v.plate}"?`, danger: true }))) return;
                              try {
                                await api('deleteVehicle', v.id);
                                notify(`Đã xóa xe ${v.plate}`);
                                loadData();
                                broadcastRefresh();
                              } catch (e: any) {
                                notify(e.message, 'error');
                              }
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!vehicles.length && (
                  <tr>
                    <td colSpan={9}>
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
            broadcastRefresh();
          }}
        />
      )}

      {/* Modal: Edit Single Vehicle */}
      {editingVehicle && (
        <VehicleEditorModal
          vehicle={editingVehicle}
          customers={allCustomers}
          existingVehicles={allVehicles}
          onClose={() => setEditingVehicle(null)}
          onSaved={() => {
            setEditingVehicle(null);
            loadData();
            broadcastRefresh();
          }}
        />
      )}

      {/* Modal: Bulk Upload / Edit / Delete Vehicles & Customers via Excel / Copy-Paste */}
      {bulkExcelState.open && (
        <VehicleBulkExcelModal
          customers={allCustomers}
          existingVehicles={allVehicles}
          defaultCustomerId={bulkExcelState.defaultCustomerId || null}
          onDownloadSample={downloadExcelSample}
          onExportCurrent={(cid) => {
            const list = cid ? allVehicles.filter((v) => v.customer_id === cid) : allVehicles;
            exportVehiclesToExcel(list, cid ? `Danh_Sach_Xe_Khach_Hang_${cid}.xlsx` : undefined);
          }}
          onClose={() => setBulkExcelState({ open: false })}
          onApplied={async () => {
            setBulkExcelState({ open: false });
            await loadData();
            broadcastRefresh();
          }}
        />
      )}

      {/* Modal: Spreadsheet-style Bulk Edit Selected Vehicles */}
      {bulkEditVehicles && (
        <BulkEditVehiclesModal
          initialRows={bulkEditVehicles}
          customers={allCustomers}
          onClose={() => setBulkEditVehicles(null)}
          onSaved={async () => {
            setBulkEditVehicles(null);
            await loadData();
            broadcastRefresh();
          }}
        />
      )}

      {/* Modal: Customer Full History + Fleet Management */}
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
          onEditVehicle={(veh) => {
            setViewingCustomerId(null);
            setEditingVehicle(veh);
          }}
          onBulkExcelForCustomer={(cid) => {
            setViewingCustomerId(null);
            setBulkExcelState({ open: true, defaultCustomerId: cid });
          }}
          onBulkGridForCustomer={(cid) => {
            const list = allVehicles.filter((v) => v.customer_id === cid).map((v) => ({ ...v }));
            setViewingCustomerId(null);
            setBulkEditVehicles(
              list.length
                ? list
                : [
                    {
                      customer_id: cid,
                      plate: '',
                      brand: '',
                      model: '',
                      year: '',
                      color: '',
                      vin: '',
                      engine_no: '',
                      last_odo: 0
                    }
                  ]
            );
          }}
          onChanged={async () => {
            await loadData();
            broadcastRefresh();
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

// ============================================================
// Modal 1: Bulk Add / Edit / Delete Vehicles & Customers via Excel (.xlsx/.csv) or Copy-Paste
// ============================================================
function VehicleBulkExcelModal({
  customers,
  existingVehicles,
  defaultCustomerId,
  onDownloadSample,
  onExportCurrent,
  onClose,
  onApplied
}: {
  customers: Customer[];
  existingVehicles: Vehicle[];
  defaultCustomerId: number | null;
  onDownloadSample: () => Promise<void>;
  onExportCurrent: (customerId?: number | null) => void;
  onClose: () => void;
  onApplied: () => Promise<void>;
}) {
  const { notify } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [targetCustomerId, setTargetCustomerId] = useState<number | null>(defaultCustomerId);
  const [rows, setRows] = useState<ParsedVehicleExcelRow[]>([]);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [saving, setSaving] = useState(false);

  const existingByPlate = useMemo(() => {
    const m = new Map<string, Vehicle>();
    for (const v of existingVehicles) {
      m.set(compactPlate(v.plate), v);
    }
    return m;
  }, [existingVehicles]);

  const existingById = useMemo(() => {
    const m = new Map<number, Vehicle>();
    for (const v of existingVehicles) {
      m.set(v.id, v);
    }
    return m;
  }, [existingVehicles]);

  const defaultCustomerName = useMemo(
    () => customers.find((c) => c.id === targetCustomerId)?.name || '',
    [customers, targetCustomerId]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseVehicleExcelBuffer(buf);
      if (!parsed.length) {
        notify('Không tìm thấy dòng biển số xe hợp lệ trong file Excel này.', 'error');
      } else {
        setRows(parsed);
        notify(`Đã đọc ${parsed.length} dòng xe từ file "${file.name}"!`);
      }
    } catch (err: any) {
      notify('Lỗi đọc file Excel: ' + err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleParsePaste = () => {
    const parsed = parseVehicleClipboardText(pasteText);
    if (!parsed.length) {
      notify('Không nhận diện được dữ liệu. Hãy copy các dòng từ Excel rồi dán vào.', 'error');
      return;
    }
    setRows((prev) => [...prev, ...parsed]);
    setPasteText('');
    setPasteMode(false);
    notify(`Đã nạp ${parsed.length} dòng xe từ bảng dán!`);
  };

  const addBlankRow = () => {
    setRows((prev) => [
      ...prev,
      {
        vehicle_id: null,
        plate: '',
        brand: '',
        model: '',
        year: '',
        color: '',
        vin: '',
        engine_no: '',
        last_odo: 0,
        notes: '',
        customer_code: '',
        customer_name: defaultCustomerName,
        customer_phone: '',
        customer_type: 'individual',
        customer_tax_code: '',
        customer_address: '',
        action: 'upsert'
      }
    ]);
  };

  const updateRow = (idx: number, patch: Partial<ParsedVehicleExcelRow>) => {
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const stats = useMemo(() => {
    let toCreate = 0;
    let toUpdate = 0;
    let toDelete = 0;
    for (const r of rows) {
      if (!r.plate.trim()) continue;
      const hit = (r.vehicle_id && existingById.get(r.vehicle_id)) || existingByPlate.get(compactPlate(r.plate));
      if (r.action === 'delete') toDelete++;
      else if (hit) toUpdate++;
      else toCreate++;
    }
    return { toCreate, toUpdate, toDelete };
  }, [rows, existingById, existingByPlate]);

  const applyBulk = async () => {
    const valid = rows.filter((r) => r.plate.trim());
    if (!valid.length) {
      notify('Chưa có dòng biển số xe nào để thực hiện.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await api<{
        created: number;
        updated: number;
        deleted: number;
        customersCreated: number;
        skipped: { plate: string; reason: string }[];
      }>('bulkSyncVehiclesAndCustomers', {
        defaultCustomerId: targetCustomerId,
        rows: valid
      });
      const parts: string[] = [];
      if (res.created > 0) parts.push(`thêm mới ${res.created} xe`);
      if (res.updated > 0) parts.push(`cập nhật ${res.updated} xe`);
      if (res.deleted > 0) parts.push(`xóa ${res.deleted} xe`);
      if (res.customersCreated > 0) parts.push(`tạo mới ${res.customersCreated} khách hàng`);
      const summary = parts.length ? `Đã ${parts.join(', ')}!` : 'Đã đồng bộ danh sách xe!';
      if (res.skipped.length > 0) {
        notify(
          `${summary} Bỏ qua ${res.skipped.length} dòng: ${res.skipped
            .slice(0, 3)
            .map((s) => `${s.plate} (${s.reason})`)
            .join('; ')}`,
          'info'
        );
      } else {
        notify(summary);
      }
      await onApplied();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Thêm mới • Sửa • Xóa hàng loạt Xe & Khách hàng bằng File Excel"
      onClose={onClose}
      width="max-w-7xl"
      fullHeight
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">
              + Thêm mới: {stats.toCreate} xe
            </span>
            <span className="rounded bg-blue-100 px-2.5 py-1 font-bold text-blue-800">
              ✎ Cập nhật (Sửa): {stats.toUpdate} xe
            </span>
            <span className="rounded bg-rose-100 px-2.5 py-1 font-bold text-rose-800">
              ✕ Xóa: {stats.toDelete} xe
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn-outline" onClick={onClose}>
              Hủy
            </button>
            <button
              disabled={saving || rows.length === 0}
              className="btn-primary"
              onClick={applyBulk}
            >
              {saving
                ? 'Đang xử lý...'
                : `Áp dụng hàng loạt (${stats.toCreate + stats.toUpdate + stats.toDelete} xe)`}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex h-full flex-col gap-3 p-5">
        {/* Top bar: Upload Excel / Download Sample / Export existing to edit / Default customer */}
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 md:grid-cols-12">
          <div className="md:col-span-7 flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleFileChange}
            />
            <button className="btn-success" onClick={() => fileRef.current?.click()}>
              <Upload size={16} /> 1. Chọn file Excel (.xlsx / .csv) tải lên
            </button>
            <button className="btn-outline bg-white" onClick={() => setPasteMode((v) => !v)}>
              <ClipboardPaste size={15} /> Dán từ Excel (Ctrl+V)
            </button>
            <button className="btn-outline bg-white" onClick={onDownloadSample}>
              <Download size={15} /> Tải file Excel Mẫu
            </button>
            <button
              className="btn-outline bg-white"
              onClick={() => onExportCurrent(targetCustomerId)}
              title="Xuất danh sách xe hiện có ra Excel, sửa hàng loạt trên Excel rồi tải ngược lại vào đây"
            >
              <FileSpreadsheet size={15} /> Xuất xe hiện có ra Excel để sửa
            </button>
          </div>

          <div className="md:col-span-5">
            <Field label="Gắn vào Khách hàng mặc định (nếu file Excel chỉ có danh sách xe của 1 công ty/khách)">
              <Combobox
                value={targetCustomerId}
                placeholder="Tự động theo cột 'Tên khách hàng' trong file Excel..."
                options={customers.map((c) => ({
                  value: c.id,
                  label: c.name,
                  sub: `${c.code} • ${c.phone || 'Chưa có SĐT'}`
                }))}
                onChange={(val) => setTargetCustomerId(val)}
              />
            </Field>
          </div>
        </div>

        <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <b>Cơ chế thông minh 3-trong-1:</b> Biển số chưa có sẽ tự <b>Thêm mới</b> (tự tạo khách hàng nếu tên khách chưa có) • Biển số đã tồn tại (hoặc khớp cột <code>ID Xe</code> khi xuất từ GaraPro) sẽ tự <b>Cập nhật sửa thông tin</b> • Cột <code>Thao tác</code> gõ <b>XOA</b> (hoặc chọn <i>Xóa xe</i> ở bảng dưới) sẽ <b>Xóa xe</b> đó.
        </div>

        {pasteMode && (
          <div className="rounded-lg border border-amber-300 bg-amber-50/60 p-3 space-y-2">
            <div className="text-xs font-semibold text-amber-900">
              Copy vùng bảng trong Excel (có hoặc không có dòng tiêu đề) rồi nhấn Ctrl+V vào ô bên dưới:
            </div>
            <textarea
              rows={4}
              autoFocus
              className="input font-mono text-xs"
              placeholder={'Biển số xe\tHãng xe\tDòng xe\tNăm SX\tMàu\tODO\tTên khách hàng\tĐiện thoại\n30H-999.88\tToyota\tCamry\t2023\tĐen\t15000\tCông ty Vận tải ABC\t0909111222'}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button className="btn-outline py-1 text-xs" onClick={() => setPasteMode(false)}>
                Đóng khung dán
              </button>
              <button className="btn-primary py-1 text-xs" onClick={handleParsePaste}>
                Đưa dữ liệu vào bảng xem trước
              </button>
            </div>
          </div>
        )}

        {/* Editable Preview Table */}
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold uppercase text-slate-500">
            Bảng xem trước & chỉnh sửa trực tiếp trước khi lưu ({rows.length} dòng):
          </div>
          <div className="flex gap-2">
            <button className="btn-outline py-1 text-xs" onClick={addBlankRow}>
              <Plus size={13} /> + Thêm 1 dòng trống
            </button>
            {rows.length > 0 && (
              <button className="btn-ghost py-1 text-xs text-rose-600" onClick={() => setRows([])}>
                Xóa trắng bảng tạm
              </button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-lg border bg-white">
          <table className="table-base text-xs">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="w-28">Trạng thái</th>
                <th className="w-32">Biển số xe (*)</th>
                <th className="w-28">Hãng xe</th>
                <th className="w-36">Dòng xe</th>
                <th className="w-16">Năm</th>
                <th className="w-20">Màu</th>
                <th className="w-36">Số khung (VIN)</th>
                <th className="w-28">Số máy</th>
                <th className="w-24">ODO (km)</th>
                <th className="w-44">Tên khách hàng / Công ty</th>
                <th className="w-28">Điện thoại</th>
                <th className="w-24">MST</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const hit =
                  (r.vehicle_id && existingById.get(r.vehicle_id)) ||
                  (r.plate.trim() ? existingByPlate.get(compactPlate(r.plate)) : undefined);
                const isDel = r.action === 'delete';
                return (
                  <tr key={idx} className={isDel ? 'bg-rose-50/60' : hit ? 'bg-blue-50/30' : ''}>
                    <td>
                      <select
                        className={`input-sm text-xs font-bold ${
                          isDel
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : hit
                            ? 'border-blue-300 bg-blue-50 text-blue-700'
                            : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                        }`}
                        value={r.action}
                        onChange={(e) => updateRow(idx, { action: e.target.value as 'upsert' | 'delete' })}
                      >
                        <option value="upsert">{hit ? '✎ Cập nhật' : '+ Thêm mới'}</option>
                        <option value="delete">✕ Xóa xe</option>
                      </select>
                    </td>
                    <td>
                      <input
                        className="input-sm font-mono font-bold uppercase"
                        value={r.plate}
                        placeholder="30H-123.45"
                        onChange={(e) => updateRow(idx, { plate: e.target.value.toUpperCase() })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.brand}
                        placeholder="Toyota"
                        onChange={(e) => updateRow(idx, { brand: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.model}
                        placeholder="Vios 1.5G"
                        onChange={(e) => updateRow(idx, { model: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.year}
                        placeholder="2023"
                        onChange={(e) => updateRow(idx, { year: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.color}
                        placeholder="Trắng"
                        onChange={(e) => updateRow(idx, { color: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm font-mono uppercase"
                        value={r.vin}
                        onChange={(e) => updateRow(idx, { vin: e.target.value.toUpperCase() })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm font-mono uppercase"
                        value={r.engine_no}
                        onChange={(e) => updateRow(idx, { engine_no: e.target.value.toUpperCase() })}
                      />
                    </td>
                    <td>
                      <NumberInput
                        className="input-sm text-right"
                        decimals={0}
                        value={r.last_odo}
                        onChange={(v) => updateRow(idx, { last_odo: v })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.customer_name}
                        placeholder={defaultCustomerName || (hit as any)?.customer_name || 'Tên khách / Công ty'}
                        onChange={(e) => updateRow(idx, { customer_name: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.customer_phone}
                        placeholder={(hit as any)?.customer_phone || '09xx...'}
                        onChange={(e) => updateRow(idx, { customer_phone: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.customer_tax_code}
                        onChange={(e) => updateRow(idx, { customer_tax_code: e.target.value })}
                      />
                    </td>
                    <td className="text-center">
                      <button
                        type="button"
                        title="Bỏ dòng này khỏi danh sách tải lên"
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={13}>
                    <div className="py-14 text-center text-slate-400 space-y-2">
                      <FileSpreadsheet size={36} className="mx-auto text-emerald-500 opacity-80" />
                      <div className="text-sm font-semibold text-slate-600">
                        Bấm "1. Chọn file Excel (.xlsx / .csv) tải lên" hoặc "Dán từ Excel (Ctrl+V)" để nạp danh sách xe
                      </div>
                      <div className="text-xs">
                        Mẹo sửa nhanh hàng loạt: Bấm <b>"Xuất xe hiện có ra Excel để sửa"</b>, chỉnh sửa trên Excel rồi tải file đó lên lại!
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================
// Modal 2: Spreadsheet-style Bulk Edit Selected Vehicles directly in App
// ============================================================
function BulkEditVehiclesModal({
  initialRows,
  customers,
  onClose,
  onSaved
}: {
  initialRows: any[];
  customers: Customer[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>(initialRows);
  const [batchCustomerId, setBatchCustomerId] = useState<number | null>(null);
  const [batchBrand, setBatchBrand] = useState('');
  const [batchModel, setBatchModel] = useState('');
  const [saving, setSaving] = useState(false);

  const customerOptions = useMemo(
    () =>
      customers.map((c) => ({
        value: c.id,
        label: c.name,
        sub: `${c.code} • ${c.phone || ''}`
      })),
    [customers]
  );

  const updateRow = (idx: number, patch: any) => {
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const applyBatchFields = () => {
    if (!batchCustomerId && !batchBrand.trim() && !batchModel.trim()) {
      notify('Hãy chọn Chủ sở hữu, Hãng xe hoặc Dòng xe cần gán đồng loạt.', 'info');
      return;
    }
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        customer_id: batchCustomerId || r.customer_id,
        brand: batchBrand.trim() || r.brand,
        model: batchModel.trim() || r.model
      }))
    );
    notify(`Đã điền đồng loạt cho ${rows.length} dòng xe trong bảng!`);
  };

  const addNewRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: undefined,
        customer_id: prev[prev.length - 1]?.customer_id || customers[0]?.id || 0,
        plate: '',
        brand: '',
        model: '',
        year: '',
        color: '',
        vin: '',
        engine_no: '',
        last_odo: 0,
        notes: ''
      }
    ]);
  };

  const saveAll = async () => {
    const valid = rows.filter((r) => String(r.plate || '').trim());
    if (!valid.length) {
      notify('Vui lòng nhập ít nhất 1 biển số xe', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ created: number; updated: number }>('bulkUpdateVehicles', valid);
      notify(`Đã lưu hàng loạt thành công (${res.updated} xe cập nhật, ${res.created} xe thêm mới)!`);
      await onSaved();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Sửa bảng hàng loạt (${rows.length} đầu xe)`}
      onClose={onClose}
      width="max-w-7xl"
      fullHeight
      footer={
        <div className="flex w-full items-center justify-between">
          <button className="btn-outline" onClick={addNewRow}>
            <Plus size={15} /> + Thêm dòng xe mới vào bảng
          </button>
          <div className="flex gap-2">
            <button className="btn-outline" onClick={onClose}>
              Hủy
            </button>
            <button disabled={saving} className="btn-primary" onClick={saveAll}>
              {saving ? 'Đang lưu...' : `Lưu toàn bộ (${rows.length} xe)`}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex h-full flex-col gap-3 p-5">
        {/* Quick batch-apply bar */}
        <div className="grid grid-cols-1 items-end gap-2.5 rounded-lg border border-amber-200 bg-amber-50/60 p-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <Field label="Gán nhanh Chủ sở hữu cho tất cả dòng bên dưới">
              <Combobox
                value={batchCustomerId}
                placeholder="Giữ nguyên chủ xe từng dòng..."
                options={customerOptions}
                onChange={(val) => setBatchCustomerId(val)}
              />
            </Field>
          </div>
          <div className="md:col-span-3">
            <Field label="Gán nhanh Hãng xe">
              <input
                className="input"
                placeholder="VD: Toyota..."
                value={batchBrand}
                onChange={(e) => setBatchBrand(e.target.value)}
              />
            </Field>
          </div>
          <div className="md:col-span-3">
            <Field label="Gán nhanh Dòng xe">
              <input
                className="input"
                placeholder="VD: Vios 1.5G..."
                value={batchModel}
                onChange={(e) => setBatchModel(e.target.value)}
              />
            </Field>
          </div>
          <div className="md:col-span-2">
            <button type="button" className="btn-outline w-full bg-white" onClick={applyBatchFields}>
              Điền đồng loạt
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-lg border bg-white">
          <table className="table-base text-xs">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="w-10 text-center">#</th>
                <th className="w-32">Biển số xe (*)</th>
                <th className="w-56">Chủ sở hữu (*)</th>
                <th className="w-28">Hãng xe</th>
                <th className="w-36">Dòng xe</th>
                <th className="w-16">Năm</th>
                <th className="w-20">Màu sơn</th>
                <th className="w-36">Số khung (VIN)</th>
                <th className="w-28">Số máy</th>
                <th className="w-24">ODO (km)</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.id || `new-${idx}`}>
                  <td className="text-center text-slate-400">{idx + 1}</td>
                  <td>
                    <input
                      className="input-sm font-mono font-bold uppercase"
                      value={r.plate || ''}
                      placeholder="30H-123.45"
                      onChange={(e) => updateRow(idx, { plate: e.target.value.toUpperCase() })}
                    />
                  </td>
                  <td>
                    <Combobox
                      value={r.customer_id}
                      allowClear={false}
                      options={customerOptions}
                      onChange={(val) => updateRow(idx, { customer_id: val })}
                    />
                  </td>
                  <td>
                    <input
                      className="input-sm"
                      value={r.brand || ''}
                      onChange={(e) => updateRow(idx, { brand: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="input-sm"
                      value={r.model || ''}
                      onChange={(e) => updateRow(idx, { model: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="input-sm"
                      value={r.year || ''}
                      onChange={(e) => updateRow(idx, { year: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="input-sm"
                      value={r.color || ''}
                      onChange={(e) => updateRow(idx, { color: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="input-sm font-mono uppercase"
                      value={r.vin || ''}
                      onChange={(e) => updateRow(idx, { vin: e.target.value.toUpperCase() })}
                    />
                  </td>
                  <td>
                    <input
                      className="input-sm font-mono uppercase"
                      value={r.engine_no || ''}
                      onChange={(e) => updateRow(idx, { engine_no: e.target.value.toUpperCase() })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      className="input-sm text-right"
                      decimals={0}
                      value={r.last_odo || 0}
                      onChange={(v) => updateRow(idx, { last_odo: v })}
                    />
                  </td>
                  <td className="text-center">
                    <button
                      type="button"
                      title="Bỏ dòng khỏi bảng sửa này (không xóa xe trong CSDL)"
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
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
    </Modal>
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
  onEditVehicle,
  onBulkExcelForCustomer,
  onBulkGridForCustomer,
  onChanged,
  onPreview
}: {
  customerId: number;
  profile: GarageProfile;
  onClose: () => void;
  onOpenRo: (id: number) => void;
  onAddVehicle: (customerId: number) => void;
  onEditVehicle: (vehicle: any) => void;
  onBulkExcelForCustomer: (customerId: number) => void;
  onBulkGridForCustomer: (customerId: number) => void;
  onChanged: () => Promise<void>;
  onPreview: (p: any) => void;
}) {
  const { notify } = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<any>(null);

  const reload = () => api('getCustomer', customerId).then(setData);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      title={`Hồ sơ & Danh sách Xe của Khách hàng: ${data.name} (${data.code})`}
      onClose={onClose}
      width="max-w-4xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button className="btn-success" onClick={() => onBulkExcelForCustomer(data.id)}>
              <Upload size={15} /> Nhập / Sửa / Xóa loạt xe bằng Excel
            </button>
            <button className="btn-outline" onClick={() => onBulkGridForCustomer(data.id)}>
              <Edit3 size={15} /> Sửa bảng loạt xe
            </button>
            <button className="btn-outline" onClick={() => onAddVehicle(data.id)}>
              + Thêm 1 xe
            </button>
          </div>
          <button className="btn-primary" onClick={printHistory}>
            <Printer size={16} /> In / Xuất Excel Lịch sử KH
          </button>
        </div>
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
          <div className="mb-1.5 text-xs font-bold uppercase text-slate-500">
            Danh sách xe thuộc khách hàng này ({data.vehicles?.length || 0} xe):
          </div>
          <div className="flex flex-wrap gap-2">
            {(data.vehicles || []).map((v: any) => (
              <div key={v.id} className="flex items-start justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-xs shadow-sm">
                <div>
                  <div className="font-mono text-sm font-bold text-blue-700">{v.plate}</div>
                  <div className="text-slate-600">{[v.brand, v.model, v.year].filter(Boolean).join(' ') || 'Chưa rõ dòng xe'}</div>
                  <div className="text-slate-400">ODO: {formatNumber(v.last_odo, 0)} km • {v.ro_count} lần vào</div>
                </div>
                <div className="flex flex-col gap-1">
                  <button
                    title="Sửa xe"
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-600"
                    onClick={() => onEditVehicle(v)}
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    title="Xóa xe"
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    onClick={async () => {
                      if (!(await confirm({ message: `Xóa xe ${v.plate} của khách hàng ${data.name}?`, danger: true }))) return;
                      try {
                        await api('deleteVehicle', v.id);
                        notify(`Đã xóa xe ${v.plate}`);
                        await reload();
                        await onChanged();
                      } catch (e: any) {
                        notify(e.message, 'error');
                      }
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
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
