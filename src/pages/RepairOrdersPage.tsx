import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Plus,
  LayoutGrid,
  List,
  Printer,
  CheckCircle2,
  Play,
  Trash2,
  Wrench,
  Package,
  Cog,
  CheckSquare,
  FileSpreadsheet,
  ArrowRight,
  ArrowLeft,
  GripVertical,
  Clock,
  Ban,
  RotateCcw
} from 'lucide-react';
import { api } from '../api';
import {
  GarageProfile,
  InventoryItem,
  LaborService,
  OldPartsAction,
  PrintDocType,
  PrintTemplateConfig,
  RepairOrder,
  RepairOrderItem,
  RepairOrderStatus,
  Supplier,
  Technician,
  Vehicle
} from '../types';
import {
  AutocompleteInput,
  Combobox,
  DateRange,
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
import { BulkImportModal, MultiPartPickerModal } from '../components/BulkImportModal';
import { PrintPreviewModal } from '../components/PrintPreviewModal';
import {
  compactPlate,
  firstDayOfMonthISO,
  formatCurrency,
  formatDateTimeVN,
  formatDateVN,
  formatNumber,
  formatWorkshopDuration,
  matchesSearch,
  moneyToVietnameseWords,
  normalizeItemName,
  nowLocalInputISO,
  RO_STATUS_META,
  todayISO
} from '../utils/format';
import { buildDocument } from '../utils/print';
import { saveExcelWorkbook } from '../utils/excel';

const KANBAN_COLUMNS: { status: RepairOrderStatus; title: string; headerBg: string }[] = [
  { status: 'received', title: '1. Mới tiếp nhận', headerBg: 'bg-slate-700 text-white' },
  { status: 'quoted', title: '2. Đã báo giá / Chờ duyệt', headerBg: 'bg-amber-600 text-white' },
  { status: 'repairing', title: '3. Đang sửa chữa', headerBg: 'bg-blue-600 text-white' },
  { status: 'waiting_parts', title: '4. Chờ phụ tùng', headerBg: 'bg-orange-600 text-white' },
  { status: 'qc_pending', title: '5. KCS / Chờ nghiệm thu', headerBg: 'bg-purple-600 text-white' },
  { status: 'completed', title: '6. Hoàn tất (3 ngày gần đây)', headerBg: 'bg-emerald-600 text-white' }
];

export function RepairOrdersPage({
  profile,
  templates,
  openRoId,
  prefillVehicle,
  onClearExternalTrigger
}: {
  profile: GarageProfile;
  templates: Record<PrintDocType, PrintTemplateConfig>;
  openRoId?: number | null;
  prefillVehicle?: Vehicle | null;
  onClearExternalTrigger?: () => void;
}) {
  const { notify } = useToast();
  const confirm = useConfirm();

  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState(firstDayOfMonthISO());
  const [toDate, setToDate] = useState(todayISO());

  const [boardOrders, setBoardOrders] = useState<RepairOrder[]>([]);
  const [listOrders, setListOrders] = useState<RepairOrder[]>([]);
  const [parts, setParts] = useState<InventoryItem[]>([]);
  const [laborCatalog, setLaborCatalog] = useState<LaborService[]>([]);
  const [techs, setTechs] = useState<Technician[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vatMemory, setVatMemory] = useState<Record<string, { vat_rate: number; last_price: number; item_type: string }>>({});

  const [editingRo, setEditingRo] = useState<any | null>(null);
  const [cancelTargetRo, setCancelTargetRo] = useState<any | null>(null);
  const [preview, setPreview] = useState<any>(null);

  // Drag & Drop state for Kanban Progress Board
  const [draggingRo, setDraggingRo] = useState<RepairOrder | null>(null);
  const [dragOverCol, setDragOverCol] = useState<RepairOrderStatus | null>(null);
  const [quickSettleRo, setQuickSettleRo] = useState<RepairOrder | null>(null);
  const [quickPayAmount, setQuickPayAmount] = useState<number>(0);
  const [quickPayMethod, setQuickPayMethod] = useState<string>('Chuyển khoản');
  const [quickOldParts, setQuickOldParts] = useState<OldPartsAction>('returned_to_customer');
  const suppressClickRef = React.useRef(false);

  const loadMeta = async () => {
    const [p, lb, t, s, v, mem] = await Promise.all([
      api<InventoryItem[]>('listInventory', '', ''),
      api<LaborService[]>('listLaborServices', '', ''),
      api<Technician[]>('listTechnicians'),
      api<Supplier[]>('listSuppliers', ''),
      api<Vehicle[]>('listVehicles', ''),
      api<any>('getVatMemory')
    ]);
    setParts(p);
    setLaborCatalog(lb);
    setTechs(t);
    setSuppliers(s);
    setVehicles(v);
    setVatMemory(mem);
  };

  const loadOrders = async () => {
    const [board, list] = await Promise.all([
      api<RepairOrder[]>('getProgressBoard'),
      api<RepairOrder[]>('listRepairOrders', {
        status: statusFilter,
        fromDate: viewMode === 'list' ? fromDate : undefined,
        toDate: viewMode === 'list' ? toDate : undefined
      })
    ]);
    setBoardOrders(board);
    setListOrders(list);
  };

  useEffect(() => {
    loadMeta();
    const onRefresh = (e: any) => {
      if (e.detail === 'repair_orders') {
        loadMeta();
        loadOrders();
      }
    };
    window.addEventListener('garapro:refresh', onRefresh);
    return () => window.removeEventListener('garapro:refresh', onRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, statusFilter, fromDate, toDate]);

  // External triggers (opening RO from Dashboard / Customers / Vehicles)
  useEffect(() => {
    if (openRoId) {
      api<RepairOrder>('getRepairOrder', openRoId).then((ro) => {
        if (ro) setEditingRo(ro);
        onClearExternalTrigger?.();
      });
    } else if (prefillVehicle) {
      setEditingRo({
        customer_id: prefillVehicle.customer_id,
        customer_name: prefillVehicle.customer_name || '',
        customer_phone: prefillVehicle.customer_phone || '',
        vehicle_id: prefillVehicle.id,
        plate: prefillVehicle.plate,
        brand: prefillVehicle.brand,
        model: prefillVehicle.model,
        year: prefillVehicle.year,
        color: prefillVehicle.color,
        vin: prefillVehicle.vin,
        engine_no: prefillVehicle.engine_no,
        odo_in: prefillVehicle.last_odo || 0,
        fuel_level: '1/2',
        advisor_name: 'Cố vấn dịch vụ',
        status: 'received',
        old_parts_action: 'returned_to_customer',
        warranty_note: profile.defaultWarrantyNote,
        received_at: nowLocalInputISO(),
        promised_at: todayISO() + 'T17:30',
        items: []
      });
      onClearExternalTrigger?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRoId, prefillVehicle]);

  const openNewReception = () => {
    loadMeta();
    setEditingRo({
      customer_id: null,
      vehicle_id: null,
      plate: '',
      customer_name: '',
      customer_phone: '',
      customer_address: '',
      customer_tax_code: '',
      brand: '',
      model: '',
      year: '',
      color: '',
      vin: '',
      engine_no: '',
      odo_in: 0,
      fuel_level: '1/2',
      advisor_name: 'Cố vấn dịch vụ',
      lead_tech_id: techs[0]?.id || null,
      vehicle_condition: '',
      customer_request: '',
      diagnosis: '',
      status: 'received',
      old_parts_action: 'returned_to_customer',
      old_parts_note: '',
      discount_amount: 0,
      warranty_note: profile.defaultWarrantyNote,
      received_at: nowLocalInputISO(),
      promised_at: todayISO() + 'T17:30',
      items: []
    });
  };

  const openExistingRo = async (id: number) => {
    const full = await api<RepairOrder>('getRepairOrder', id);
    setEditingRo(full);
  };

  const openPrintDoc = async (roId: number, docType: 'repair_order' | 'quotation' | 'settlement') => {
    const full = await api<RepairOrder>('getRepairOrder', roId);
    const built = buildDocument(docType, full, profile, templates[docType]);
    setPreview({
      title: `${templates[docType].title} — ${full.code} (${full.plate})`,
      html: built.html,
      fileName: built.fileName,
      onExportExcel: async () => {
        await saveExcelWorkbook(`${docType}_${full.code}_${full.plate}.xlsx`, [
          {
            name: 'ChiTiet',
            colWidths: [6, 16, 38, 10, 10, 16, 10, 16, 18, 22],
            rows: [
              [templates[docType].title, full.code, 'Biển số:', full.plate, 'Khách hàng:', full.customer_name],
              [],
              ['STT', 'Loại', 'Hạng mục phụ tùng / công việc', 'ĐVT', 'SL', 'Đơn giá', 'VAT %', 'Trước thuế', 'Tổng có thuế', 'Bảo hành'],
              ...(full.items || []).map((i, idx) => [
                idx + 1,
                i.item_type === 'part' ? 'Phụ tùng' : i.item_type === 'outsource' ? 'Gia công' : 'Nhân công',
                i.name,
                i.unit,
                i.qty,
                i.unit_price,
                i.vat_rate,
                i.line_before_tax,
                i.line_total,
                i.warranty || ''
              ]),
              [],
              ['', '', 'Cộng trước thuế', '', '', '', '', full.subtotal_before_tax],
              ['', '', 'Thuế VAT 8%', '', '', '', '', full.vat_8_amount],
              ['', '', 'Thuế VAT 10%', '', '', '', '', full.vat_10_amount],
              ['', '', 'Chiết khấu', '', '', '', '', -full.discount_amount],
              ['', '', 'TỔNG CỘNG THANH TOÁN', '', '', '', '', full.total_amount]
            ]
          }
        ]);
      }
    });
  };

  const quickAdvanceStatus = async (ro: RepairOrder, nextStatus: RepairOrderStatus) => {
    if (ro.status === nextStatus) return;
    if (nextStatus === 'completed') {
      const full = await api<RepairOrder>('getRepairOrder', ro.id);
      setQuickSettleRo(full);
      setQuickPayAmount(Math.max(0, Number(full.total_amount || 0) - Number(full.paid_amount || 0)));
      setQuickOldParts((full.old_parts_action as OldPartsAction) || 'returned_to_customer');
      return;
    }
    // Optimistic 0ms UI move on Kanban board
    const prevOrders = boardOrders;
    setBoardOrders((curr) => curr.map((item) => (item.id === ro.id ? { ...item, status: nextStatus } : item)));
    try {
      await api('updateRepairOrderStatus', ro.id, nextStatus);
      notify(`Đã chuyển xe ${ro.plate} sang: ${RO_STATUS_META[nextStatus].shortLabel}`);
      loadOrders();
      loadMeta();
    } catch (e: any) {
      setBoardOrders(prevOrders);
      notify(e.message, 'error');
    }
  };

  const confirmQuickSettle = async (shouldPrint: boolean) => {
    if (!quickSettleRo) return;
    try {
      await api('settleRepairOrder', {
        id: quickSettleRo.id,
        pay_amount: quickPayAmount,
        payment_method: quickPayMethod,
        old_parts_action: quickOldParts,
        old_parts_note: quickSettleRo.old_parts_note || '',
        warranty_note: quickSettleRo.warranty_note || profile.defaultWarrantyNote,
        discount_amount: quickSettleRo.discount_amount || 0
      });
      const roId = quickSettleRo.id;
      const plate = quickSettleRo.plate;
      setQuickSettleRo(null);
      notify(`Đã nghiệm thu & quyết toán xe ${plate}!`);
      await loadOrders();
      await loadMeta();
      if (shouldPrint) openPrintDoc(roId, 'settlement');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const filteredBoard = useMemo(() => {
    if (!search.trim()) return boardOrders;
    return boardOrders.filter((r) =>
      matchesSearch(
        `${r.plate} ${r.code} ${r.customer_name} ${r.customer_phone || ''} ${r.brand || ''} ${r.model || ''} ${r.customer_request || ''}`,
        search
      )
    );
  }, [boardOrders, search]);

  const filteredListOrders = useMemo(() => {
    if (!search.trim()) return listOrders;
    return listOrders.filter((r) =>
      matchesSearch(
        `${r.plate} ${r.code} ${r.customer_name} ${r.customer_phone || ''} ${r.brand || ''} ${r.model || ''} ${r.customer_request || ''}`,
        search
      )
    );
  }, [listOrders, search]);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<ClipboardList size={20} />}
        title="Tiếp Nhận Xe – Lệnh Sửa Chữa – Báo Giá – Quyết Toán"
        actions={
          <>
            <div className="inline-flex overflow-hidden rounded-md border border-slate-300 bg-white">
              <button
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'kanban' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
                onClick={() => setViewMode('kanban')}
              >
                <LayoutGrid size={14} /> Bảng Tiến Độ Xưởng
              </button>
              <button
                className={`inline-flex items-center gap-1.5 border-l px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
                onClick={() => setViewMode('list')}
              >
                <List size={14} /> Danh Sách Tất Cả Lệnh
              </button>
            </div>
            <button className="btn-primary" onClick={openNewReception}>
              <Plus size={16} /> + Tiếp nhận xe mới / Tạo lệnh SC
            </button>
          </>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-white px-6 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Tìm biển số, mã lệnh, tên khách, SĐT..."
            className="w-80"
          />
          {viewMode === 'list' && (
            <>
              <select className="input w-48" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang trong xưởng (Chưa giao)</option>
                <option value="received">1. Mới tiếp nhận</option>
                <option value="quoted">2. Đã báo giá / Chờ duyệt</option>
                <option value="repairing">3. Đang sửa chữa</option>
                <option value="waiting_parts">4. Chờ phụ tùng</option>
                <option value="qc_pending">5. KCS / Chờ nghiệm thu</option>
                <option value="completed">6. Hoàn tất & Quyết toán</option>
                <option value="cancelled">Đã hủy</option>
              </select>
              <DateRange from={fromDate} to={toDate} onChange={(f, t) => { setFromDate(f); setToDate(t); }} />
            </>
          )}
        </div>
      </div>

      {/* View 1: Kanban Progress Board (Bidirectional Drag & Drop) */}
      {viewMode === 'kanban' ? (
        <div className="flex-1 overflow-x-auto overflow-y-hidden p-4">
          <div className="grid h-full min-w-[1320px] grid-cols-6 gap-3">
            {KANBAN_COLUMNS.map((col, colIdx) => {
              const cards = filteredBoard.filter((r) => r.status === col.status);
              const prevSt = colIdx > 0 ? KANBAN_COLUMNS[colIdx - 1].status : undefined;
              const nextSt = colIdx < KANBAN_COLUMNS.length - 1 ? KANBAN_COLUMNS[colIdx + 1].status : undefined;
              const isDropTarget = draggingRo !== null && dragOverCol === col.status && draggingRo.status !== col.status;

              return (
                <div
                  key={col.status}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverCol !== col.status) setDragOverCol(col.status);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setDragOverCol((curr) => (curr === col.status ? null : curr));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverCol(null);
                    const roToMove = draggingRo;
                    setDraggingRo(null);
                    if (roToMove && roToMove.status !== col.status) {
                      quickAdvanceStatus(roToMove, col.status);
                    }
                  }}
                  className={`flex h-full flex-col overflow-hidden rounded-lg border transition-colors ${
                    isDropTarget
                      ? 'border-2 border-blue-500 bg-blue-50/70 ring-2 ring-blue-200'
                      : 'border-slate-200 bg-slate-100/80'
                  }`}
                >
                  <div className={`flex items-center justify-between px-3 py-2 text-xs font-bold ${col.headerBg}`}>
                    <span>{col.title}</span>
                    <span className="rounded-full bg-white/20 px-2 py-0.5">{cards.length}</span>
                  </div>
                  <div className="flex-1 space-y-2.5 overflow-y-auto p-2.5">
                    {isDropTarget && (
                      <div className="rounded-lg border-2 border-dashed border-blue-400 bg-white/90 px-2 py-3 text-center text-xs font-bold text-blue-700">
                        Thả xe {draggingRo?.plate} vào đây → {RO_STATUS_META[col.status].shortLabel}
                      </div>
                    )}
                    {cards.map((ro) => {
                      const isOverdue =
                        ro.status !== 'completed' &&
                        ro.promised_at &&
                        ro.promised_at < new Date().toISOString().slice(0, 16);
                      const isDraggingThis = draggingRo?.id === ro.id;

                      return (
                        <div
                          key={ro.id}
                          draggable
                          onDragStart={(e) => {
                            suppressClickRef.current = true;
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', String(ro.id));
                            setDraggingRo(ro);
                          }}
                          onDragEnd={() => {
                            setDraggingRo(null);
                            setDragOverCol(null);
                            setTimeout(() => {
                              suppressClickRef.current = false;
                            }, 80);
                          }}
                          onClick={() => {
                            if (suppressClickRef.current) return;
                            openExistingRo(ro.id);
                          }}
                          className={`cursor-grab active:cursor-grabbing rounded-lg border bg-white p-3 shadow-sm hover:border-blue-400 hover:shadow-md ${
                            isDraggingThis ? 'opacity-40 border-dashed border-blue-500' : ''
                          } ${isOverdue ? 'border-rose-300 ring-1 ring-rose-100' : 'border-slate-200'}`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1">
                              <GripVertical size={14} className="text-slate-300 shrink-0" />
                              <span className="rounded border-2 border-slate-800 bg-slate-50 px-1.5 py-0.5 font-mono text-xs font-extrabold text-slate-900">
                                {ro.plate}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-semibold text-blue-600">{ro.code}</span>
                              {ro.status !== 'completed' && ro.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  title="Hủy lệnh sửa chữa"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCancelTargetRo(ro);
                                  }}
                                  className="rounded p-0.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Ban size={13} />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="mt-1.5 text-xs font-semibold text-slate-800 truncate">
                            {[ro.brand, ro.model].filter(Boolean).join(' ') || 'Xe khách'} — {ro.customer_name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                            <Clock size={11} />
                            <span>
                              Vào: {formatDateTimeVN(ro.received_at)}
                              {ro.status !== 'completed' ? ` (${formatWorkshopDuration(ro.received_at)})` : ''}
                            </span>
                          </div>
                          {ro.customer_request && (
                            <div className="mt-1 line-clamp-2 text-xs text-slate-500">{ro.customer_request}</div>
                          )}
                          <div className="mt-2 flex items-center justify-between border-t pt-2 text-xs">
                            <span className="font-bold text-slate-800">{formatCurrency(ro.total_amount)}</span>
                            {ro.lead_tech_name && <span className="text-[11px] text-slate-400">KTV: {ro.lead_tech_name}</span>}
                          </div>
                          {isOverdue && (
                            <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-rose-600">
                              <Clock size={12} /> Quá giờ hẹn giao!
                            </div>
                          )}
                          <div
                            className="mt-2 flex items-center justify-between gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {prevSt ? (
                              <button
                                title={`Lùi về: ${RO_STATUS_META[prevSt].shortLabel}`}
                                onClick={() => quickAdvanceStatus(ro, prevSt)}
                                className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                              >
                                <ArrowLeft size={11} /> Lùi
                              </button>
                            ) : (
                              <span />
                            )}
                            {nextSt && (
                              <button
                                onClick={() => quickAdvanceStatus(ro, nextSt)}
                                className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                {RO_STATUS_META[nextSt].shortLabel} <ArrowRight size={11} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {!cards.length && !isDropTarget && (
                      <div className="py-10 text-center text-xs text-slate-400">Kéo thẻ xe thả vào đây</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* View 2: List Table */
        <div className="flex-1 overflow-auto p-6">
          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-32">Mã lệnh</th>
                  <th className="w-28">Biển số</th>
                  <th>Khách hàng & Dòng xe</th>
                  <th>Yêu cầu sửa chữa</th>
                  <th className="w-36">Vào xưởng</th>
                  <th className="w-36">Tiến độ</th>
                  <th className="w-28 text-right">Tổng quyết toán</th>
                  <th className="w-28 text-right">Còn nợ</th>
                  <th className="w-28 text-right">Lãi gộp xe</th>
                  <th className="w-40 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredListOrders.map((ro) => (
                  <tr
                    key={ro.id}
                    className={`cursor-pointer ${ro.status === 'cancelled' ? 'bg-slate-50/80 opacity-75' : ''}`}
                    onClick={() => openExistingRo(ro.id)}
                  >
                    <td className="font-mono text-xs font-bold text-blue-700">{ro.code}</td>
                    <td>
                      <span className="rounded border border-slate-700 bg-white px-1.5 py-0.5 font-mono text-xs font-extrabold">
                        {ro.plate}
                      </span>
                    </td>
                    <td>
                      <div className="font-semibold text-slate-800">{ro.customer_name}</div>
                      <div className="text-xs text-slate-400">
                        {[ro.brand, ro.model].filter(Boolean).join(' ')} • {ro.customer_phone}
                      </div>
                    </td>
                    <td className="max-w-xs truncate text-xs text-slate-600">{ro.customer_request}</td>
                    <td className="text-xs text-slate-600">{formatDateTimeVN(ro.received_at)}</td>
                    <td>
                      <span className={`badge ${RO_STATUS_META[ro.status]?.badge || ''}`}>
                        {RO_STATUS_META[ro.status]?.shortLabel || ro.status}
                      </span>
                    </td>
                    <td className="text-right font-bold">{formatCurrency(ro.total_amount)}</td>
                    <td className={`text-right font-semibold ${ro.debt_amount > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                      {ro.status === 'completed' && ro.debt_amount > 0 ? formatCurrency(ro.debt_amount) : '-'}
                    </td>
                    <td className={`text-right font-semibold ${ro.gross_profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {formatCurrency(ro.gross_profit)}
                    </td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex gap-1">
                        <button
                          title="In Báo giá"
                          className="btn-outline px-2 py-0.5 text-[11px]"
                          onClick={() => openPrintDoc(ro.id, 'quotation')}
                        >
                          Báo giá
                        </button>
                        <button
                          title="In Quyết toán & Nghiệm thu"
                          className="btn-outline px-2 py-0.5 text-[11px]"
                          onClick={() => openPrintDoc(ro.id, 'settlement')}
                        >
                          QT
                        </button>
                        {ro.status !== 'cancelled' ? (
                          <button
                            title="Hủy lệnh sửa chữa"
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            onClick={() => setCancelTargetRo(ro)}
                          >
                            <Ban size={14} />
                          </button>
                        ) : (
                          <button
                            title="Khôi phục lại lệnh đã hủy"
                            className="rounded p-1 text-blue-600 hover:bg-blue-50"
                            onClick={async () => {
                              try {
                                await api('updateRepairOrderStatus', ro.id, 'received');
                                notify(`Đã khôi phục lệnh ${ro.code}`);
                                loadOrders();
                                loadMeta();
                              } catch (err: any) {
                                notify(err.message, 'error');
                              }
                            }}
                          >
                            <RotateCcw size={14} />
                          </button>
                        )}
                        <button
                          title="Xóa vĩnh viễn lệnh"
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          onClick={async () => {
                            if (!(await confirm({ message: `Xóa lệnh sửa chữa ${ro.code}?`, danger: true }))) return;
                            try {
                              await api('deleteRepairOrder', ro.id);
                              notify('Đã xóa lệnh sửa chữa');
                              loadOrders();
                              loadMeta();
                            } catch (err: any) {
                              notify(err.message, 'error');
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!filteredListOrders.length && (
                  <tr>
                    <td colSpan={10}>
                      <EmptyState text="Không có lệnh sửa chữa nào phù hợp bộ lọc" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Full Repair Order / Quotation / Outsource / Settlement Workspace Modal */}
      {editingRo && (
        <RepairOrderWorkspaceModal
          initial={editingRo}
          parts={parts}
          laborCatalog={laborCatalog}
          techs={techs}
          suppliers={suppliers}
          vehicles={vehicles}
          vatMemory={vatMemory}
          profile={profile}
          onClose={() => {
            setEditingRo(null);
            loadOrders();
            loadMeta();
          }}
          onSavedAndPrint={async (roId, docType) => {
            await loadOrders();
            await loadMeta();
            const refreshed = await api<RepairOrder>('getRepairOrder', roId);
            setEditingRo(refreshed);
            if (docType) openPrintDoc(roId, docType);
          }}
          onSupplierCreated={async () => {
            setSuppliers(await api<Supplier[]>('listSuppliers', ''));
          }}
          onRequestCancel={(ro) => setCancelTargetRo(ro)}
        />
      )}

      {cancelTargetRo && (
        <CancelRepairOrderModal
          ro={cancelTargetRo}
          onClose={() => setCancelTargetRo(null)}
          onCancelled={async (updatedRo) => {
            setCancelTargetRo(null);
            await loadOrders();
            await loadMeta();
            window.dispatchEvent(new CustomEvent('garapro:refresh', { detail: 'dashboard' }));
            window.dispatchEvent(new CustomEvent('garapro:refresh', { detail: 'inventory' }));
            window.dispatchEvent(new CustomEvent('garapro:refresh', { detail: 'debt' }));
            if (editingRo && editingRo.id === updatedRo.id) {
              setEditingRo(updatedRo);
            }
          }}
        />
      )}

      {quickSettleRo && (
        <Modal
          title={`Nghiệm thu & Chốt Quyết toán xe ${quickSettleRo.plate} (${quickSettleRo.code})`}
          onClose={() => setQuickSettleRo(null)}
          width="max-w-lg"
          footer={
            <>
              <button className="btn-outline" onClick={() => setQuickSettleRo(null)}>
                Hủy (Giữ nguyên cột cũ)
              </button>
              <button className="btn-outline" onClick={() => confirmQuickSettle(false)}>
                Chốt Quyết toán
              </button>
              <button className="btn-success" onClick={() => confirmQuickSettle(true)}>
                <Printer size={16} /> Chốt & In Quyết toán
              </button>
            </>
          }
        >
          <div className="p-5 space-y-3 text-sm">
            <div className="rounded-lg bg-slate-100 p-3 space-y-1">
              <div className="flex justify-between">
                <span>Khách hàng:</span>
                <b>{quickSettleRo.customer_name}</b>
              </div>
              <div className="flex justify-between">
                <span>Tổng tiền quyết toán (đã gồm VAT):</span>
                <b className="text-base text-slate-900">{formatCurrency(quickSettleRo.total_amount)}</b>
              </div>
              {quickSettleRo.paid_amount > 0 && (
                <div className="flex justify-between">
                  <span>Đã thanh toán trước:</span>
                  <b className="text-emerald-700">{formatCurrency(quickSettleRo.paid_amount)}</b>
                </div>
              )}
            </div>

            <Field label="Số tiền Khách thanh toán ngay lúc nhận xe">
              <div className="flex gap-2">
                <NumberInput className="input text-right font-bold text-emerald-700" value={quickPayAmount} onChange={setQuickPayAmount} />
                <button
                  type="button"
                  className="btn-outline text-xs"
                  onClick={() => setQuickPayAmount(Math.max(0, quickSettleRo.total_amount - quickSettleRo.paid_amount))}
                >
                  Thu đủ 100%
                </button>
                <button type="button" className="btn-outline text-xs" onClick={() => setQuickPayAmount(0)}>
                  Khách ký nợ
                </button>
              </div>
            </Field>

            <Field label="Hình thức thanh toán">
              <select className="input" value={quickPayMethod} onChange={(e) => setQuickPayMethod(e.target.value)}>
                <option value="Chuyển khoản">Chuyển khoản ngân hàng</option>
                <option value="Tiền mặt">Tiền mặt</option>
              </select>
            </Field>

            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 flex justify-between font-bold text-rose-700">
              <span>Chuyển vào Sổ Công nợ Khách hàng:</span>
              <span>{formatCurrency(Math.max(0, quickSettleRo.total_amount - quickSettleRo.paid_amount - quickPayAmount))}</span>
            </div>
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

// ============================================================
// All-in-one Repair Order / Quotation / Progress / Settlement Modal
// ============================================================

function RepairOrderWorkspaceModal({
  initial,
  parts,
  laborCatalog,
  techs,
  suppliers,
  vehicles,
  vatMemory,
  profile,
  onClose,
  onSavedAndPrint,
  onSupplierCreated,
  onRequestCancel
}: {
  initial: any;
  parts: InventoryItem[];
  laborCatalog: LaborService[];
  techs: Technician[];
  suppliers: Supplier[];
  vehicles: Vehicle[];
  vatMemory: Record<string, { vat_rate: number; last_price: number; item_type: string }>;
  profile: GarageProfile;
  onClose: () => void;
  onSavedAndPrint: (roId: number, docType?: 'repair_order' | 'quotation' | 'settlement') => Promise<void>;
  onSupplierCreated: () => Promise<void>;
  onRequestCancel: (ro: any) => void;
}) {
  const { notify } = useToast();
  const defaultVat = profile.defaultVatRate ?? 8;

  const [form, setForm] = useState<any>(() => ({
    ...initial,
    update_customer: true,
    items: (initial.items || []).map((i: any) => ({ ...i }))
  }));
  const [activeTab, setActiveTab] = useState<'items' | 'reception' | 'settlement'>(
    initial.id ? 'items' : 'reception'
  );
  const [showMultiParts, setShowMultiParts] = useState(false);
  const [showMultiLabor, setShowMultiLabor] = useState(false);
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [showSettleDialog, setShowSettleDialog] = useState(false);
  const [payNow, setPayNow] = useState<number>(0);
  const [payMethod, setPayMethod] = useState('Chuyển khoản');

  useEffect(() => {
    setForm({
      ...initial,
      update_customer: true,
      items: (initial.items || []).map((i: any) => ({ ...i }))
    });
  }, [initial]);

  const applySelectedVehicle = (found: any) => {
    setForm((f: any) => ({
      ...f,
      plate: found.plate,
      vehicle_id: found.id,
      customer_id: found.customer_id,
      customer_name: found.customer_name || f.customer_name,
      customer_phone: found.customer_phone ?? f.customer_phone,
      customer_address: found.customer_address ?? f.customer_address,
      customer_tax_code: found.customer_tax_code ?? f.customer_tax_code,
      customer_type: found.customer_type || f.customer_type,
      brand: found.brand || '',
      model: found.model || '',
      year: found.year || '',
      color: found.color || '',
      vin: found.vin || '',
      engine_no: found.engine_no || '',
      odo_in: f.odo_in || found.last_odo || 0
    }));
    notify(`Đã chọn xe ${found.plate} — Chủ xe: "${found.customer_name}"`);
  };

  const vehicleOptions = useMemo(
    () =>
      vehicles.map((v: any) => ({
        value: v.id,
        label: v.plate,
        sub: `${[v.brand, v.model, v.year].filter(Boolean).join(' ') || 'Xe khách'} • Chủ xe: ${v.customer_name || ''} ${
          v.customer_phone ? '(' + v.customer_phone + ')' : ''
        }`,
        right: `${v.last_odo ? 'ODO ' + formatNumber(v.last_odo, 0) + ' km' : ''}${v.ro_count ? ' • ' + v.ro_count + ' lần SC' : ''}`,
        data: v
      })),
    [vehicles]
  );

  const plateQuickMatches = useMemo(() => {
    if (form.vehicle_id) return [];
    const k = compactPlate(form.plate || '');
    if (k.length < 2) return [];
    return vehicles
      .filter((v) => compactPlate(v.plate).includes(k))
      .sort((a, b) => {
        const aC = compactPlate(a.plate);
        const bC = compactPlate(b.plate);
        const aS = aC.endsWith(k) ? 2 : aC.startsWith(k) ? 1 : 0;
        const bS = bC.endsWith(k) ? 2 : bC.startsWith(k) ? 1 : 0;
        return bS - aS;
      })
      .slice(0, 4);
  }, [vehicles, form.plate, form.vehicle_id]);

  const handlePlateLookup = async (plateRaw: string) => {
    const clean = plateRaw.toUpperCase();
    setForm((f: any) => ({ ...f, plate: clean }));
    const compact = clean.replace(/[.\-\s]/g, '');
    if (compact.length < 5 || form.id) {
      if (!form.id) setForm((f: any) => ({ ...f, vehicle_id: null }));
      return;
    }
    const localHit = vehicles.find((v) => v.plate.replace(/[.\-\s]/g, '').toUpperCase() === compact);
    if (localHit) {
      applySelectedVehicle(localHit);
      return;
    }
    const found = await api<any>('findVehicleByPlate', clean);
    if (found) {
      applySelectedVehicle(found);
    } else {
      setForm((f: any) => ({ ...f, vehicle_id: null }));
    }
  };

  const partOptions = useMemo(
    () =>
      parts.map((p) => ({
        value: p.id,
        label: p.name,
        sub: `${p.sku} • Tồn kệ: ${formatNumber(p.stock_qty, 2)} ${p.unit}`,
        right: `${formatCurrency(p.sell_price)} • VAT ${p.vat_rate}%`,
        data: p
      })),
    [parts]
  );

  const memoryLaborOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts = laborCatalog.map((lb) => {
      seen.add(normalizeItemName(lb.name));
      return {
        value: `lb-${lb.id}`,
        label: lb.name,
        sub: `${lb.code} • ${lb.category} • ĐVT: ${lb.unit}`,
        right: `${formatCurrency(lb.price)} • VAT ${lb.vat_rate}%`,
        data: { ...lb, isLaborCatalog: true }
      };
    });
    for (const [k, m] of Object.entries(vatMemory)) {
      if ((m.item_type === 'labor' || m.item_type === 'outsource') && !seen.has(normalizeItemName(k))) {
        opts.push({
          value: k,
          label: k,
          sub: m.item_type === 'outsource' ? 'Gia công đã lưu' : 'Nhân công đã lưu',
          right: `${m.last_price ? formatCurrency(m.last_price) + ' • ' : ''}VAT ${m.vat_rate}%`,
          data: m as any
        });
      }
    }
    return opts;
  }, [laborCatalog, vatMemory]);

  const addLine = (item_type: 'part' | 'labor' | 'outsource') => {
    const defaultTech = item_type === 'labor' ? techs.find((t) => t.id === form.lead_tech_id) || techs[0] : null;
    const newRow: RepairOrderItem = {
      item_type,
      part_id: null,
      name: '',
      unit: item_type === 'labor' ? 'Lần' : 'Cái',
      qty: 1,
      cost_price: 0,
      unit_price: 0,
      discount_pct: 0,
      vat_rate: defaultVat,
      line_before_tax: 0,
      line_vat: 0,
      line_total: 0,
      technician_id: defaultTech?.id || null,
      commission_type: 'percent',
      commission_value: defaultTech?.default_commission_pct || 0,
      commission_amount: 0,
      outsource_supplier_id: item_type === 'outsource' ? suppliers[0]?.id || null : null,
      outsource_paid: 0,
      warranty: ''
    };
    setForm((f: any) => ({ ...f, items: [...f.items, newRow] }));
  };

  const updateLine = (idx: number, patch: Partial<RepairOrderItem>) => {
    setForm((f: any) => {
      const next = [...f.items];
      next[idx] = { ...next[idx], ...patch };
      return { ...f, items: next };
    });
  };

  const calc = useMemo(() => {
    let subtotal = 0;
    let vat8 = 0;
    let vat10 = 0;
    let vatOther = 0;
    let partsCost = 0;
    let outsourceCost = 0;
    let techCommission = 0;

    for (const it of form.items as RepairOrderItem[]) {
      const before = Math.round(Number(it.qty || 0) * Number(it.unit_price || 0) * (1 - Number(it.discount_pct || 0) / 100));
      const v = Math.round((before * Number(it.vat_rate ?? 8)) / 100);
      subtotal += before;
      if (Number(it.vat_rate) === 8) vat8 += v;
      else if (Number(it.vat_rate) === 10) vat10 += v;
      else vatOther += v;

      if (it.item_type === 'part') partsCost += Number(it.cost_price || 0) * Number(it.qty || 0);
      if (it.item_type === 'outsource') outsourceCost += Number(it.cost_price || 0) * Number(it.qty || 0);
      if (it.technician_id) {
        if (it.commission_type === 'fixed') techCommission += Number(it.commission_value || 0);
        else techCommission += Math.round((before * Number(it.commission_value || 0)) / 100);
      }
    }
    const discount = Number(form.discount_amount || 0);
    const total = Math.max(0, subtotal + vat8 + vat10 + vatOther - discount);
    const paid = Number(form.paid_amount || 0);
    const netRevenue = subtotal - discount;
    const grossProfit = Math.round(netRevenue - partsCost - outsourceCost - techCommission);
    const margin = netRevenue > 0 ? Math.round((grossProfit / netRevenue) * 100) : 0;

    return {
      subtotal,
      vat8,
      vat10,
      vatOther,
      total,
      paid,
      debt: Math.max(0, total - paid),
      partsCost: Math.round(partsCost),
      outsourceCost: Math.round(outsourceCost),
      techCommission: Math.round(techCommission),
      grossProfit,
      margin
    };
  }, [form.items, form.discount_amount, form.paid_amount]);

  const saveRo = async (overrideStatus?: RepairOrderStatus, printDoc?: 'repair_order' | 'quotation' | 'settlement') => {
    try {
      const payload = {
        ...form,
        status: overrideStatus || form.status
      };
      const savedId = await api<number>('saveRepairOrder', payload);
      if (overrideStatus && form.id) {
        await api('updateRepairOrderStatus', savedId, overrideStatus);
      }
      notify('Đã lưu lệnh sửa chữa & tự động ghi nhớ mức thuế VAT các mặt hàng!');
      await onSavedAndPrint(savedId, printDoc);
      return savedId;
    } catch (e: any) {
      notify(e.message, 'error');
      return null;
    }
  };

  const openSettlementConfirm = async () => {
    const savedId = await saveRo();
    if (!savedId) return;
    const refreshed = await api<RepairOrder>('getRepairOrder', savedId);
    setForm({ ...refreshed, update_customer: true });
    setPayNow(Math.max(0, refreshed.total_amount - refreshed.paid_amount));
    setShowSettleDialog(true);
  };

  const confirmSettlement = async (shouldPrint: boolean) => {
    try {
      await api('settleRepairOrder', {
        id: form.id,
        pay_amount: payNow,
        payment_method: payMethod,
        old_parts_action: form.old_parts_action,
        old_parts_note: form.old_parts_note,
        warranty_note: form.warranty_note,
        discount_amount: form.discount_amount
      });
      setShowSettleDialog(false);
      notify('Đã nghiệm thu & chốt quyết toán thành công!');
      await onSavedAndPrint(form.id, shouldPrint ? 'settlement' : undefined);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-3">
          <span>{form.id ? `Lệnh sửa chữa ${form.code} — Xe ${form.plate}` : 'Tiếp nhận xe mới & Tạo lệnh sửa chữa'}</span>
          {form.status && (
            <span className={`badge ${RO_STATUS_META[form.status]?.badge || ''}`}>
              {RO_STATUS_META[form.status]?.label || form.status}
            </span>
          )}
          {form.stock_deducted === 1 && (
            <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">Đã xuất trừ kho phụ tùng</span>
          )}
        </div>
      }
      onClose={onClose}
      width="max-w-7xl"
      fullHeight
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500">Đổi tiến độ:</span>
            {(['received', 'quoted', 'repairing', 'waiting_parts', 'qc_pending'] as RepairOrderStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => saveRo(st)}
                className={`rounded border px-2 py-1 text-xs font-medium ${
                  form.status === st ? 'border-blue-600 bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {RO_STATUS_META[st].shortLabel}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {form.id && form.status !== 'cancelled' && (
              <button
                type="button"
                className="btn-outline border-rose-300 text-rose-600 hover:bg-rose-50"
                onClick={() => onRequestCancel(form)}
              >
                <Ban size={15} /> Hủy lệnh SC
              </button>
            )}
            {form.id && form.status === 'cancelled' && (
              <button
                type="button"
                className="btn-outline border-blue-400 text-blue-700 hover:bg-blue-50"
                onClick={() => saveRo('received')}
              >
                <RotateCcw size={15} /> Khôi phục lại lệnh
              </button>
            )}
            <button className="btn-outline" onClick={() => saveRo(undefined, 'repair_order')}>
              <Printer size={15} /> In Lệnh SC
            </button>
            <button
              className="btn-outline border-amber-400 text-amber-700 hover:bg-amber-50"
              onClick={() => saveRo(form.status === 'received' ? 'quoted' : undefined, 'quotation')}
            >
              <Printer size={15} /> Lưu & In Báo Giá
            </button>
            {form.status !== 'repairing' && form.status !== 'completed' && form.status !== 'cancelled' && (
              <button className="btn-primary" onClick={() => saveRo('repairing')}>
                <Play size={15} /> Khách duyệt → Bắt đầu sửa (Trừ kho)
              </button>
            )}
            <button className="btn-outline" onClick={() => saveRo()}>
              Lưu thay đổi
            </button>
            {form.status !== 'cancelled' &&
              (form.status !== 'completed' ? (
                <button className="btn-success" onClick={openSettlementConfirm}>
                  <CheckCircle2 size={16} /> Nghiệm thu & Chốt Quyết toán
                </button>
              ) : (
                <button className="btn-success" onClick={() => saveRo(undefined, 'settlement')}>
                  <Printer size={16} /> In Quyết toán & Biên bản nghiệm thu
                </button>
              ))}
          </div>
        </div>
      }
    >
      <div className="flex h-full flex-col">
        {/* Sub-tabs */}
        <div className="flex border-b bg-slate-50 px-5">
          <button className={`tab ${activeTab === 'reception' ? 'tab-active' : ''}`} onClick={() => setActiveTab('reception')}>
            1. Thông tin Tiếp nhận Xe & Khách hàng
          </button>
          <button className={`tab ${activeTab === 'items' ? 'tab-active' : ''}`} onClick={() => setActiveTab('items')}>
            2. Báo giá – Phụ tùng – Nhân công – Gia công ngoài ({form.items.length})
          </button>
          <button className={`tab ${activeTab === 'settlement' ? 'tab-active' : ''}`} onClick={() => setActiveTab('settlement')}>
            3. Nghiệm thu, Bảo hành & Thanh toán
          </button>
        </div>

        <div className="flex-1 overflow-auto p-5">
          {form.status === 'cancelled' && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
              <div>
                <b>Lệnh sửa chữa này đã bị hủy.</b>
                {form.notes && <span className="ml-2">{form.notes}</span>}
              </div>
              <button type="button" className="btn-outline bg-white py-1 text-xs text-blue-700" onClick={() => saveRo('received')}>
                <RotateCcw size={13} /> Khôi phục lại lệnh
              </button>
            </div>
          )}
          {/* Sub-tab 1: Vehicle & Customer Reception */}
          {activeTab === 'reception' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-blue-100 bg-blue-50/40 p-4 md:grid-cols-4">
                <Field label="Biển số xe (*)">
                  <AutocompleteInput
                    autoFocus={!form.id}
                    className="input font-mono text-base font-extrabold uppercase text-blue-900"
                    placeholder="Nhập biển số xe..."
                    value={form.plate || ''}
                    options={vehicleOptions}
                    onChange={(val) => handlePlateLookup(val)}
                    onPick={(opt) => applySelectedVehicle(opt.data)}
                  />
                  {plateQuickMatches.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-semibold text-blue-700">Chọn nhanh:</span>
                      {plateQuickMatches.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => applySelectedVehicle(v)}
                          className="inline-flex items-center gap-1 rounded border border-blue-300 bg-white px-2 py-0.5 text-xs font-bold text-blue-800 shadow-sm hover:bg-blue-600 hover:text-white"
                        >
                          <span className="font-mono">{v.plate}</span>
                          {v.customer_name && <span className="font-normal opacity-80">• {v.customer_name}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </Field>
                <Field label="Tên khách hàng / Công ty (*)">
                  <input
                    className="input font-semibold"
                    value={form.customer_name || ''}
                    onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                    placeholder="Anh Nguyễn Văn A / Công ty..."
                  />
                </Field>
                <Field label="Số điện thoại khách">
                  <input
                    className="input"
                    value={form.customer_phone || ''}
                    onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
                  />
                </Field>
                <Field label="Mã số thuế">
                  <input
                    className="input"
                    value={form.customer_tax_code || ''}
                    onChange={(e) => setForm({ ...form, customer_tax_code: e.target.value })}
                  />
                </Field>
                <Field label="Địa chỉ khách hàng" className="col-span-2">
                  <input
                    className="input"
                    value={form.customer_address || ''}
                    onChange={(e) => setForm({ ...form, customer_address: e.target.value })}
                  />
                </Field>
                <Field label="Hãng xe">
                  <input
                    className="input"
                    placeholder="Toyota, Hyundai, Mazda..."
                    value={form.brand || ''}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  />
                </Field>
                <Field label="Dòng xe & Đời">
                  <input
                    className="input"
                    placeholder="Camry 2.5Q 2022..."
                    value={form.model || ''}
                    onChange={(e) => setForm({ ...form, model: e.target.value })}
                  />
                </Field>
                <Field label="Số khung (VIN)">
                  <input
                    className="input font-mono text-xs"
                    value={form.vin || ''}
                    onChange={(e) => setForm({ ...form, vin: e.target.value.toUpperCase() })}
                  />
                </Field>
                <Field label="Số máy">
                  <input
                    className="input font-mono text-xs"
                    value={form.engine_no || ''}
                    onChange={(e) => setForm({ ...form, engine_no: e.target.value.toUpperCase() })}
                  />
                </Field>
                <Field label="Số Km (ODO) lúc vào xưởng">
                  <NumberInput decimals={0} value={form.odo_in || 0} onChange={(v) => setForm({ ...form, odo_in: v })} />
                </Field>
                <Field label="Mức nhiên liệu">
                  <select className="input" value={form.fuel_level || '1/2'} onChange={(e) => setForm({ ...form, fuel_level: e.target.value })}>
                    <option value="E (Sắp cạn)">E (Sắp cạn)</option>
                    <option value="1/4">1/4 bình</option>
                    <option value="1/2">1/2 bình</option>
                    <option value="3/4">3/4 bình</option>
                    <option value="F (Đầy)">F (Đầy bình)</option>
                  </select>
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <Field label="Cố vấn dịch vụ tiếp nhận">
                  <input
                    className="input"
                    value={form.advisor_name || ''}
                    onChange={(e) => setForm({ ...form, advisor_name: e.target.value })}
                  />
                </Field>
                <Field label="Kỹ thuật viên phụ trách chính">
                  <select
                    className="input"
                    value={form.lead_tech_id || ''}
                    onChange={(e) => setForm({ ...form, lead_tech_id: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">-- Chọn KTV chính --</option>
                    {techs.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.specialty})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Thời gian xe vào xưởng">
                  <input
                    type="datetime-local"
                    className="input"
                    value={(form.received_at || nowLocalInputISO()).replace(' ', 'T').slice(0, 16)}
                    onChange={(e) => setForm({ ...form, received_at: e.target.value })}
                  />
                </Field>
                <Field label="Thời gian hẹn giao xe dự kiến">
                  <input
                    type="datetime-local"
                    className="input"
                    value={(form.promised_at || '').replace(' ', 'T').slice(0, 16)}
                    onChange={(e) => setForm({ ...form, promised_at: e.target.value })}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <Field label="Tình trạng thân vỏ / tài sản khi nhận xe">
                  <textarea
                    rows={3}
                    className="input"
                    placeholder="VD: Xước cản trước phải, đèn báo cá vàng..."
                    value={form.vehicle_condition || ''}
                    onChange={(e) => setForm({ ...form, vehicle_condition: e.target.value })}
                  />
                </Field>
                <Field label="Yêu cầu sửa chữa của Khách hàng">
                  <textarea
                    rows={3}
                    className="input"
                    placeholder="VD: Bảo dưỡng 40.000 km, kiểm tra tiếng kêu gầm..."
                    value={form.customer_request || ''}
                    onChange={(e) => setForm({ ...form, customer_request: e.target.value })}
                  />
                </Field>
                <Field label="Kết quả kiểm tra & Chẩn đoán kỹ thuật">
                  <textarea
                    rows={3}
                    className="input"
                    placeholder="VD: Rách cao su càng A, má phanh trước mòn hết..."
                    value={form.diagnosis || ''}
                    onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
                  />
                </Field>
              </div>

              <div className="flex justify-end">
                <button type="button" className="btn-primary" onClick={() => setActiveTab('items')}>
                  Tiếp tục sang Bảng Báo Giá & Phụ Tùng →
                </button>
              </div>
            </div>
          )}

          {/* Sub-tab 2: Quotation / Parts / Labor / Outsource Items */}
          {activeTab === 'items' && (
            <div className="space-y-4">
              {/* Quick Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-slate-50 px-3.5 py-2 text-xs">
                <div>
                  Xe: <b className="font-mono text-sm text-blue-800">{form.plate || '(Chưa nhập biển số)'}</b> • Khách:{' '}
                  <b>{form.customer_name || '(Chưa nhập tên)'}</b> • ODO: <b>{formatNumber(form.odo_in, 0)} km</b>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" className="btn-primary py-1 text-xs" onClick={() => addLine('part')}>
                    <Package size={14} /> + Phụ tùng kho
                  </button>
                  <button type="button" className="btn-success py-1 text-xs" onClick={() => addLine('labor')}>
                    <Wrench size={14} /> + Tiền công sửa chữa
                  </button>
                  <button
                    type="button"
                    className="btn py-1 text-xs bg-purple-600 text-white hover:bg-purple-700"
                    onClick={() => addLine('outsource')}
                  >
                    <Cog size={14} /> + Gia công ngoài
                  </button>
                  <button type="button" className="btn-outline py-1 text-xs" onClick={() => setShowMultiParts(true)}>
                    <CheckSquare size={14} /> Chọn nhiều phụ tùng
                  </button>
                  <button type="button" className="btn-outline py-1 text-xs" onClick={() => setShowMultiLabor(true)}>
                    <CheckSquare size={14} /> Chọn nhiều nhân công
                  </button>
                  <button type="button" className="btn-outline py-1 text-xs" onClick={() => setShowBulkPaste(true)}>
                    <FileSpreadsheet size={14} /> Tải Excel / Dán Ctrl+V
                  </button>
                </div>
              </div>

              {/* Items Table */}
              <div className="overflow-auto rounded-lg border">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th className="w-28">Phân loại</th>
                      <th>Tên phụ tùng / Công sửa chữa / Gia công ngoài</th>
                      <th className="w-16">ĐVT</th>
                      <th className="w-20 text-right">SL</th>
                      <th className="w-28 text-right">Đơn giá khách</th>
                      <th className="w-16 text-right">CK%</th>
                      <th className="w-28 text-center">Thuế VAT</th>
                      <th className="w-28 text-right">Thành tiền</th>
                      <th className="w-56">Thợ & Hoa hồng / NCC Gia công</th>
                      <th className="w-28">Bảo hành</th>
                      <th className="w-8"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.items.map((it: RepairOrderItem, idx: number) => {
                      const beforeTax = Math.round(
                        Number(it.qty || 0) * Number(it.unit_price || 0) * (1 - Number(it.discount_pct || 0) / 100)
                      );
                      const stockInfo = it.part_id ? parts.find((p) => p.id === it.part_id) : undefined;

                      return (
                        <tr key={idx}>
                          <td>
                            <select
                              className={`input-sm text-xs font-semibold ${
                                it.item_type === 'part'
                                  ? 'text-blue-700'
                                  : it.item_type === 'outsource'
                                  ? 'text-purple-700'
                                  : 'text-emerald-700'
                              }`}
                              value={it.item_type}
                              onChange={(e) => {
                                const t = e.target.value as 'part' | 'labor' | 'outsource';
                                updateLine(idx, {
                                  item_type: t,
                                  part_id: t === 'part' ? it.part_id : null,
                                  unit: t === 'labor' ? 'Lần' : it.unit || 'Cái'
                                });
                              }}
                            >
                              <option value="part">Phụ tùng</option>
                              <option value="labor">Nhân công</option>
                              <option value="outsource">Gia công ngoài</option>
                            </select>
                          </td>

                          <td>
                            <AutocompleteInput
                              value={it.name}
                              options={it.item_type === 'part' ? partOptions : memoryLaborOptions}
                              placeholder={
                                it.item_type === 'part'
                                  ? 'Gõ tên hoặc mã phụ tùng kho...'
                                  : it.item_type === 'outsource'
                                  ? 'VD: Láng 2 đĩa phanh, ép ắc, hàn két nước...'
                                  : 'VD: Công bảo dưỡng định kỳ, gò sơn cản...'
                              }
                              onChange={(val) => {
                                const mem = vatMemory[normalizeItemName(val)];
                                updateLine(idx, {
                                  part_id: it.item_type === 'part' ? null : null,
                                  name: val,
                                  ...(mem ? { vat_rate: mem.vat_rate } : {})
                                });
                              }}
                              onPick={(opt) => {
                                if (it.item_type === 'part' && opt.data?.sku) {
                                  const p: InventoryItem = opt.data;
                                  updateLine(idx, {
                                    part_id: p.id,
                                    part_sku: p.sku,
                                    name: p.name,
                                    unit: p.unit,
                                    cost_price: p.cost_price,
                                    unit_price: p.sell_price,
                                    vat_rate: p.vat_rate ?? defaultVat
                                  });
                                } else if (opt.data?.isLaborCatalog) {
                                  const lb: LaborService = opt.data;
                                  updateLine(idx, {
                                    name: lb.name,
                                    unit: lb.unit || 'Lần',
                                    unit_price: lb.price,
                                    vat_rate: lb.vat_rate ?? defaultVat,
                                    warranty: lb.warranty || it.warranty,
                                    ...(lb.commission_value > 0
                                      ? {
                                          commission_type: lb.commission_type || 'percent',
                                          commission_value: lb.commission_value
                                        }
                                      : {})
                                  });
                                } else if (opt.data) {
                                  updateLine(idx, {
                                    name: opt.label,
                                    vat_rate: opt.data.vat_rate ?? defaultVat,
                                    unit_price: opt.data.last_price || it.unit_price
                                  });
                                }
                              }}
                            />
                            {stockInfo && (
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                Mã: <b>{stockInfo.sku}</b> • Tồn kệ: <b>{formatNumber(stockInfo.stock_qty, 2)} {stockInfo.unit}</b> • Giá vốn:{' '}
                                {formatCurrency(stockInfo.cost_price)}
                              </div>
                            )}
                          </td>

                          <td>
                            <input
                              className="input-sm text-xs"
                              value={it.unit || ''}
                              onChange={(e) => updateLine(idx, { unit: e.target.value })}
                            />
                          </td>

                          <td>
                            <NumberInput
                              className="input-sm text-right font-semibold"
                              decimals={2}
                              value={it.qty}
                              onChange={(v) => updateLine(idx, { qty: v })}
                            />
                          </td>

                          <td>
                            <NumberInput
                              className="input-sm text-right"
                              value={it.unit_price}
                              onChange={(v) => updateLine(idx, { unit_price: v })}
                            />
                          </td>

                          <td>
                            <NumberInput
                              className="input-sm text-right text-xs"
                              value={it.discount_pct || 0}
                              onChange={(v) => updateLine(idx, { discount_pct: v })}
                            />
                          </td>

                          <td className="text-center">
                            <VatPicker value={it.vat_rate ?? defaultVat} onChange={(v) => updateLine(idx, { vat_rate: v })} />
                          </td>

                          <td className="text-right font-bold text-slate-800">{formatCurrency(beforeTax)}</td>

                          {/* Column: Technician commission OR Outsource cost + supplier */}
                          <td>
                            {it.item_type === 'outsource' ? (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px] text-purple-700 font-semibold whitespace-nowrap">Vốn thuê:</span>
                                  <NumberInput
                                    className="input-sm text-right text-xs font-semibold text-purple-700"
                                    placeholder="Giá vốn gia công"
                                    value={it.cost_price || 0}
                                    onChange={(v) => updateLine(idx, { cost_price: v })}
                                  />
                                </div>
                                <Combobox
                                  value={it.outsource_supplier_id}
                                  placeholder="Chọn xưởng gia công..."
                                  options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
                                  onChange={(val) => updateLine(idx, { outsource_supplier_id: val })}
                                  createLabel="Thêm xưởng gia công"
                                  onCreate={async (name) => {
                                    const id = await api<number>('saveSupplier', { name, supplier_type: 'outsource' });
                                    await onSupplierCreated();
                                    updateLine(idx, { outsource_supplier_id: id });
                                  }}
                                />
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <select
                                  className="input-sm text-xs"
                                  value={it.technician_id || ''}
                                  onChange={(e) => {
                                    const tid = e.target.value ? Number(e.target.value) : null;
                                    const tech = techs.find((t) => t.id === tid);
                                    updateLine(idx, {
                                      technician_id: tid,
                                      commission_value:
                                        tid && !it.commission_value && it.item_type === 'labor'
                                          ? tech?.default_commission_pct || 0
                                          : it.commission_value
                                    });
                                  }}
                                >
                                  <option value="">-- Gán thợ thực hiện --</option>
                                  {techs.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.name}
                                    </option>
                                  ))}
                                </select>
                                {it.technician_id && (
                                  <div className="flex items-center gap-1">
                                    <select
                                      className="input-sm w-20 text-[11px]"
                                      value={it.commission_type || 'percent'}
                                      onChange={(e) =>
                                        updateLine(idx, { commission_type: e.target.value as 'percent' | 'fixed' })
                                      }
                                    >
                                      <option value="percent">% Công</option>
                                      <option value="fixed">Khoán đ</option>
                                    </select>
                                    <NumberInput
                                      className="input-sm text-right text-xs"
                                      value={it.commission_value || 0}
                                      onChange={(v) => updateLine(idx, { commission_value: v })}
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          <td>
                            <input
                              className="input-sm text-xs"
                              placeholder="VD: 6T/10k km"
                              value={it.warranty || ''}
                              onChange={(e) => updateLine(idx, { warranty: e.target.value })}
                            />
                          </td>

                          <td>
                            <button
                              type="button"
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              onClick={() =>
                                setForm((f: any) => ({
                                  ...f,
                                  items: f.items.filter((_: any, i: number) => i !== idx)
                                }))
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {!form.items.length && (
                      <tr>
                        <td colSpan={11} className="py-10 text-center text-slate-400">
                          Chưa có hạng mục nào. Bấm <b>+ Phụ tùng kho</b>, <b>+ Tiền công sửa chữa</b>, <b>+ Gia công ngoài</b> hoặc <b>Chọn nhiều phụ tùng</b> ở phía trên.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Bottom Summary: Left = Real-time Profit Analysis per Car [Mục 2], Right = VAT 8%/10% & Payment Totals */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-1.5 text-sm">
                  <div className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                    Lãi gộp thực tế
                  </div>
                  <div className="flex justify-between text-xs">
                    <span>Doanh thu thuần (trước thuế, sau CK):</span>
                    <span className="font-semibold">{formatCurrency(calc.subtotal - Number(form.discount_amount || 0))}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span>(-) Giá vốn phụ tùng xuất kho:</span>
                    <span className="text-slate-700">{formatCurrency(calc.partsCost)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span>(-) Giá vốn thuê gia công ngoài:</span>
                    <span className="text-purple-700">{formatCurrency(calc.outsourceCost)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span>(-) Tiền công / Hoa hồng Kỹ thuật viên:</span>
                    <span className="text-amber-700">{formatCurrency(calc.techCommission)}</span>
                  </div>
                  <div className="flex justify-between border-t border-emerald-200 pt-1.5 font-bold text-emerald-900">
                    <span>LỢI NHUẬN GỘP THỰC TẾ ({calc.margin}%):</span>
                    <span className={calc.grossProfit < 0 ? 'text-rose-600' : 'text-emerald-700'}>
                      {formatCurrency(calc.grossProfit)}
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border bg-slate-50 p-4 space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Cộng tiền hàng & dịch vụ trước thuế:</span>
                    <span className="font-semibold">{formatCurrency(calc.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Tiền thuế GTGT 8%:</span>
                    <span className="font-semibold text-blue-700">{formatCurrency(calc.vat8)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Tiền thuế GTGT 10%:</span>
                    <span className="font-semibold text-orange-600">{formatCurrency(calc.vat10)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Giảm giá / Chiết khấu tổng bill (VNĐ):</span>
                    <div className="w-36">
                      <NumberInput
                        className="input-sm text-right"
                        value={form.discount_amount || 0}
                        onChange={(v) => setForm({ ...form, discount_amount: v })}
                      />
                    </div>
                  </div>
                  <div className="flex justify-between border-t pt-2 text-base font-extrabold text-slate-900">
                    <span>TỔNG CỘNG THANH TOÁN:</span>
                    <span className="text-rose-600">{formatCurrency(calc.total)}</span>
                  </div>
                  <div className="text-right text-xs italic text-slate-500">{moneyToVietnameseWords(calc.total)}</div>
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab 3: Warranty & Payments */}
          {activeTab === 'settlement' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-4">
                <Field label="Điều khoản & Ghi chú Bảo hành in trên phiếu Quyết toán">
                  <textarea
                    rows={5}
                    className="input"
                    value={form.warranty_note || ''}
                    onChange={(e) => setForm({ ...form, warranty_note: e.target.value })}
                  />
                </Field>
              </div>

              <div className="space-y-4">
                <div className="rounded-lg border bg-slate-50 p-4 space-y-2 text-sm">
                  <div className="font-bold text-slate-800">Tình trạng Thanh toán & Công nợ Lệnh sửa chữa</div>
                  <div className="flex justify-between">
                    <span>Tổng giá trị quyết toán:</span>
                    <b>{formatCurrency(calc.total)}</b>
                  </div>
                  <div className="flex justify-between">
                    <span>Đã thu khách hàng:</span>
                    <b className="text-emerald-700">{formatCurrency(calc.paid)}</b>
                  </div>
                  <div className="flex justify-between border-t pt-2 text-base font-bold">
                    <span>Còn nợ (Chuyển vào Sổ Công nợ KH):</span>
                    <span className="text-rose-600">{formatCurrency(calc.debt)}</span>
                  </div>
                </div>

                {Array.isArray(form.payments) && form.payments.length > 0 && (
                  <div className="rounded-lg border p-3">
                    <div className="mb-2 text-xs font-bold uppercase text-slate-500">Các phiếu thu đã ghi nhận cho lệnh này:</div>
                    {form.payments.map((v: any) => (
                      <div key={v.id} className="flex justify-between border-b py-1.5 text-xs">
                        <span>
                          <b>{v.code}</b> • {formatDateVN(v.voucher_date)} ({v.payment_method})
                        </span>
                        <span className="font-bold text-emerald-700">{formatCurrency(v.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Multi-select parts modal */}
      {showMultiParts && (
        <MultiPartPickerModal
          parts={parts}
          onClose={() => setShowMultiParts(false)}
          onPick={(selected) => {
            const rows: RepairOrderItem[] = selected.map((p) => ({
              item_type: 'part',
              part_id: p.id,
              part_sku: p.sku,
              name: p.name,
              unit: p.unit,
              qty: 1,
              cost_price: p.cost_price,
              unit_price: p.sell_price,
              discount_pct: 0,
              vat_rate: p.vat_rate ?? defaultVat,
              line_before_tax: 0,
              line_vat: 0,
              line_total: 0,
              commission_type: 'percent',
              commission_value: 0,
              commission_amount: 0,
              outsource_paid: 0,
              warranty: ''
            }));
            setForm((f: any) => ({ ...f, items: [...f.items, ...rows] }));
          }}
        />
      )}

      {/* Multi-select labor services modal */}
      {showMultiLabor && (
        <MultiLaborPickerModal
          laborList={laborCatalog}
          onClose={() => setShowMultiLabor(false)}
          onPick={(selected) => {
            const defaultTech = techs.find((t) => t.id === form.lead_tech_id) || techs[0];
            const rows: RepairOrderItem[] = selected.map((lb) => ({
              item_type: 'labor',
              part_id: null,
              name: lb.name,
              unit: lb.unit || 'Lần',
              qty: 1,
              cost_price: 0,
              unit_price: lb.price,
              discount_pct: 0,
              vat_rate: lb.vat_rate ?? defaultVat,
              line_before_tax: 0,
              line_vat: 0,
              line_total: 0,
              technician_id: defaultTech?.id || null,
              commission_type: lb.commission_value > 0 ? lb.commission_type : 'percent',
              commission_value: lb.commission_value > 0 ? lb.commission_value : defaultTech?.default_commission_pct || 0,
              commission_amount: 0,
              outsource_paid: 0,
              warranty: lb.warranty || ''
            }));
            setForm((f: any) => ({ ...f, items: [...f.items, ...rows] }));
          }}
        />
      )}

      {/* Bulk Excel / Ctrl+V modal for Quotation */}
      {showBulkPaste && (
        <BulkImportModal
          title="Đưa nhanh danh sách hạng mục từ Excel / Copy-Paste vào Báo giá"
          defaultVat={defaultVat}
          onClose={() => setShowBulkPaste(false)}
          onImport={(lines) => {
            const rows: RepairOrderItem[] = lines.map((l) => {
              const hit = parts.find(
                (p) =>
                  (l.part_sku && p.sku.toLowerCase() === l.part_sku.toLowerCase()) ||
                  normalizeItemName(p.name) === normalizeItemName(l.part_name)
              );
              const lbHit = !hit
                ? laborCatalog.find(
                    (lb) =>
                      (l.part_sku && lb.code.toLowerCase() === l.part_sku.toLowerCase()) ||
                      normalizeItemName(lb.name) === normalizeItemName(l.part_name)
                  )
                : undefined;
              const mem = vatMemory[normalizeItemName(l.part_name)];
              return {
                item_type: hit ? 'part' : 'labor',
                part_id: hit?.id || null,
                part_sku: hit?.sku || lbHit?.code || l.part_sku,
                name: hit?.name || lbHit?.name || l.part_name,
                unit: hit?.unit || lbHit?.unit || l.input_unit || (hit ? 'Cái' : 'Lần'),
                qty: l.input_qty || 1,
                cost_price: hit?.cost_price || 0,
                unit_price: l.unit_price || hit?.sell_price || lbHit?.price || 0,
                discount_pct: 0,
                vat_rate: hit ? hit.vat_rate : lbHit ? lbHit.vat_rate : mem ? mem.vat_rate : l.vat_rate ?? defaultVat,
                line_before_tax: 0,
                line_vat: 0,
                line_total: 0,
                commission_type: lbHit?.commission_type || 'percent',
                commission_value: lbHit?.commission_value || 0,
                commission_amount: 0,
                outsource_paid: 0,
                warranty: lbHit?.warranty || ''
              };
            });
            setForm((f: any) => ({ ...f, items: [...f.items, ...rows] }));
          }}
        />
      )}

      {/* Settlement Dialog */}
      {showSettleDialog && (
        <Modal
          title={`Nghiệm thu & Chốt Quyết toán xe ${form.plate} (${form.code})`}
          onClose={() => setShowSettleDialog(false)}
          width="max-w-lg"
          footer={
            <>
              <button className="btn-outline" onClick={() => setShowSettleDialog(false)}>
                Quay lại kiểm tra
              </button>
              <button className="btn-outline" onClick={() => confirmSettlement(false)}>
                Chốt Quyết toán
              </button>
              <button className="btn-success" onClick={() => confirmSettlement(true)}>
                <Printer size={16} /> Chốt & In Biên bản Nghiệm thu - Quyết toán
              </button>
            </>
          }
        >
          <div className="p-5 space-y-3 text-sm">
            <div className="rounded-lg bg-slate-100 p-3 space-y-1">
              <div className="flex justify-between">
                <span>Tổng tiền quyết toán (đã gồm VAT):</span>
                <b className="text-base text-slate-900">{formatCurrency(calc.total)}</b>
              </div>
              {calc.paid > 0 && (
                <div className="flex justify-between">
                  <span>Khách đã tạm ứng trước:</span>
                  <b className="text-emerald-700">{formatCurrency(calc.paid)}</b>
                </div>
              )}
              <div className="flex justify-between font-bold text-blue-700">
                <span>Số tiền cần thanh toán hiện tại:</span>
                <span>{formatCurrency(Math.max(0, calc.total - calc.paid))}</span>
              </div>
            </div>

            <Field label="Số tiền Khách thanh toán ngay lúc nhận xe">
              <div className="flex gap-2">
                <NumberInput className="input text-right font-bold text-emerald-700" value={payNow} onChange={setPayNow} />
                <button
                  type="button"
                  className="btn-outline text-xs"
                  onClick={() => setPayNow(Math.max(0, calc.total - calc.paid))}
                >
                  Thu đủ 100%
                </button>
                <button type="button" className="btn-outline text-xs" onClick={() => setPayNow(0)}>
                  Khách ký nợ
                </button>
              </div>
            </Field>

            <Field label="Hình thức thanh toán">
              <select className="input" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                <option value="Chuyển khoản">Chuyển khoản ngân hàng</option>
                <option value="Tiền mặt">Tiền mặt</option>
              </select>
            </Field>

            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 flex justify-between font-bold text-rose-700">
              <span>Số tiền chuyển vào Công nợ Khách hàng:</span>
              <span>{formatCurrency(Math.max(0, calc.total - calc.paid - payNow))}</span>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

function MultiLaborPickerModal({
  laborList,
  onClose,
  onPick
}: {
  laborList: LaborService[];
  onClose: () => void;
  onPick: (selected: LaborService[]) => void;
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [pickedIds, setPickedIds] = useState<number[]>([]);

  const categories = useMemo(
    () => Array.from(new Set(laborList.map((l) => l.category).filter(Boolean))),
    [laborList]
  );

  const filtered = useMemo(() => {
    return laborList.filter((l) => {
      if (cat && l.category !== cat) return false;
      return matchesSearch(`${l.code} ${l.name} ${l.category}`, q);
    });
  }, [laborList, cat, q]);

  const toggle = (id: number) => {
    setPickedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <Modal
      title="Chọn nhanh nhiều hạng mục từ Bảng Nhân công"
      onClose={onClose}
      width="max-w-4xl"
      footer={
        <div className="flex w-full items-center justify-between">
          <span className="text-xs font-semibold text-blue-700">Đã chọn: {pickedIds.length} hạng mục</span>
          <div className="flex gap-2">
            <button className="btn-outline" onClick={onClose}>
              Hủy
            </button>
            <button
              disabled={!pickedIds.length}
              className="btn-primary"
              onClick={() => {
                const selected = laborList.filter((l) => pickedIds.includes(l.id));
                onPick(selected);
                onClose();
              }}
            >
              Đưa {pickedIds.length} nhân công vào Báo giá
            </button>
          </div>
        </div>
      }
    >
      <div className="p-4 space-y-3">
        <div className="flex gap-2">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm mã hoặc tên nhân công..." className="flex-1" />
          <select className="input w-52" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Tất cả nhóm</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="max-h-96 overflow-auto rounded border">
          <table className="table-base text-xs">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="w-10 text-center">Chọn</th>
                <th className="w-24">Mã CV</th>
                <th>Tên nhân công / dịch vụ</th>
                <th className="w-36">Nhóm</th>
                <th className="w-16 text-center">ĐVT</th>
                <th className="w-28 text-right">Đơn giá</th>
                <th className="w-16 text-center">VAT</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((lb) => {
                const checked = pickedIds.includes(lb.id);
                return (
                  <tr
                    key={lb.id}
                    className={`cursor-pointer ${checked ? 'bg-blue-50' : ''}`}
                    onClick={() => toggle(lb.id)}
                  >
                    <td className="text-center" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={checked} onChange={() => toggle(lb.id)} />
                    </td>
                    <td className="font-mono font-bold text-blue-700">{lb.code}</td>
                    <td className="font-semibold text-slate-800">{lb.name}</td>
                    <td className="text-slate-500">{lb.category}</td>
                    <td className="text-center">{lb.unit}</td>
                    <td className="text-right font-bold">{formatCurrency(lb.price)}</td>
                    <td className="text-center">{lb.vat_rate}%</td>
                  </tr>
                );
              })}
              {!filtered.length && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState text="Không tìm thấy nhân công phù hợp" />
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

const QUICK_CANCEL_REASONS = [
  'Khách chưa đồng ý báo giá',
  'Khách hẹn hôm khác quay lại',
  'Chưa có phụ tùng thay thế',
  'Lập nhầm / trùng lệnh sửa chữa'
];

function CancelRepairOrderModal({
  ro,
  onClose,
  onCancelled
}: {
  ro: any;
  onClose: () => void;
  onCancelled: (updatedRo: any) => Promise<void>;
}) {
  const { notify } = useToast();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleConfirmCancel = async () => {
    setSubmitting(true);
    try {
      const updated = await api<any>('cancelRepairOrder', ro.id, reason);
      notify(`Đã hủy lệnh sửa chữa ${ro.code} (Xe ${ro.plate})`);
      await onCancelled(updated);
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`Hủy lệnh sửa chữa ${ro.code} — Xe ${ro.plate}`}
      onClose={onClose}
      width="max-w-lg"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Đóng
          </button>
          <button disabled={submitting} className="btn-danger" onClick={handleConfirmCancel}>
            <Ban size={15} /> {submitting ? 'Đang xử lý...' : 'Xác nhận Hủy lệnh'}
          </button>
        </>
      }
    >
      <div className="p-5 space-y-3 text-sm">
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 space-y-1">
          <div>
            Xác nhận hủy lệnh sửa chữa <b>{ro.code}</b> của xe <b className="font-mono">{ro.plate}</b> ({ro.customer_name}).
          </div>
          <div>
            Nếu lệnh đã tạm xuất phụ tùng khỏi kho, toàn bộ số lượng phụ tùng sẽ được <b>tự động hoàn trả lại tồn kho</b>.
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-slate-600">Chọn nhanh lý do hủy:</div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CANCEL_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className={`rounded border px-2 py-1 text-xs transition ${
                  reason === r
                    ? 'border-rose-500 bg-rose-50 font-semibold text-rose-700'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <Field label="Lý do hủy lệnh (tùy chọn)">
          <textarea
            rows={2}
            autoFocus
            className="input"
            placeholder="Nhập lý do hủy..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
