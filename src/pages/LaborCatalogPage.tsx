import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Wrench,
  Plus,
  Edit3,
  Trash2,
  Upload,
  Download,
  FileSpreadsheet,
  CheckSquare,
  ClipboardPaste
} from 'lucide-react';
import { api } from '../api';
import { GarageProfile, LaborService } from '../types';
import {
  EmptyState,
  Field,
  Modal,
  NumberInput,
  PageHeader,
  SearchBox,
  VatPicker,
  useConfirm,
  useToast
} from '../components/ui';
import { formatCurrency, formatNumber, matchesSearch, normalizeItemName } from '../utils/format';
import { saveExcelWorkbook } from '../utils/excel';
import { ParsedLaborExcelRow, parseLaborClipboardText, parseLaborExcelBuffer } from '../utils/importers';

const DEFAULT_CATEGORIES = [
  'Bảo dưỡng định kỳ',
  'Máy - Gầm',
  'Phanh - Lái - Treo',
  'Điện - Điều hòa',
  'Đồng - Sơn',
  'Lốp - Cân chỉnh',
  'Chăm sóc - Làm đẹp xe',
  'Nhân công chung'
];

export function LaborCatalogPage({ profile }: { profile: GarageProfile }) {
  const { notify } = useToast();
  const confirm = useConfirm();
  const defaultVat = profile.defaultVatRate ?? 8;

  const [items, setItems] = useState<LaborService[]>([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [editingItem, setEditingItem] = useState<Partial<LaborService> | null>(null);
  const [bulkEditRows, setBulkEditRows] = useState<any[] | null>(null);
  const [showExcelModal, setShowExcelModal] = useState(false);

  const broadcastRefresh = () => {
    window.dispatchEvent(new CustomEvent('garapro:refresh', { detail: 'repair_orders' }));
  };

  const loadData = async () => {
    const rows = await api<LaborService[]>('listLaborServices', '', '');
    setItems(rows);
    setSelectedIds((prev) => prev.filter((id) => rows.some((r) => r.id === id)));
  };

  useEffect(() => {
    loadData();
    const onRefresh = (e: any) => {
      if (e.detail === 'labor_catalog') loadData();
    };
    window.addEventListener('garapro:refresh', onRefresh);
    return () => window.removeEventListener('garapro:refresh', onRefresh);
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>([...DEFAULT_CATEGORIES, ...items.map((i) => i.category).filter(Boolean)]);
    return Array.from(set);
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((i) => {
      if (catFilter && i.category !== catFilter) return false;
      return matchesSearch(`${i.code} ${i.name} ${i.category} ${i.notes || ''}`, search);
    });
  }, [items, catFilter, search]);

  const allVisibleSelected = filtered.length > 0 && filtered.every((i) => selectedIds.includes(i.id));

  const exportToExcel = async (list: LaborService[], fileName = 'Bang_Gia_Nhan_Cong_GaraPro.xlsx') => {
    await saveExcelWorkbook(fileName, [
      {
        name: 'BangNhanCong',
        colWidths: [8, 14, 42, 22, 10, 16, 10, 14, 14, 22, 24, 14],
        rows: [
          [
            'ID',
            'Mã CV',
            'Tên hạng mục nhân công / dịch vụ',
            'Nhóm công việc',
            'ĐVT',
            'Đơn giá',
            'VAT %',
            'Loại HH',
            'Hoa hồng thợ',
            'Bảo hành',
            'Ghi chú',
            'Thao tác'
          ],
          ...list.map((i) => [
            i.id,
            i.code,
            i.name,
            i.category,
            i.unit,
            i.price,
            i.vat_rate,
            i.commission_type === 'fixed' ? 'Khoán VNĐ' : '% Công',
            i.commission_value || 0,
            i.warranty || '',
            i.notes || '',
            ''
          ])
        ]
      }
    ]);
    notify('Đã xuất Bảng giá Nhân công ra file Excel!');
  };

  const downloadSampleExcel = async () => {
    await saveExcelWorkbook('Mau_Bang_Gia_Nhan_Cong_GaraPro.xlsx', [
      {
        name: 'MauNhanCong',
        colWidths: [14, 42, 22, 10, 16, 10, 14, 14, 22, 22, 14],
        rows: [
          [
            'Mã CV',
            'Tên hạng mục nhân công / dịch vụ',
            'Nhóm công việc',
            'ĐVT',
            'Đơn giá',
            'VAT %',
            'Loại HH',
            'Hoa hồng thợ',
            'Bảo hành',
            'Ghi chú',
            'Thao tác'
          ],
          ['NC-BD10', 'Công bảo dưỡng cấp 10.000 km', 'Bảo dưỡng định kỳ', 'Xe', 300000, 8, '% Công', 30, '01 tháng', '', ''],
          ['NC-MG10', 'Công hạ hộp số kiểm tra đại tu', 'Máy - Gầm', 'Xe', 2500000, 8, '% Công', 30, '06 tháng', '', ''],
          ['NC-DS10', 'Công sơn quây toàn bộ xe Sedan', 'Đồng - Sơn', 'Xe', 9500000, 8, '% Công', 35, '12 tháng màu sơn', '', '']
        ]
      }
    ]);
  };

  const handleBulkDelete = async (ids: number[]) => {
    if (!ids.length) return;
    if (
      !(await confirm({
        title: `Xóa ${ids.length} hạng mục nhân công`,
        message: `Xác nhận xóa ${ids.length} hạng mục nhân công đã chọn khỏi bảng giá?`,
        danger: true
      }))
    )
      return;
    try {
      const res = await api<{ deleted: number }>('bulkDeleteLaborServices', ids);
      notify(`Đã xóa ${res.deleted} hạng mục nhân công`);
      setSelectedIds([]);
      await loadData();
      broadcastRefresh();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleQuickVatChange = async (item: LaborService, nextVat: number) => {
    if (item.vat_rate === nextVat) return;
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, vat_rate: nextVat } : x)));
    try {
      await api('saveLaborService', { ...item, vat_rate: nextVat });
      broadcastRefresh();
    } catch (e: any) {
      notify(e.message, 'error');
      loadData();
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<Wrench size={20} />}
        title="Bảng Giá Nhân Công & Dịch Vụ Sửa Chữa"
        subtitle={`${items.length} hạng mục công việc`}
        actions={
          <>
            <button className="btn-success" onClick={() => setShowExcelModal(true)}>
              <Upload size={16} /> Nhập / Sửa / Xóa từ Excel
            </button>
            <button className="btn-outline" onClick={() => exportToExcel(filtered)}>
              <Download size={16} /> Xuất Excel
            </button>
            <button
              className="btn-outline"
              onClick={() => {
                const target = selectedIds.length
                  ? items.filter((i) => selectedIds.includes(i.id))
                  : filtered.length
                  ? filtered
                  : items;
                setBulkEditRows(
                  target.length
                    ? target.map((i) => ({ ...i }))
                    : [
                        {
                          code: '',
                          name: '',
                          category: 'Bảo dưỡng định kỳ',
                          unit: 'Lần',
                          price: 0,
                          vat_rate: defaultVat,
                          commission_type: 'percent',
                          commission_value: 30,
                          warranty: ''
                        }
                      ]
                );
              }}
            >
              <Edit3 size={15} /> Sửa bảng hàng loạt ({selectedIds.length || filtered.length})
            </button>
            <button
              className="btn-primary"
              onClick={() =>
                setEditingItem({
                  category: catFilter || 'Bảo dưỡng định kỳ',
                  unit: 'Lần',
                  price: 0,
                  vat_rate: defaultVat,
                  commission_type: 'percent',
                  commission_value: 30,
                  warranty: ''
                })
              }
            >
              <Plus size={16} /> + Thêm nhân công
            </button>
          </>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-white px-6 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={search} onChange={setSearch} placeholder="Tìm mã, tên nhân công, nhóm..." className="w-80" />
          <select className="input w-56" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
            <option value="">Tất cả nhóm công việc</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Bulk Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-blue-50 px-6 py-2 text-sm">
          <div className="flex items-center gap-2 font-semibold text-blue-900">
            <CheckSquare size={16} className="text-blue-600" />
            <span>Đã chọn {selectedIds.length} hạng mục nhân công</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn-primary py-1 text-xs"
              onClick={() => {
                const subset = items.filter((i) => selectedIds.includes(i.id)).map((i) => ({ ...i }));
                setBulkEditRows(subset);
              }}
            >
              <Edit3 size={14} /> Sửa hàng loạt ({selectedIds.length})
            </button>
            <button
              className="btn-outline bg-white py-1 text-xs"
              onClick={() => {
                const subset = items.filter((i) => selectedIds.includes(i.id));
                exportToExcel(subset, `Bang_Nhan_Cong_Da_Chon_${subset.length}.xlsx`);
              }}
            >
              <Download size={14} /> Xuất {selectedIds.length} mục ra Excel
            </button>
            <button className="btn-danger py-1 text-xs" onClick={() => handleBulkDelete(selectedIds)}>
              <Trash2 size={14} /> Xóa hàng loạt ({selectedIds.length})
            </button>
            <button className="btn-ghost py-1 text-xs" onClick={() => setSelectedIds([])}>
              Bỏ chọn
            </button>
          </div>
        </div>
      )}

      {/* Main Table */}
      <div className="flex-1 overflow-auto p-6">
        <div className="card overflow-hidden">
          <table className="table-base">
            <thead>
              <tr>
                <th className="w-10 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds(Array.from(new Set([...selectedIds, ...filtered.map((i) => i.id)])));
                      } else {
                        const vis = new Set(filtered.map((i) => i.id));
                        setSelectedIds(selectedIds.filter((id) => !vis.has(id)));
                      }
                    }}
                  />
                </th>
                <th className="w-28">Mã CV</th>
                <th>Tên hạng mục nhân công / dịch vụ</th>
                <th className="w-44">Nhóm công việc</th>
                <th className="w-20 text-center">ĐVT</th>
                <th className="w-36 text-right">Đơn giá chuẩn</th>
                <th className="w-32 text-center">Thuế VAT</th>
                <th className="w-32 text-center">Hoa hồng thợ</th>
                <th className="w-36">Bảo hành</th>
                <th className="w-24 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const checked = selectedIds.includes(item.id);
                return (
                  <tr key={item.id} className={checked ? 'bg-blue-50/60' : ''}>
                    <td className="text-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedIds([...selectedIds, item.id]);
                          else setSelectedIds(selectedIds.filter((id) => id !== item.id));
                        }}
                      />
                    </td>
                    <td className="font-mono text-xs font-bold text-blue-700">{item.code}</td>
                    <td>
                      <div className="font-semibold text-slate-800">{item.name}</div>
                      {item.notes && <div className="text-xs text-slate-400">{item.notes}</div>}
                    </td>
                    <td>
                      <span className="badge border-slate-200 bg-slate-50 text-slate-700">{item.category}</span>
                    </td>
                    <td className="text-center text-xs font-medium">{item.unit}</td>
                    <td className="text-right font-bold text-slate-900">{formatCurrency(item.price)}</td>
                    <td className="text-center">
                      <VatPicker value={item.vat_rate} onChange={(v) => handleQuickVatChange(item, v)} />
                    </td>
                    <td className="text-center text-xs font-medium text-amber-700">
                      {item.commission_value > 0
                        ? item.commission_type === 'fixed'
                          ? formatCurrency(item.commission_value)
                          : `${formatNumber(item.commission_value)}%`
                        : '-'}
                    </td>
                    <td className="text-xs text-emerald-700">{item.warranty || '-'}</td>
                    <td className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          title="Sửa hạng mục"
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                          onClick={() => setEditingItem(item)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          title="Xóa hạng mục"
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          onClick={async () => {
                            if (!(await confirm({ message: `Xóa hạng mục "${item.name}"?`, danger: true }))) return;
                            await api('deleteLaborService', item.id);
                            notify('Đã xóa hạng mục nhân công');
                            loadData();
                            broadcastRefresh();
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!filtered.length && (
                <tr>
                  <td colSpan={10}>
                    <EmptyState text="Chưa có hạng mục nhân công nào" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Single Add / Edit Modal */}
      {editingItem && (
        <LaborEditorModal
          item={editingItem}
          categories={categories}
          defaultVat={defaultVat}
          onClose={() => setEditingItem(null)}
          onSaved={async () => {
            setEditingItem(null);
            await loadData();
            broadcastRefresh();
          }}
        />
      )}

      {/* Spreadsheet Inline Bulk Edit / Bulk Add Modal */}
      {bulkEditRows && (
        <BulkEditLaborModal
          initialRows={bulkEditRows}
          categories={categories}
          defaultVat={defaultVat}
          onClose={() => setBulkEditRows(null)}
          onSaved={async () => {
            setBulkEditRows(null);
            await loadData();
            broadcastRefresh();
          }}
        />
      )}

      {/* Bulk Excel Upload / Paste Modal */}
      {showExcelModal && (
        <LaborBulkExcelModal
          existingItems={items}
          defaultVat={defaultVat}
          onDownloadSample={downloadSampleExcel}
          onExportCurrent={() => exportToExcel(items)}
          onClose={() => setShowExcelModal(false)}
          onApplied={async () => {
            setShowExcelModal(false);
            await loadData();
            broadcastRefresh();
          }}
        />
      )}
    </div>
  );
}

// ============================================================
// Modal 1: Add / Edit Single Labor Service
// ============================================================
function LaborEditorModal({
  item,
  categories,
  defaultVat,
  onClose,
  onSaved
}: {
  item: Partial<LaborService>;
  categories: string[];
  defaultVat: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [form, setForm] = useState<any>({ ...item });

  const save = async () => {
    try {
      await api('saveLaborService', form);
      notify('Đã lưu hạng mục nhân công');
      await onSaved();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <Modal
      title={form.id ? `Sửa nhân công: ${form.name}` : 'Thêm hạng mục nhân công mới'}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Hủy
          </button>
          <button className="btn-primary" onClick={save}>
            Lưu nhân công
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 p-5">
        <Field label="Mã công việc (Để trống tự cấp)">
          <input
            className="input font-mono uppercase"
            placeholder="VD: NC-BD05"
            value={form.code || ''}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="Nhóm công việc">
          <input
            list="labor-cat-list"
            className="input"
            value={form.category || ''}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
          <datalist id="labor-cat-list">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>

        <Field label="Tên hạng mục nhân công / dịch vụ (*)" className="col-span-2">
          <input
            autoFocus
            className="input font-semibold"
            placeholder="VD: Công bảo dưỡng định kỳ cấp 40.000 km..."
            value={form.name || ''}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>

        <Field label="Đơn vị tính">
          <input
            className="input"
            placeholder="Lần, Xe, Bộ, Chi tiết..."
            value={form.unit || 'Lần'}
            onChange={(e) => setForm({ ...form, unit: e.target.value })}
          />
        </Field>
        <Field label="Đơn giá nhân công (VNĐ)">
          <NumberInput
            className="input text-right font-bold text-blue-700"
            value={form.price || 0}
            onChange={(v) => setForm({ ...form, price: v })}
          />
        </Field>

        <Field label="Thuế VAT mặc định">
          <div className="pt-1">
            <VatPicker
              compact={false}
              value={form.vat_rate ?? defaultVat}
              onChange={(v) => setForm({ ...form, vat_rate: v })}
            />
          </div>
        </Field>

        <Field label="Hoa hồng thợ mặc định">
          <div className="flex gap-1.5">
            <select
              className="input w-28 text-xs"
              value={form.commission_type || 'percent'}
              onChange={(e) => setForm({ ...form, commission_type: e.target.value })}
            >
              <option value="percent">% Công</option>
              <option value="fixed">Khoán đ</option>
            </select>
            <NumberInput
              className="input text-right"
              value={form.commission_value || 0}
              onChange={(v) => setForm({ ...form, commission_value: v })}
            />
          </div>
        </Field>

        <Field label="Bảo hành mặc định">
          <input
            className="input"
            placeholder="VD: 03 tháng / 5.000 km"
            value={form.warranty || ''}
            onChange={(e) => setForm({ ...form, warranty: e.target.value })}
          />
        </Field>
        <Field label="Ghi chú">
          <input
            className="input"
            value={form.notes || ''}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </Field>
      </div>
    </Modal>
  );
}

// ============================================================
// Modal 2: Spreadsheet-style Bulk Edit / Add Labor Services
// ============================================================
function BulkEditLaborModal({
  initialRows,
  categories,
  defaultVat,
  onClose,
  onSaved
}: {
  initialRows: any[];
  categories: string[];
  defaultVat: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>(initialRows);
  const [batchCategory, setBatchCategory] = useState('');
  const [batchVat, setBatchVat] = useState<number | null>(null);
  const [batchComPct, setBatchComPct] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const updateRow = (idx: number, patch: any) => {
    setRows((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const applyBatch = () => {
    if (!batchCategory.trim() && batchVat === null && batchComPct === null) {
      notify('Chọn thông số cần điền đồng loạt ở thanh trên', 'info');
      return;
    }
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        category: batchCategory.trim() || r.category,
        vat_rate: batchVat !== null ? batchVat : r.vat_rate,
        ...(batchComPct !== null ? { commission_type: 'percent', commission_value: batchComPct } : {})
      }))
    );
    notify(`Đã điền đồng loạt cho ${rows.length} dòng!`);
  };

  const addNewRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: undefined,
        code: '',
        name: '',
        category: prev[prev.length - 1]?.category || 'Bảo dưỡng định kỳ',
        unit: 'Lần',
        price: 0,
        vat_rate: defaultVat,
        commission_type: 'percent',
        commission_value: 30,
        warranty: '',
        notes: ''
      }
    ]);
  };

  const saveAll = async () => {
    const valid = rows.filter((r) => String(r.name || '').trim());
    if (!valid.length) {
      notify('Vui lòng nhập ít nhất 1 dòng tên nhân công', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ created: number; updated: number }>('bulkUpdateLaborServices', valid);
      notify(`Đã lưu bảng nhân công (${res.updated} cập nhật, ${res.created} thêm mới)!`);
      await onSaved();
    } catch (e: any) {
      notify(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Sửa bảng hàng loạt Nhân công (${rows.length} hạng mục)`}
      onClose={onClose}
      width="max-w-7xl"
      fullHeight
      footer={
        <div className="flex w-full items-center justify-between">
          <button className="btn-outline" onClick={addNewRow}>
            <Plus size={15} /> + Thêm dòng nhân công mới
          </button>
          <div className="flex gap-2">
            <button className="btn-outline" onClick={onClose}>
              Hủy
            </button>
            <button disabled={saving} className="btn-primary" onClick={saveAll}>
              {saving ? 'Đang lưu...' : `Lưu toàn bộ (${rows.length} mục)`}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex h-full flex-col gap-3 p-5">
        <div className="grid grid-cols-1 items-end gap-2.5 rounded-lg border border-amber-200 bg-amber-50/60 p-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <Field label="Gán đồng loạt Nhóm công việc">
              <input
                list="bulk-labor-cats"
                className="input"
                placeholder="Giữ nguyên..."
                value={batchCategory}
                onChange={(e) => setBatchCategory(e.target.value)}
              />
              <datalist id="bulk-labor-cats">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
          </div>
          <div className="md:col-span-3">
            <Field label="Gán đồng loạt VAT">
              <select
                className="input"
                value={batchVat === null ? '' : String(batchVat)}
                onChange={(e) => setBatchVat(e.target.value === '' ? null : Number(e.target.value))}
              >
                <option value="">Giữ nguyên</option>
                <option value="0">0%</option>
                <option value="8">8%</option>
                <option value="10">10%</option>
              </select>
            </Field>
          </div>
          <div className="md:col-span-3">
            <Field label="Gán đồng loạt % Hoa hồng thợ">
              <input
                type="number"
                className="input"
                placeholder="VD: 30"
                value={batchComPct === null ? '' : batchComPct}
                onChange={(e) => setBatchComPct(e.target.value === '' ? null : Number(e.target.value))}
              />
            </Field>
          </div>
          <div className="md:col-span-2">
            <button type="button" className="btn-outline w-full bg-white" onClick={applyBatch}>
              Điền đồng loạt
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-lg border bg-white">
          <table className="table-base text-xs">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="w-10 text-center">#</th>
                <th className="w-28">Mã CV</th>
                <th>Tên hạng mục nhân công (*)</th>
                <th className="w-40">Nhóm công việc</th>
                <th className="w-20">ĐVT</th>
                <th className="w-32 text-right">Đơn giá (VNĐ)</th>
                <th className="w-28 text-center">VAT</th>
                <th className="w-36">Hoa hồng thợ</th>
                <th className="w-32">Bảo hành</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.id || `new-${idx}`}>
                  <td className="text-center text-slate-400">{idx + 1}</td>
                  <td>
                    <input
                      className="input-sm font-mono uppercase"
                      placeholder="Tự cấp"
                      value={r.code || ''}
                      onChange={(e) => updateRow(idx, { code: e.target.value.toUpperCase() })}
                    />
                  </td>
                  <td>
                    <input
                      className="input-sm font-semibold"
                      value={r.name || ''}
                      placeholder="Nhập tên nhân công..."
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      list="bulk-labor-cats"
                      className="input-sm"
                      value={r.category || ''}
                      onChange={(e) => updateRow(idx, { category: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="input-sm"
                      value={r.unit || 'Lần'}
                      onChange={(e) => updateRow(idx, { unit: e.target.value })}
                    />
                  </td>
                  <td>
                    <NumberInput
                      className="input-sm text-right font-bold"
                      value={r.price || 0}
                      onChange={(v) => updateRow(idx, { price: v })}
                    />
                  </td>
                  <td className="text-center">
                    <VatPicker value={r.vat_rate ?? defaultVat} onChange={(v) => updateRow(idx, { vat_rate: v })} />
                  </td>
                  <td>
                    <div className="flex gap-1">
                      <select
                        className="input-sm w-16 text-[11px]"
                        value={r.commission_type || 'percent'}
                        onChange={(e) => updateRow(idx, { commission_type: e.target.value })}
                      >
                        <option value="percent">%</option>
                        <option value="fixed">đ</option>
                      </select>
                      <NumberInput
                        className="input-sm text-right"
                        value={r.commission_value || 0}
                        onChange={(v) => updateRow(idx, { commission_value: v })}
                      />
                    </div>
                  </td>
                  <td>
                    <input
                      className="input-sm"
                      value={r.warranty || ''}
                      onChange={(e) => updateRow(idx, { warranty: e.target.value })}
                    />
                  </td>
                  <td className="text-center">
                    <button
                      type="button"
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

// ============================================================
// Modal 3: Bulk Excel / Copy-Paste Import (Add / Update / Delete)
// ============================================================
function LaborBulkExcelModal({
  existingItems,
  defaultVat,
  onDownloadSample,
  onExportCurrent,
  onClose,
  onApplied
}: {
  existingItems: LaborService[];
  defaultVat: number;
  onDownloadSample: () => Promise<void>;
  onExportCurrent: () => void;
  onClose: () => void;
  onApplied: () => Promise<void>;
}) {
  const { notify } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [rows, setRows] = useState<ParsedLaborExcelRow[]>([]);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [saving, setSaving] = useState(false);

  const findExisting = (r: ParsedLaborExcelRow) => {
    if (r.id) {
      const byId = existingItems.find((x) => x.id === r.id);
      if (byId) return byId;
    }
    if (r.code.trim()) {
      const byCode = existingItems.find((x) => x.code.toUpperCase() === r.code.trim().toUpperCase());
      if (byCode) return byCode;
    }
    if (r.name.trim()) {
      return existingItems.find((x) => normalizeItemName(x.name) === normalizeItemName(r.name));
    }
    return undefined;
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseLaborExcelBuffer(buf, defaultVat);
      if (!parsed.length) {
        notify('Không tìm thấy dữ liệu nhân công trong file Excel.', 'error');
      } else {
        setRows(parsed);
        notify(`Đã đọc ${parsed.length} dòng nhân công từ "${file.name}"`);
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handlePaste = () => {
    const parsed = parseLaborClipboardText(pasteText, defaultVat);
    if (!parsed.length) {
      notify('Không nhận diện được dữ liệu dán.', 'error');
      return;
    }
    setRows((prev) => [...prev, ...parsed]);
    setPasteText('');
    setPasteMode(false);
  };

  const updateRow = (idx: number, patch: Partial<ParsedLaborExcelRow>) => {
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
      if (!r.name.trim() && !r.code.trim()) continue;
      const hit = findExisting(r);
      if (r.action === 'delete') toDelete++;
      else if (hit) toUpdate++;
      else toCreate++;
    }
    return { toCreate, toUpdate, toDelete };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, existingItems]);

  const applyAll = async () => {
    const valid = rows.filter((r) => r.name.trim() || r.code.trim());
    if (!valid.length) return;
    setSaving(true);
    try {
      const res = await api<{ created: number; updated: number; deleted: number }>('bulkSyncLaborServices', valid);
      notify(`Đã đồng bộ: thêm mới ${res.created}, cập nhật ${res.updated}, xóa ${res.deleted} mục!`);
      await onApplied();
    } catch (e: any) {
      notify(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Nhập • Sửa • Xóa hàng loạt Bảng Nhân Công bằng Excel"
      onClose={onClose}
      width="max-w-7xl"
      fullHeight
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">
              + Thêm mới: {stats.toCreate}
            </span>
            <span className="rounded bg-blue-100 px-2.5 py-1 font-bold text-blue-800">
              ✎ Cập nhật: {stats.toUpdate}
            </span>
            <span className="rounded bg-rose-100 px-2.5 py-1 font-bold text-rose-800">
              ✕ Xóa: {stats.toDelete}
            </span>
          </div>
          <div className="flex gap-2">
            <button className="btn-outline" onClick={onClose}>
              Hủy
            </button>
            <button disabled={saving || !rows.length} className="btn-primary" onClick={applyAll}>
              {saving ? 'Đang xử lý...' : `Áp dụng (${stats.toCreate + stats.toUpdate + stats.toDelete} mục)`}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex h-full flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/50 p-3">
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFile} />
          <button className="btn-success" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Chọn file Excel (.xlsx / .csv)
          </button>
          <button className="btn-outline bg-white" onClick={() => setPasteMode((v) => !v)}>
            <ClipboardPaste size={15} /> Dán từ Excel (Ctrl+V)
          </button>
          <button className="btn-outline bg-white" onClick={onDownloadSample}>
            <Download size={15} /> Tải file Excel Mẫu
          </button>
          <button className="btn-outline bg-white" onClick={onExportCurrent}>
            <FileSpreadsheet size={15} /> Xuất bảng nhân công hiện tại ra Excel
          </button>
        </div>

        {pasteMode && (
          <div className="rounded-lg border border-amber-300 bg-amber-50/60 p-3 space-y-2">
            <textarea
              rows={4}
              autoFocus
              className="input font-mono text-xs"
              placeholder={'Mã CV\tTên hạng mục nhân công\tĐVT\tĐơn giá\tVAT %\nNC-BD10\tCông bảo dưỡng cấp 10.000 km\tXe\t300000\t8'}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button className="btn-outline py-1 text-xs" onClick={() => setPasteMode(false)}>
                Đóng
              </button>
              <button className="btn-primary py-1 text-xs" onClick={handlePaste}>
                Đưa vào bảng
              </button>
            </div>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto rounded-lg border bg-white">
          <table className="table-base text-xs">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="w-28">Trạng thái</th>
                <th className="w-28">Mã CV</th>
                <th>Tên hạng mục nhân công (*)</th>
                <th className="w-40">Nhóm</th>
                <th className="w-20">ĐVT</th>
                <th className="w-32 text-right">Đơn giá</th>
                <th className="w-28 text-center">VAT</th>
                <th className="w-24 text-right">% HH Thợ</th>
                <th className="w-32">Bảo hành</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const hit = findExisting(r);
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
                        <option value="delete">✕ Xóa</option>
                      </select>
                    </td>
                    <td>
                      <input
                        className="input-sm font-mono uppercase"
                        value={r.code}
                        onChange={(e) => updateRow(idx, { code: e.target.value.toUpperCase() })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm font-semibold"
                        value={r.name}
                        onChange={(e) => updateRow(idx, { name: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.category}
                        onChange={(e) => updateRow(idx, { category: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.unit}
                        onChange={(e) => updateRow(idx, { unit: e.target.value })}
                      />
                    </td>
                    <td>
                      <NumberInput
                        className="input-sm text-right font-bold"
                        value={r.price}
                        onChange={(v) => updateRow(idx, { price: v })}
                      />
                    </td>
                    <td className="text-center">
                      <VatPicker value={r.vat_rate} onChange={(v) => updateRow(idx, { vat_rate: v })} />
                    </td>
                    <td>
                      <NumberInput
                        className="input-sm text-right"
                        value={r.commission_value}
                        onChange={(v) => updateRow(idx, { commission_value: v })}
                      />
                    </td>
                    <td>
                      <input
                        className="input-sm"
                        value={r.warranty}
                        onChange={(e) => updateRow(idx, { warranty: e.target.value })}
                      />
                    </td>
                    <td className="text-center">
                      <button
                        type="button"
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
                  <td colSpan={10}>
                    <div className="py-14 text-center text-slate-400 space-y-2">
                      <FileSpreadsheet size={36} className="mx-auto text-emerald-500 opacity-80" />
                      <div className="text-sm font-semibold text-slate-600">
                        Chọn file Excel (.xlsx / .csv) hoặc dán dữ liệu từ Excel (Ctrl+V)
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
