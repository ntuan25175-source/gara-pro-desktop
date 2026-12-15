import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  Plus,
  FileSpreadsheet,
  FileCode2,
  ClipboardCheck,
  History,
  Printer,
  Trash2,
  Edit3,
  Copy,
  AlertTriangle,
  Barcode,
  CheckSquare,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2
} from 'lucide-react';
import { api } from '../api';
import {
  GarageProfile,
  InventoryItem,
  PrintDocType,
  PrintTemplateConfig,
  RepairOrder,
  StockAudit,
  StockTransaction,
  StockTransactionItem,
  Supplier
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
import { firstDayOfMonthISO, formatCurrency, formatDateVN, formatNumber, normalizeItemName, todayISO } from '../utils/format';
import { ColumnMapping, ParsedImportLine, parsePastedClipboardText, parseVietnameseInvoiceXml, readSpreadsheetRows, autoDetectColumnMapping, applyColumnMapping } from '../utils/importers';
import { buildDocument, buildReportHtml, esc, TX_TYPE_LABELS } from '../utils/print';
import { saveExcelWorkbook } from '../utils/excel';

export function InventoryPage({
  profile,
  templates
}: {
  profile: GarageProfile;
  templates: Record<PrintDocType, PrintTemplateConfig>;
}) {
  const { notify } = useToast();
  const confirm = useConfirm();

  const [tab, setTab] = useState<'catalog' | 'transactions' | 'audits' | 'xnt'>('catalog');
  const [parts, setParts] = useState<InventoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [activeRos, setActiveRos] = useState<RepairOrder[]>([]);
  const [vatMemory, setVatMemory] = useState<Record<string, { vat_rate: number; last_price: number }>>({});

  // Catalog filters & modals
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [editingPart, setEditingPart] = useState<Partial<InventoryItem> | null>(null);
  const [stockCardPartId, setStockCardPartId] = useState<number | null>(null);
  const [showCatalogBulk, setShowCatalogBulk] = useState(false);

  // Transactions state
  const [txList, setTxList] = useState<StockTransaction[]>([]);
  const [txTypeFilter, setTxTypeFilter] = useState('all');
  const [txFrom, setTxFrom] = useState(firstDayOfMonthISO());
  const [txTo, setTxTo] = useState(todayISO());
  const [txSearch, setTxSearch] = useState('');
  const [editingTx, setEditingTx] = useState<any | null>(null);

  // Audits state
  const [audits, setAudits] = useState<StockAudit[]>([]);
  const [activeAudit, setActiveAudit] = useState<StockAudit | null>(null);
  const [showNewAuditModal, setShowNewAuditModal] = useState(false);

  // XNT report state
  const [xntFrom, setXntFrom] = useState(firstDayOfMonthISO());
  const [xntTo, setXntTo] = useState(todayISO());
  const [xntCat, setXntCat] = useState('');
  const [xntRows, setXntRows] = useState<any[]>([]);

  // Print preview
  const [preview, setPreview] = useState<{
    title: string;
    html: string;
    fileName: string;
    landscape?: boolean;
    onExportExcel?: () => Promise<void>;
  } | null>(null);

  const loadBase = async () => {
    const [pList, sList, roList, mem] = await Promise.all([
      api<InventoryItem[]>('listInventory', '', ''),
      api<Supplier[]>('listSuppliers', ''),
      api<RepairOrder[]>('listRepairOrders', { status: 'active' }),
      api<any>('getVatMemory')
    ]);
    setParts(pList);
    setSuppliers(sList);
    setActiveRos(roList);
    setVatMemory(mem);
  };

  const loadTransactions = async () => {
    const rows = await api<StockTransaction[]>('listStockTransactions', {
      tx_type: txTypeFilter,
      fromDate: txFrom,
      toDate: txTo,
      search: txSearch
    });
    setTxList(rows);
  };

  const loadAudits = async () => {
    const rows = await api<StockAudit[]>('listStockAudits');
    setAudits(rows);
  };

  const loadXnt = async () => {
    const rows = await api<any[]>('getStockReport', xntFrom, xntTo, xntCat);
    setXntRows(rows);
  };

  useEffect(() => {
    loadBase();
    const onRefresh = (e: any) => {
      if (e.detail === 'inventory') loadBase();
    };
    window.addEventListener('garapro:refresh', onRefresh);
    return () => window.removeEventListener('garapro:refresh', onRefresh);
  }, []);

  useEffect(() => {
    if (tab === 'transactions') loadTransactions();
    if (tab === 'audits') loadAudits();
    if (tab === 'xnt') loadXnt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, txTypeFilter, txFrom, txTo, txSearch, xntFrom, xntTo, xntCat]);

  const categories = useMemo(() => Array.from(new Set(parts.map((p) => p.category))).sort(), [parts]);

  const filteredParts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parts.filter((p) => {
      if (catFilter && p.category !== catFilter) return false;
      if (onlyLow && !(p.min_stock > 0 && p.stock_qty <= p.min_stock)) return false;
      if (!q) return true;
      return (p.name + ' ' + p.sku + ' ' + p.barcode + ' ' + p.compatible_models + ' ' + p.location).toLowerCase().includes(q);
    });
  }, [parts, search, catFilter, onlyLow]);

  const openPrintStockTx = async (id: number) => {
    const tx = await api<StockTransaction>('getStockTransaction', id);
    const built = buildDocument('stock_receipt', tx, profile, templates.stock_receipt);
    setPreview({
      title: `Xem & In phiếu ${tx.code}`,
      html: built.html,
      fileName: built.fileName,
      onExportExcel: async () => {
        await saveExcelWorkbook(`${tx.code}.xlsx`, [
          {
            name: 'PhieuKho',
            colWidths: [6, 16, 38, 10, 12, 16, 10, 18],
            rows: [
              [TX_TYPE_LABELS[tx.tx_type].toUpperCase(), tx.code, 'Ngày:', formatDateVN(tx.tx_date)],
              ['Nhà cung cấp:', tx.supplier_name || '', 'Số HĐ NCC:', tx.supplier_invoice_no || ''],
              [],
              ['STT', 'Mã hàng', 'Tên phụ tùng', 'ĐVT', 'Số lượng', 'Đơn giá', 'VAT %', 'Tổng có thuế'],
              ...(tx.items || []).map((it, idx) => [
                idx + 1,
                it.part_sku,
                it.part_name,
                it.input_unit,
                it.input_qty,
                it.unit_price,
                it.vat_rate,
                it.line_total
              ]),
              ['', '', 'Tổng cộng', '', '', tx.subtotal_before_tax, '', tx.total_amount]
            ]
          }
        ]);
      }
    });
  };

  const openNewTx = (tx_type: StockTransaction['tx_type'], cloneFrom?: StockTransaction) => {
    setEditingTx({
      tx_type,
      supplier_id: cloneFrom?.supplier_id || suppliers[0]?.id || null,
      supplier_invoice_no: '',
      repair_order_id: activeRos[0]?.id || null,
      tx_date: todayISO(),
      discount_amount: 0,
      paid_amount: 0,
      payment_method: 'Chuyển khoản',
      notes: cloneFrom ? `Nhân bản từ phiếu ${cloneFrom.code}` : '',
      items: cloneFrom?.items
        ? cloneFrom.items.map((it) => ({
            part_id: it.part_id,
            part_sku: it.part_sku,
            part_name: it.part_name,
            base_unit: it.base_unit || it.input_unit,
            input_unit: it.input_unit,
            conversion_rate: it.conversion_rate || 1,
            input_qty: it.input_qty,
            unit_price: it.unit_price,
            vat_rate: it.vat_rate ?? 8,
            new_sell_price: it.new_sell_price || 0
          }))
        : []
    });
  };

  const handleExportXntExcel = async () => {
    await saveExcelWorkbook(`BaoCao_XuatNhapTon_${xntFrom}_${xntTo}.xlsx`, [
      {
        name: 'XuatNhapTon',
        colWidths: [6, 16, 36, 20, 10, 12, 12, 12, 12, 15, 18],
        rows: [
          [`BÁO CÁO XUẤT - NHẬP - TỒN KHO (${formatDateVN(xntFrom)} - ${formatDateVN(xntTo)})`],
          [],
          ['STT', 'Mã PT', 'Tên phụ tùng', 'Nhóm hàng', 'ĐVT', 'Tồn đầu', 'Nhập', 'Xuất', 'Tồn cuối', 'Giá vốn BQ', 'Giá trị tồn'],
          ...xntRows.map((r, i) => [
            i + 1,
            r.sku,
            r.name,
            r.category,
            r.unit,
            r.opening_qty,
            r.in_qty,
            r.out_qty,
            r.closing_qty,
            Math.round(r.cost_price),
            r.closing_value
          ])
        ]
      }
    ]);
  };

  const handlePrintXnt = () => {
    const totalVal = xntRows.reduce((s, r) => s + Number(r.closing_value || 0), 0);
    const body = `<table class="grid"><thead><tr><th style="width:28px">STT</th><th style="width:85px">Mã PT</th><th>Tên phụ tùng</th><th style="width:45px">ĐVT</th><th style="width:60px">Tồn đầu</th><th style="width:60px">Nhập</th><th style="width:60px">Xuất</th><th style="width:60px">Tồn cuối</th><th style="width:78px">Giá vốn</th><th style="width:92px">Giá trị tồn</th></tr></thead>
    <tbody>${xntRows
      .map(
        (r, i) =>
          `<tr><td class="c">${i + 1}</td><td>${esc(r.sku)}</td><td>${esc(r.name)}</td><td class="c">${esc(r.unit)}</td><td class="r">${formatNumber(
            r.opening_qty
          )}</td><td class="r">${formatNumber(r.in_qty)}</td><td class="r">${formatNumber(r.out_qty)}</td><td class="r"><b>${formatNumber(
            r.closing_qty
          )}</b></td><td class="r">${Math.round(r.cost_price).toLocaleString('vi-VN')}</td><td class="r">${Math.round(
            r.closing_value
          ).toLocaleString('vi-VN')}</td></tr>`
      )
      .join('')}
      <tr class="sum"><td colspan="9" class="r">TỔNG GIÁ TRỊ TỒN KHO CUỐI KỲ:</td><td class="r">${Math.round(totalVal).toLocaleString(
        'vi-VN'
      )}</td></tr></tbody></table>`;
    const html = buildReportHtml(
      profile,
      'BÁO CÁO TỔNG HỢP XUẤT – NHẬP – TỒN KHO',
      `Từ ngày ${formatDateVN(xntFrom)} đến ngày ${formatDateVN(xntTo)}${xntCat ? ' — Nhóm: ' + xntCat : ''}`,
      body
    );
    setPreview({
      title: 'Báo cáo Xuất – Nhập – Tồn kho',
      html,
      fileName: `BaoCao_XuatNhapTon_${xntFrom}_${xntTo}.pdf`,
      onExportExcel: handleExportXntExcel
    });
  };

  const totalStockValue = useMemo(
    () => parts.reduce((sum, p) => sum + Math.max(0, p.stock_qty) * p.cost_price, 0),
    [parts]
  );
  const lowCount = useMemo(() => parts.filter((p) => p.min_stock > 0 && p.stock_qty <= p.min_stock).length, [parts]);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<Package size={20} />}
        title="Kho Phụ Tùng – Vật Tư (Xuất – Nhập – Tồn & Kiểm Kê)"
        subtitle={`${parts.length} mã phụ tùng • Tổng giá trị kho: ${formatCurrency(totalStockValue)}${
          lowCount > 0 ? ` • ${lowCount} mã chạm định mức cần nhập` : ''
        }`}
        actions={
          <>
            <button className="btn-success" onClick={() => openNewTx('import_supplier')}>
              <ArrowDownToLine size={16} /> + Nhập kho từ NCC
            </button>
            <button className="btn-warning" onClick={() => openNewTx('import_direct_ro')}>
              <ArrowDownToLine size={16} /> + Nhập nóng lắp thẳng xe
            </button>
            <button className="btn-outline" onClick={() => openNewTx('export_retail')}>
              <ArrowUpFromLine size={16} /> Phiếu xuất / Trả NCC
            </button>
            <button
              className="btn-primary"
              onClick={() =>
                setEditingPart({
                  unit: 'Cái',
                  conversion_rate: 1,
                  min_stock: 5,
                  vat_rate: profile.defaultVatRate || 8,
                  category: 'Phụ tùng chung'
                })
              }
            >
              <Plus size={16} /> Thêm mã phụ tùng
            </button>
          </>
        }
      />

      {/* Tabs */}
      <div className="flex items-center justify-between border-b bg-white px-6">
        <div className="flex gap-1">
          <button className={`tab ${tab === 'catalog' ? 'tab-active' : ''}`} onClick={() => setTab('catalog')}>
            1. Danh mục & Tồn kho ({parts.length})
          </button>
          <button className={`tab ${tab === 'transactions' ? 'tab-active' : ''}`} onClick={() => setTab('transactions')}>
            2. Phiếu Nhập – Xuất – Trả hàng NCC
          </button>
          <button className={`tab ${tab === 'audits' ? 'tab-active' : ''}`} onClick={() => setTab('audits')}>
            3. Kiểm kê kho phụ tùng
          </button>
          <button className={`tab ${tab === 'xnt' ? 'tab-active' : ''}`} onClick={() => setTab('xnt')}>
            4. Báo cáo Xuất – Nhập – Tồn
          </button>
        </div>
      </div>

      {/* Tab 1: Catalog */}
      {tab === 'catalog' && (
        <div className="flex-1 overflow-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SearchBox value={search} onChange={setSearch} placeholder="Tìm mã PT, tên phụ tùng, dòng xe, kệ..." className="w-80" />
              <select className="input w-48" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="">Tất cả nhóm hàng</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-white px-3 py-1.5 text-xs font-medium">
                <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
                <span className="text-rose-600">Chỉ hiện sắp hết ({lowCount})</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button className="btn-outline" onClick={() => setShowCatalogBulk(true)}>
                <FileSpreadsheet size={16} /> Nhập danh mục & tồn đầu từ Excel
              </button>
              <button
                className="btn-outline"
                onClick={() =>
                  saveExcelWorkbook(`DanhMuc_TonKho_${todayISO()}.xlsx`, [
                    {
                      name: 'TonKho',
                      colWidths: [15, 36, 20, 12, 10, 12, 12, 15, 15, 8],
                      rows: [
                        ['Mã PT', 'Tên phụ tùng', 'Nhóm hàng', 'Vị trí kệ', 'ĐVT', 'Tồn kệ', 'Đang trên xe', 'Giá vốn BQ', 'Giá bán', 'VAT %'],
                        ...filteredParts.map((p) => [
                          p.sku,
                          p.name,
                          p.category,
                          p.location,
                          p.unit,
                          p.stock_qty,
                          p.on_ro_qty || 0,
                          Math.round(p.cost_price),
                          Math.round(p.sell_price),
                          p.vat_rate
                        ])
                      ]
                    }
                  ])
                }
              >
                <FileSpreadsheet size={16} /> Xuất Excel tồn kho
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-28">Mã PT</th>
                  <th>Tên phụ tùng / Vật tư</th>
                  <th className="w-36">Nhóm / Kệ</th>
                  <th className="w-24">ĐVT & Quy đổi</th>
                  <th className="w-24 text-right">Tồn trên kệ</th>
                  <th className="w-24 text-right">Đang trên xe</th>
                  <th className="w-28 text-right">Giá vốn BQ</th>
                  <th className="w-28 text-right">Giá bán</th>
                  <th className="w-16 text-center">VAT nhớ</th>
                  <th className="w-28 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredParts.map((p) => {
                  const isLow = p.min_stock > 0 && p.stock_qty <= p.min_stock;
                  return (
                    <tr key={p.id}>
                      <td className="font-mono text-xs font-semibold text-slate-700">{p.sku}</td>
                      <td>
                        <div className="font-medium text-slate-800">{p.name}</div>
                        {p.compatible_models && <div className="text-xs text-slate-400">Xe: {p.compatible_models}</div>}
                      </td>
                      <td className="text-xs">
                        <div>{p.category}</div>
                        {p.location && <div className="text-slate-400">{p.location}</div>}
                      </td>
                      <td className="text-xs">
                        <span className="font-medium">{p.unit}</span>
                        {p.purchase_unit && p.conversion_rate > 1 && (
                          <div className="text-[11px] text-blue-600">
                            1 {p.purchase_unit} = {p.conversion_rate} {p.unit}
                          </div>
                        )}
                      </td>
                      <td className="text-right">
                        <span className={`font-bold ${isLow ? 'text-rose-600' : 'text-slate-800'}`}>
                          {formatNumber(p.stock_qty, 2)}
                        </span>
                        {isLow && <AlertTriangle size={13} className="ml-1 inline text-rose-500" />}
                      </td>
                      <td className="text-right text-xs text-amber-600 font-medium">
                        {p.on_ro_qty ? formatNumber(p.on_ro_qty, 2) : '-'}
                      </td>
                      <td className="text-right text-slate-600">{formatCurrency(p.cost_price)}</td>
                      <td className="text-right font-semibold text-blue-700">{formatCurrency(p.sell_price)}</td>
                      <td className="text-center">
                        <span
                          className={`badge ${
                            p.vat_rate === 10
                              ? 'border-orange-200 bg-orange-50 text-orange-700'
                              : 'border-blue-200 bg-blue-50 text-blue-700'
                          }`}
                        >
                          {p.vat_rate}%
                        </span>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex gap-1">
                          <button
                            title="Xem Thẻ kho (Lịch sử nhập xuất)"
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                            onClick={() => setStockCardPartId(p.id)}
                          >
                            <History size={15} />
                          </button>
                          <button
                            title="Sửa phụ tùng"
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                            onClick={() => setEditingPart(p)}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            title="Xóa"
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            onClick={async () => {
                              if (!(await confirm({ message: `Xóa mã phụ tùng "${p.name}"?`, danger: true }))) return;
                              try {
                                await api('deleteInventoryItem', p.id);
                                notify('Đã xóa phụ tùng');
                                loadBase();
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
                {!filteredParts.length && (
                  <tr>
                    <td colSpan={10}>
                      <EmptyState text="Không tìm thấy phụ tùng phù hợp" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Stock Transactions */}
      {tab === 'transactions' && (
        <div className="flex-1 overflow-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SearchBox value={txSearch} onChange={setTxSearch} placeholder="Số phiếu, số HĐ đại lý, tên NCC..." className="w-64" />
              <select className="input w-52" value={txTypeFilter} onChange={(e) => setTxTypeFilter(e.target.value)}>
                <option value="all">Tất cả loại phiếu kho</option>
                <option value="imports">Tất cả Phiếu Nhập Kho</option>
                <option value="import_supplier">Nhập mua dự trữ từ NCC</option>
                <option value="import_direct_ro">Nhập nóng - Xuất thẳng cho xe</option>
                <option value="return_to_supplier">Xuất trả hàng cho NCC</option>
                <option value="export_retail">Xuất bán lẻ / nội bộ</option>
              </select>
              <DateRange from={txFrom} to={txTo} onChange={(f, t) => { setTxFrom(f); setTxTo(t); }} />
            </div>
            <div className="flex gap-2">
              <button className="btn-success" onClick={() => openNewTx('import_supplier')}>
                <Plus size={16} /> Tạo phiếu nhập kho
              </button>
              <button className="btn-outline" onClick={() => openNewTx('return_to_supplier')}>
                Xuất trả hàng lỗi cho NCC
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-32">Số phiếu</th>
                  <th className="w-24">Ngày</th>
                  <th className="w-48">Loại phiếu</th>
                  <th>Nhà cung cấp / Xe liên kết</th>
                  <th className="w-28">Số HĐ Đại lý</th>
                  <th className="w-16 text-center">Số mã</th>
                  <th className="w-32 text-right">Tổng có thuế</th>
                  <th className="w-28 text-right">Đã trả</th>
                  <th className="w-28 text-right">Ghi nợ NCC</th>
                  <th className="w-32 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {txList.map((tx) => (
                  <tr key={tx.id}>
                    <td className="font-mono text-xs font-bold text-blue-700">{tx.code}</td>
                    <td>{formatDateVN(tx.tx_date)}</td>
                    <td>
                      <span
                        className={`badge ${
                          tx.tx_type.startsWith('import')
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-700'
                        }`}
                      >
                        {TX_TYPE_LABELS[tx.tx_type] || tx.tx_type}
                      </span>
                    </td>
                    <td>
                      <div className="font-medium">{tx.supplier_name || '-'}</div>
                      {tx.vehicle_plate && (
                        <div className="text-xs text-blue-600">
                          Xe: {tx.vehicle_plate} ({tx.repair_order_code})
                        </div>
                      )}
                    </td>
                    <td className="text-xs">{tx.supplier_invoice_no}</td>
                    <td className="text-center">{(tx as any).item_count}</td>
                    <td className="text-right font-semibold">{formatCurrency(tx.total_amount)}</td>
                    <td className="text-right text-emerald-700">{formatCurrency(tx.paid_amount)}</td>
                    <td className="text-right font-medium text-rose-600">
                      {tx.debt_amount > 0 ? formatCurrency(tx.debt_amount) : '-'}
                    </td>
                    <td className="text-right">
                      <div className="inline-flex gap-1">
                        <button
                          title="In / Xuất PDF / Excel phiếu"
                          className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-blue-600"
                          onClick={() => openPrintStockTx(tx.id)}
                        >
                          <Printer size={15} />
                        </button>
                        <button
                          title="Nhân bản thành phiếu nhập mới"
                          className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-emerald-600"
                          onClick={async () => {
                            const full = await api<StockTransaction>('getStockTransaction', tx.id);
                            openNewTx(full.tx_type, full);
                          }}
                        >
                          <Copy size={15} />
                        </button>
                        {tx.tx_type !== 'import_direct_ro' && (
                          <button
                            title="Sửa phiếu"
                            className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-blue-600"
                            onClick={async () => {
                              const full = await api<StockTransaction>('getStockTransaction', tx.id);
                              setEditingTx(full);
                            }}
                          >
                            <Edit3 size={15} />
                          </button>
                        )}
                        <button
                          title="Xóa phiếu & hoàn tác tồn kho"
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          onClick={async () => {
                            if (
                              !(await confirm({
                                message: `Xóa phiếu ${tx.code}? Hệ thống sẽ tự động hoàn tác số lượng tồn kho và công nợ của phiếu này.`,
                                danger: true
                              }))
                            )
                              return;
                            try {
                              await api('deleteStockTransaction', tx.id);
                              notify('Đã xóa phiếu kho');
                              loadBase();
                              loadTransactions();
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
                {!txList.length && (
                  <tr>
                    <td colSpan={10}>
                      <EmptyState text="Chưa có phiếu nhập / xuất kho trong khoảng thời gian này" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Stocktaking / Audits */}
      {tab === 'audits' && (
        <div className="flex-1 overflow-auto p-6 space-y-4">
          {!activeAudit ? (
            <>
              <div className="flex items-center justify-between">
                <div className="text-sm text-slate-600">
                  Kiểm kê linh hoạt theo từng Nhóm hàng hoặc Toàn bộ kho — tự động tách hàng đang lắp trên xe đang sửa, hỗ trợ in phiếu đếm ẩn tồn sổ sách và nhập kết quả đếm từ Excel.
                </div>
                <button className="btn-primary" onClick={() => setShowNewAuditModal(true)}>
                  <ClipboardCheck size={16} /> + Tạo đợt kiểm kê kho mới
                </button>
              </div>
              <div className="card overflow-hidden">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th className="w-32">Mã đợt KK</th>
                      <th className="w-28">Ngày KK</th>
                      <th>Phạm vi kiểm kê</th>
                      <th className="w-40">Người kiểm đếm</th>
                      <th className="w-24 text-center">Tổng mã</th>
                      <th className="w-24 text-center">Mã bị lệch</th>
                      <th className="w-36 text-right">Giá trị chênh lệch</th>
                      <th className="w-36 text-center">Trạng thái</th>
                      <th className="w-32 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audits.map((a) => (
                      <tr key={a.id}>
                        <td className="font-mono text-xs font-bold text-blue-700">{a.code}</td>
                        <td>{formatDateVN(a.audit_date)}</td>
                        <td className="font-medium">{a.scope_category || 'Toàn bộ kho phụ tùng'}</td>
                        <td>{a.auditor_name || '-'}</td>
                        <td className="text-center">{(a as any).item_count}</td>
                        <td className="text-center font-semibold text-rose-600">{(a as any).diff_count}</td>
                        <td
                          className={`text-right font-semibold ${
                            a.total_diff_value < 0 ? 'text-rose-600' : a.total_diff_value > 0 ? 'text-emerald-600' : ''
                          }`}
                        >
                          {formatCurrency(a.total_diff_value)}
                        </td>
                        <td className="text-center">
                          <span
                            className={`badge ${
                              a.status === 'balanced'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-amber-200 bg-amber-50 text-amber-700'
                            }`}
                          >
                            {a.status === 'balanced' ? 'Đã cân bằng kho' : 'Đang kiểm đếm'}
                          </span>
                        </td>
                        <td className="text-right">
                          <div className="inline-flex gap-1">
                            <button
                              className="btn-outline px-2 py-1 text-xs"
                              onClick={async () => {
                                const full = await api<StockAudit>('getStockAudit', a.id);
                                setActiveAudit(full);
                              }}
                            >
                              Mở bảng đếm
                            </button>
                            {a.status !== 'balanced' && (
                              <button
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                onClick={async () => {
                                  if (!(await confirm({ message: `Xóa đợt kiểm kê ${a.code}?`, danger: true }))) return;
                                  await api('deleteStockAudit', a.id);
                                  loadAudits();
                                }}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!audits.length && (
                      <tr>
                        <td colSpan={9}>
                          <EmptyState text="Chưa có đợt kiểm kê nào. Bấm '+ Tạo đợt kiểm kê kho mới' để bắt đầu." />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <AuditDetailView
              audit={activeAudit}
              profile={profile}
              template={templates.stock_audit}
              onBack={() => {
                setActiveAudit(null);
                loadAudits();
                loadBase();
              }}
              onPreview={setPreview}
              onReload={async () => {
                const full = await api<StockAudit>('getStockAudit', activeAudit.id);
                setActiveAudit(full);
                loadBase();
              }}
            />
          )}
        </div>
      )}

      {/* Tab 4: XNT Report */}
      {tab === 'xnt' && (
        <div className="flex-1 overflow-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <DateRange from={xntFrom} to={xntTo} onChange={(f, t) => { setXntFrom(f); setXntTo(t); }} />
              <select className="input w-48" value={xntCat} onChange={(e) => setXntCat(e.target.value)}>
                <option value="">Tất cả nhóm hàng</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <button className="btn-success" onClick={handleExportXntExcel}>
                <FileSpreadsheet size={16} /> Xuất Excel đối chiếu
              </button>
              <button className="btn-primary" onClick={handlePrintXnt}>
                <Printer size={16} /> In / Xuất PDF Xuất – Nhập – Tồn
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-28">Mã PT</th>
                  <th>Tên phụ tùng</th>
                  <th className="w-36">Nhóm hàng</th>
                  <th className="w-16">ĐVT</th>
                  <th className="w-24 text-right">Tồn đầu kỳ</th>
                  <th className="w-24 text-right">Nhập trong kỳ</th>
                  <th className="w-24 text-right">Xuất trong kỳ</th>
                  <th className="w-24 text-right">Tồn cuối kỳ</th>
                  <th className="w-28 text-right">Giá vốn BQ</th>
                  <th className="w-32 text-right">Giá trị tồn</th>
                </tr>
              </thead>
              <tbody>
                {xntRows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-mono text-xs font-semibold">{r.sku}</td>
                    <td className="font-medium">{r.name}</td>
                    <td className="text-xs text-slate-500">{r.category}</td>
                    <td>{r.unit}</td>
                    <td className="text-right">{formatNumber(r.opening_qty, 2)}</td>
                    <td className="text-right text-emerald-700 font-medium">{r.in_qty ? '+' + formatNumber(r.in_qty, 2) : '-'}</td>
                    <td className="text-right text-amber-700 font-medium">{r.out_qty ? '-' + formatNumber(r.out_qty, 2) : '-'}</td>
                    <td className="text-right font-bold text-slate-900">{formatNumber(r.closing_qty, 2)}</td>
                    <td className="text-right text-slate-600">{formatCurrency(r.cost_price)}</td>
                    <td className="text-right font-semibold text-blue-700">{formatCurrency(r.closing_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Part */}
      {editingPart && (
        <PartEditorModal
          part={editingPart}
          categories={categories}
          onClose={() => setEditingPart(null)}
          onSaved={() => {
            setEditingPart(null);
            loadBase();
          }}
        />
      )}

      {/* Modal: Stock Card */}
      {stockCardPartId && <StockCardModal partId={stockCardPartId} onClose={() => setStockCardPartId(null)} />}

      {/* Modal: Bulk Import Catalog */}
      {showCatalogBulk && (
        <BulkImportModal
          title="Nhập hàng loạt Danh mục Phụ tùng & Tồn đầu kỳ từ Excel"
          defaultVat={profile.defaultVatRate || 8}
          onClose={() => setShowCatalogBulk(false)}
          onImport={async (lines) => {
            try {
              const res = await api<{ created: number; updated: number }>(
                'bulkUpsertInventory',
                lines.map((l) => ({
                  sku: l.part_sku,
                  name: l.part_name,
                  unit: l.input_unit,
                  opening_qty: l.input_qty,
                  cost_price: l.unit_price,
                  sell_price: l.sell_price || 0,
                  vat_rate: l.vat_rate,
                  category: l.category || 'Phụ tùng chung',
                  location: l.location || ''
                }))
              );
              notify(`Đã nhập danh mục kho: Tạo mới ${res.created} mã, cập nhật ${res.updated} mã!`);
              loadBase();
            } catch (e: any) {
              notify(e.message, 'error');
            }
          }}
        />
      )}

      {/* Modal: Create / Edit Stock Transaction */}
      {editingTx && (
        <StockTransactionModal
          initial={editingTx}
          parts={parts}
          suppliers={suppliers}
          activeRos={activeRos}
          vatMemory={vatMemory}
          profile={profile}
          onClose={() => setEditingTx(null)}
          onSaved={async (savedId, shouldPrint) => {
            setEditingTx(null);
            await loadBase();
            await loadTransactions();
            if (shouldPrint) openPrintStockTx(savedId);
          }}
          onSupplierCreated={async () => {
            setSuppliers(await api<Supplier[]>('listSuppliers', ''));
          }}
        />
      )}

      {/* Modal: Create New Audit */}
      {showNewAuditModal && (
        <NewAuditModal
          categories={categories}
          onClose={() => setShowNewAuditModal(false)}
          onCreated={async (id) => {
            setShowNewAuditModal(false);
            await loadAudits();
            const full = await api<StockAudit>('getStockAudit', id);
            setActiveAudit(full);
          }}
        />
      )}

      {/* Universal Print Preview */}
      {preview && (
        <PrintPreviewModal
          title={preview.title}
          html={preview.html}
          fileName={preview.fileName}
          landscape={preview.landscape}
          onExportExcel={preview.onExportExcel}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}

// ============================================================
// Sub-components
// ============================================================

function PartEditorModal({
  part,
  categories,
  onClose,
  onSaved
}: {
  part: Partial<InventoryItem>;
  categories: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useToast();
  const [form, setForm] = useState<any>({
    ...part,
    opening_qty: 0
  });

  const handleSave = async () => {
    try {
      await api('saveInventoryItem', form);
      notify('Đã lưu mã phụ tùng');
      onSaved();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <Modal
      title={form.id ? `Sửa phụ tùng: ${form.sku}` : 'Thêm mã phụ tùng mới'}
      onClose={onClose}
      width="max-w-2xl"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Hủy
          </button>
          <button className="btn-primary" onClick={handleSave}>
            Lưu phụ tùng
          </button>
        </>
      }
    >
      <div className="p-5 grid grid-cols-2 gap-3">
        <Field label="Mã phụ tùng (Để trống tự sinh)">
          <input className="input font-mono" value={form.sku || ''} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="VD: LOC-NHOT-TOY" />
        </Field>
        <Field label="Mã vạch (Barcode trên vỏ hộp)">
          <input className="input font-mono" value={form.barcode || ''} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="Quét hoặc gõ mã vạch..." />
        </Field>
        <Field label="Tên phụ tùng / Vật tư (*)" className="col-span-2">
          <input autoFocus className="input" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="VD: Dầu nhớt Castrol Magnatec 5W-30" />
        </Field>
        <Field label="Nhóm hàng">
          <input
            list="part-cat-list"
            className="input"
            value={form.category || ''}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
          <datalist id="part-cat-list">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Vị trí kệ kho">
          <input className="input" value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="VD: Kệ A1 - Tầng 2" />
        </Field>

        <div className="col-span-2 rounded-lg border border-blue-100 bg-blue-50/40 p-3 grid grid-cols-3 gap-3">
          <Field label="ĐVT Tồn / Xuất lẻ (*)" hint="VD: Lít, Cái, Bộ, Lon">
            <input className="input" value={form.unit || ''} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </Field>
          <Field label="ĐVT Nhập chẵn (Nếu có)" hint="VD: Phuy, Thùng, Hộp">
            <input className="input" value={form.purchase_unit || ''} onChange={(e) => setForm({ ...form, purchase_unit: e.target.value })} placeholder="Để trống nếu không quy đổi" />
          </Field>
          <Field label="Hệ số quy đổi" hint={form.purchase_unit ? `1 ${form.purchase_unit} = ${form.conversion_rate || 1} ${form.unit}` : 'Mặc định = 1'}>
            <NumberInput value={form.conversion_rate ?? 1} onChange={(v) => setForm({ ...form, conversion_rate: v || 1 })} />
          </Field>
        </div>

        <Field label={`Giá vốn / Giá nhập (theo ${form.unit || 'ĐVT'})`}>
          <NumberInput value={form.cost_price || 0} onChange={(v) => setForm({ ...form, cost_price: v })} />
        </Field>
        <Field label={`Giá bán đề xuất (theo ${form.unit || 'ĐVT'})`}>
          <NumberInput value={form.sell_price || 0} onChange={(v) => setForm({ ...form, sell_price: v })} />
        </Field>
        <Field label="Thuế VAT ghi nhớ (Mặc định 8%)">
          <div className="pt-1">
            <VatPicker compact={false} value={form.vat_rate ?? 8} onChange={(v) => setForm({ ...form, vat_rate: v })} />
          </div>
        </Field>
        <Field label="Định mức tồn tối thiểu (Cảnh báo)">
          <NumberInput value={form.min_stock || 0} onChange={(v) => setForm({ ...form, min_stock: v })} />
        </Field>
        {!form.id && (
          <Field label={`Số lượng tồn kho đầu kỳ (${form.unit || 'ĐVT'})`} className="col-span-2">
            <NumberInput value={form.opening_qty || 0} onChange={(v) => setForm({ ...form, opening_qty: v })} />
          </Field>
        )}
        <Field label="Dòng xe tương thích" className="col-span-2">
          <input className="input" value={form.compatible_models || ''} onChange={(e) => setForm({ ...form, compatible_models: e.target.value })} placeholder="VD: Toyota Vios, Innova, Altis 2018-2024" />
        </Field>
      </div>
    </Modal>
  );
}

function StockCardModal({ partId, onClose }: { partId: number; onClose: () => void }) {
  const [card, setCard] = useState<any>(null);
  useEffect(() => {
    api('getStockCard', partId).then(setCard);
  }, [partId]);

  if (!card) return null;
  return (
    <Modal title={`Thẻ kho chi tiết: ${card.part?.sku} — ${card.part?.name}`} onClose={onClose} width="max-w-4xl">
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap gap-4 rounded-lg bg-slate-100 p-3 text-sm">
          <div>
            Tồn trên kệ hiện tại: <b className="text-blue-700">{formatNumber(card.part?.stock_qty, 2)} {card.part?.unit}</b>
          </div>
          <div>
            Đang tạm xuất trên xe đang sửa: <b className="text-amber-700">{formatNumber(card.part?.on_ro_qty, 2)} {card.part?.unit}</b>
          </div>
          <div>
            Giá vốn bình quân: <b>{formatCurrency(card.part?.cost_price)}</b>
          </div>
        </div>
        <div className="max-h-96 overflow-auto rounded border">
          <table className="table-base">
            <thead>
              <tr>
                <th className="w-28">Ngày</th>
                <th className="w-32">Chứng từ</th>
                <th className="w-40">Nghiệp vụ</th>
                <th>Diễn giải</th>
                <th className="w-24 text-right">Biến động</th>
                <th className="w-28 text-right">Giá vốn</th>
                <th className="w-24 text-right">Tồn sau GD</th>
              </tr>
            </thead>
            <tbody>
              {card.moves.map((m: any) => (
                <tr key={m.id}>
                  <td>{formatDateVN(m.move_date)}</td>
                  <td className="font-mono text-xs font-semibold">{m.ref_code}</td>
                  <td className="text-xs">{TX_TYPE_LABELS[m.ref_type] || m.ref_type}</td>
                  <td className="text-xs text-slate-600">{m.note}</td>
                  <td className={`text-right font-semibold ${m.qty_change >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {m.qty_change > 0 ? '+' : ''}
                    {formatNumber(m.qty_change, 2)}
                  </td>
                  <td className="text-right">{formatCurrency(m.unit_cost)}</td>
                  <td className="text-right font-bold">{formatNumber(m.running_balance, 2)}</td>
                </tr>
              ))}
              {!card.moves.length && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    Chưa có lịch sử xuất nhập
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
// Stock Transaction Modal (4 fast bulk entry methods + unit conversion + smart VAT)
// ============================================================

function StockTransactionModal({
  initial,
  parts,
  suppliers,
  activeRos,
  vatMemory,
  profile,
  onClose,
  onSaved,
  onSupplierCreated
}: {
  initial: any;
  parts: InventoryItem[];
  suppliers: Supplier[];
  activeRos: RepairOrder[];
  vatMemory: Record<string, { vat_rate: number; last_price: number }>;
  profile: GarageProfile;
  onClose: () => void;
  onSaved: (id: number, shouldPrint: boolean) => void;
  onSupplierCreated: () => Promise<void>;
}) {
  const { notify } = useToast();
  const xmlInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<any>({
    ...initial,
    items: initial.items?.length ? initial.items : []
  });
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showMultiPicker, setShowMultiPicker] = useState(false);
  const [barcodeText, setBarcodeText] = useState('');
  const [savedMappings, setSavedMappings] = useState<Record<string, ColumnMapping>>({});

  useEffect(() => {
    api<any>('getSetting', 'supplier_excel_mappings', {}).then((m) => setSavedMappings(m || {}));
  }, []);

  const isImport = form.tx_type === 'import_supplier' || form.tx_type === 'import_direct_ro';
  const defaultVat = profile.defaultVatRate ?? 8;

  const partOptions = useMemo(
    () =>
      parts.map((p) => ({
        value: p.id,
        label: p.name,
        sub: `${p.sku} • Tồn: ${formatNumber(p.stock_qty, 2)} ${p.unit}${
          p.purchase_unit && p.conversion_rate > 1 ? ` (1 ${p.purchase_unit} = ${p.conversion_rate} ${p.unit})` : ''
        }`,
        right: `${formatCurrency(p.last_purchase_price || p.cost_price)} • VAT ${p.vat_rate}%`,
        data: p
      })),
    [parts]
  );

  const matchPart = (sku: string, name: string): InventoryItem | undefined => {
    if (sku) {
      const bySku = parts.find((p) => p.sku.toLowerCase() === sku.trim().toLowerCase());
      if (bySku) return bySku;
    }
    if (name) {
      return parts.find((p) => normalizeItemName(p.name) === normalizeItemName(name));
    }
    return undefined;
  };

  const resolveVatForLine = (part: InventoryItem | undefined, name: string, incomingVat?: number) => {
    if (part) return part.vat_rate;
    const mem = vatMemory[normalizeItemName(name)];
    if (mem) return mem.vat_rate;
    return incomingVat ?? defaultVat;
  };

  const appendParsedLines = (lines: ParsedImportLine[], trustIncomingVat = false) => {
    const newRows: StockTransactionItem[] = lines.map((l) => {
      const matched = matchPart(l.part_sku, l.part_name);
      const usePurchaseUnit =
        matched &&
        matched.purchase_unit &&
        matched.conversion_rate > 1 &&
        l.input_unit.toLowerCase() === matched.purchase_unit.toLowerCase();
      const rate = usePurchaseUnit ? matched!.conversion_rate : 1;
      const vat = trustIncomingVat ? l.vat_rate : resolveVatForLine(matched, l.part_name, l.vat_rate);
      return {
        part_id: matched?.id || null,
        part_sku: matched?.sku || l.part_sku || '',
        part_name: matched?.name || l.part_name,
        base_unit: matched?.unit || l.input_unit || 'Cái',
        input_unit: usePurchaseUnit ? matched!.purchase_unit : matched?.unit || l.input_unit || 'Cái',
        conversion_rate: rate,
        input_qty: l.input_qty || 1,
        base_qty: (l.input_qty || 1) * rate,
        unit_price: l.unit_price || (matched ? (matched.last_purchase_price || matched.cost_price) * rate : 0),
        vat_rate: vat,
        line_before_tax: 0,
        line_vat: 0,
        line_total: 0,
        new_sell_price: l.sell_price || matched?.sell_price || 0,
        category: l.category || matched?.category || 'Phụ tùng chung'
      };
    });
    setForm((f: any) => ({ ...f, items: [...f.items, ...newRows] }));
  };

  const handleXmlUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseVietnameseInvoiceXml(text);
      let supplierId = form.supplier_id;
      if (parsed.supplierName || parsed.supplierTaxCode) {
        supplierId = await api<number>(
          'findOrCreateSupplierByTax',
          parsed.supplierName,
          parsed.supplierTaxCode,
          parsed.supplierAddress
        );
        await onSupplierCreated();
      }
      setForm((f: any) => ({
        ...f,
        supplier_id: supplierId,
        supplier_invoice_no: parsed.invoiceNo || f.supplier_invoice_no,
        tx_date: parsed.invoiceDate || f.tx_date
      }));
      appendParsedLines(parsed.items, true);
      notify(`Đã đọc Hóa đơn điện tử ${parsed.invoiceNo}: ${parsed.items.length} mặt hàng từ "${parsed.supplierName}"!`);
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleBarcodeScan = (code: string) => {
    const c = code.trim();
    if (!c) return;
    const p = parts.find((x) => x.barcode === c || x.sku.toLowerCase() === c.toLowerCase());
    if (!p) {
      notify(`Không tìm thấy mã vạch / mã phụ tùng "${c}" trong danh mục`, 'error');
      return;
    }
    setForm((f: any) => {
      const idx = f.items.findIndex((it: any) => it.part_id === p.id);
      if (idx >= 0) {
        const next = [...f.items];
        next[idx] = { ...next[idx], input_qty: Number(next[idx].input_qty || 0) + 1 };
        return { ...f, items: next };
      }
      return {
        ...f,
        items: [
          ...f.items,
          {
            part_id: p.id,
            part_sku: p.sku,
            part_name: p.name,
            base_unit: p.unit,
            input_unit: p.unit,
            conversion_rate: 1,
            input_qty: 1,
            unit_price: p.last_purchase_price || p.cost_price,
            vat_rate: p.vat_rate ?? defaultVat,
            new_sell_price: p.sell_price
          }
        ]
      };
    });
    setBarcodeText('');
  };

  const addEmptyRow = () => {
    setForm((f: any) => ({
      ...f,
      items: [
        ...f.items,
        {
          part_id: null,
          part_sku: '',
          part_name: '',
          base_unit: 'Cái',
          input_unit: 'Cái',
          conversion_rate: 1,
          input_qty: 1,
          unit_price: 0,
          vat_rate: defaultVat,
          new_sell_price: 0
        }
      ]
    }));
  };

  const updateRow = (idx: number, patch: Partial<StockTransactionItem>) => {
    setForm((f: any) => {
      const next = [...f.items];
      next[idx] = { ...next[idx], ...patch };
      return { ...f, items: next };
    });
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let vat8 = 0;
    let vat10 = 0;
    let vatOther = 0;
    for (const it of form.items) {
      const before = Math.round(Number(it.input_qty || 0) * Number(it.unit_price || 0));
      const v = Math.round((before * Number(it.vat_rate ?? 8)) / 100);
      subtotal += before;
      if (Number(it.vat_rate) === 8) vat8 += v;
      else if (Number(it.vat_rate) === 10) vat10 += v;
      else vatOther += v;
    }
    const discount = Number(form.discount_amount || 0);
    const total = Math.max(0, subtotal + vat8 + vat10 + vatOther - discount);
    const paid = Math.min(total, Number(form.paid_amount || 0));
    return { subtotal, vat8, vat10, vatOther, total, paid, debt: total - paid };
  }, [form.items, form.discount_amount, form.paid_amount]);

  const handleSave = async (shouldPrint: boolean) => {
    try {
      const id = await api<number>('saveStockTransaction', form);
      notify('Đã lưu phiếu kho & cập nhật tồn kho + công nợ thành công!');
      onSaved(id, shouldPrint);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <Modal
      title={form.id ? `Sửa phiếu kho: ${form.code}` : 'Lập Phiếu Nhập / Xuất Kho Phụ Tùng'}
      onClose={onClose}
      width="max-w-6xl"
      fullHeight
      footer={
        <div className="flex w-full items-center justify-between">
          <div className="text-xs text-slate-500">
            Mẹo: Các mặt hàng mới chưa có trong kho sẽ được <b>tự động tạo mã mới</b> và <b>ghi nhớ mức thuế VAT</b> cho lần sau.
          </div>
          <div className="flex gap-2">
            <button className="btn-outline" onClick={onClose}>
              Đóng
            </button>
            <button className="btn-outline" onClick={() => handleSave(false)}>
              Lưu phiếu
            </button>
            <button className="btn-primary" onClick={() => handleSave(true)}>
              <Printer size={16} /> Lưu & In phiếu kho
            </button>
          </div>
        </div>
      }
    >
      <div className="p-5 space-y-4">
        {/* Header fields */}
        <div className="grid grid-cols-2 gap-3 rounded-lg border bg-slate-50 p-3.5 md:grid-cols-4">
          <Field label="Loại nghiệp vụ kho (*)">
            <select
              className="input font-semibold text-blue-700"
              disabled={!!form.id}
              value={form.tx_type}
              onChange={(e) => setForm({ ...form, tx_type: e.target.value })}
            >
              <option value="import_supplier">1. Nhập mua dự trữ từ Nhà cung cấp</option>
              <option value="import_direct_ro">2. Nhập "nóng" & Xuất thẳng vào Xe đang sửa</option>
              <option value="return_to_supplier">3. Xuất trả hàng lỗi / dư cho Nhà cung cấp</option>
              <option value="export_retail">4. Xuất bán lẻ / Xuất tiêu hao nội bộ</option>
            </select>
          </Field>

          {form.tx_type !== 'export_retail' && (
            <Field label="Nhà cung cấp (*)">
              <Combobox
                value={form.supplier_id}
                placeholder="Tìm hoặc gõ tên tạo nhanh NCC..."
                options={suppliers.map((s) => ({
                  value: s.id,
                  label: s.name,
                  sub: `${s.code} ${s.phone ? '• ' + s.phone : ''} ${s.tax_code ? '• MST ' + s.tax_code : ''}`
                }))}
                onChange={(val) => setForm({ ...form, supplier_id: val })}
                createLabel="Tạo nhanh NCC mới"
                onCreate={async (name) => {
                  const newId = await api<number>('saveSupplier', { name, supplier_type: 'parts' });
                  await onSupplierCreated();
                  setForm({ ...form, supplier_id: newId });
                  notify(`Đã tạo nhà cung cấp "${name}"`);
                }}
              />
            </Field>
          )}

          {form.tx_type === 'import_direct_ro' && (
            <Field label="Chọn Xe / Lệnh sửa chữa lắp thẳng (*)">
              <Combobox
                value={form.repair_order_id}
                placeholder="Chọn biển số xe đang sửa..."
                options={activeRos.map((r) => ({
                  value: r.id,
                  label: `${r.plate} — ${r.code}`,
                  sub: `${r.customer_name} • ${r.customer_request || ''}`
                }))}
                onChange={(val) => setForm({ ...form, repair_order_id: val })}
              />
            </Field>
          )}

          <Field label="Số hóa đơn / Phiếu giao đại lý">
            <input
              className="input"
              value={form.supplier_invoice_no || ''}
              onChange={(e) => setForm({ ...form, supplier_invoice_no: e.target.value })}
              placeholder="VD: HĐ 0012548"
            />
          </Field>

          <Field label="Ngày chứng từ">
            <input type="date" className="input" value={form.tx_date} onChange={(e) => setForm({ ...form, tx_date: e.target.value })} />
          </Field>
        </div>

        {/* Fast Bulk Entry Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase text-blue-800">Nhập nhanh hàng loạt:</span>
            <input ref={xmlInputRef} type="file" accept=".xml" className="hidden" onChange={handleXmlUpload} />
            <button type="button" className="btn-primary py-1 text-xs" onClick={() => xmlInputRef.current?.click()}>
              <FileCode2 size={14} /> 1. Đọc Hóa đơn điện tử (.xml)
            </button>
            <button type="button" className="btn-success py-1 text-xs" onClick={() => setShowBulkModal(true)}>
              <FileSpreadsheet size={14} /> 2. Tải Excel đại lý / Dán Ctrl+V
            </button>
            <button type="button" className="btn-outline py-1 text-xs" onClick={() => setShowMultiPicker(true)}>
              <CheckSquare size={14} /> 3. Tích chọn nhiều mã trong kho
            </button>
            <button type="button" className="btn-outline py-1 text-xs" onClick={addEmptyRow}>
              <Plus size={14} /> + Thêm dòng lẻ
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <Barcode size={16} className="text-slate-500" />
            <input
              className="input-sm w-48"
              placeholder="Quét mã vạch + Enter..."
              value={barcodeText}
              onChange={(e) => setBarcodeText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleBarcodeScan(barcodeText);
                }
              }}
            />
          </div>
        </div>

        {/* Items Table */}
        <div className="overflow-auto rounded-lg border">
          <table className="table-base">
            <thead>
              <tr>
                <th className="w-8">#</th>
                <th className="w-28">Mã PT</th>
                <th>Tên phụ tùng / Vật tư (Gõ tìm hoặc nhập tên mới)</th>
                <th className="w-28">ĐVT & Quy đổi</th>
                <th className="w-24 text-right">Số lượng</th>
                <th className="w-32 text-right">Đơn giá nhập</th>
                <th className="w-32 text-center">Thuế VAT</th>
                <th className="w-32 text-right">Thành tiền</th>
                {isImport && <th className="w-32 text-right">Giá bán lẻ</th>}
                <th className="w-9"></th>
              </tr>
            </thead>
            <tbody>
              {form.items.map((it: StockTransactionItem, idx: number) => {
                const matchedPart = it.part_id ? parts.find((p) => p.id === it.part_id) : undefined;
                const beforeTax = Math.round(Number(it.input_qty || 0) * Number(it.unit_price || 0));
                const baseUnitCost = Number(it.conversion_rate || 1) > 0 ? Number(it.unit_price || 0) / Number(it.conversion_rate || 1) : Number(it.unit_price || 0);
                const currentSell = Number(it.new_sell_price || matchedPart?.sell_price || 0);
                const priceWarn = isImport && baseUnitCost > 0 && currentSell > 0 && baseUnitCost >= currentSell * 0.92;

                return (
                  <tr key={idx}>
                    <td className="text-xs text-slate-400">{idx + 1}</td>
                    <td>
                      <input
                        className="input-sm font-mono text-xs"
                        placeholder="Tự sinh"
                        value={it.part_sku || ''}
                        onChange={(e) => updateRow(idx, { part_sku: e.target.value })}
                      />
                    </td>
                    <td>
                      <AutocompleteInput
                        value={it.part_name}
                        options={partOptions}
                        placeholder="Gõ tên phụ tùng để chọn hoặc tạo mới..."
                        onChange={(val) => {
                          const mem = vatMemory[normalizeItemName(val)];
                          updateRow(idx, {
                            part_id: null,
                            part_name: val,
                            ...(mem ? { vat_rate: mem.vat_rate } : {})
                          });
                        }}
                        onPick={(opt) => {
                          const p: InventoryItem = opt.data;
                          updateRow(idx, {
                            part_id: p.id,
                            part_sku: p.sku,
                            part_name: p.name,
                            base_unit: p.unit,
                            input_unit: p.unit,
                            conversion_rate: 1,
                            unit_price: p.last_purchase_price || p.cost_price,
                            vat_rate: p.vat_rate ?? defaultVat,
                            new_sell_price: p.sell_price
                          });
                        }}
                      />
                      {!it.part_id && it.part_name.trim() && (
                        <div className="mt-0.5 text-[11px] text-emerald-600">+ Mã mới sẽ tự động thêm vào danh mục kho</div>
                      )}
                    </td>
                    <td>
                      {matchedPart && matchedPart.purchase_unit && matchedPart.conversion_rate > 1 ? (
                        <select
                          className="input-sm text-xs font-medium"
                          value={it.conversion_rate > 1 ? 'pack' : 'base'}
                          onChange={(e) => {
                            const pack = e.target.value === 'pack';
                            const newRate = pack ? matchedPart.conversion_rate : 1;
                            const basePrice = matchedPart.last_purchase_price || matchedPart.cost_price;
                            updateRow(idx, {
                              input_unit: pack ? matchedPart.purchase_unit : matchedPart.unit,
                              conversion_rate: newRate,
                              unit_price: Math.round(basePrice * newRate)
                            });
                          }}
                        >
                          <option value="base">{matchedPart.unit} (x1)</option>
                          <option value="pack">
                            {matchedPart.purchase_unit} (={matchedPart.conversion_rate} {matchedPart.unit})
                          </option>
                        </select>
                      ) : (
                        <div className="flex items-center gap-1">
                          <input
                            className="input-sm w-16 text-xs"
                            value={it.input_unit || ''}
                            onChange={(e) => updateRow(idx, { input_unit: e.target.value })}
                          />
                        </div>
                      )}
                      {Number(it.conversion_rate) > 1 && (
                        <div className="text-[11px] text-blue-600">
                          = +{formatNumber(Number(it.input_qty || 0) * Number(it.conversion_rate), 2)} {it.base_unit || matchedPart?.unit}
                        </div>
                      )}
                    </td>
                    <td>
                      <NumberInput
                        className="input-sm text-right font-semibold"
                        decimals={3}
                        value={it.input_qty}
                        onChange={(v) => updateRow(idx, { input_qty: v })}
                      />
                    </td>
                    <td>
                      <NumberInput
                        className="input-sm text-right"
                        value={it.unit_price}
                        onChange={(v) => updateRow(idx, { unit_price: v })}
                      />
                    </td>
                    <td className="text-center">
                      <VatPicker value={it.vat_rate ?? defaultVat} onChange={(v) => updateRow(idx, { vat_rate: v })} />
                    </td>
                    <td className="text-right font-semibold">{formatCurrency(beforeTax)}</td>
                    {isImport && (
                      <td>
                        <NumberInput
                          className={`input-sm text-right ${priceWarn ? 'border-rose-400 bg-rose-50 text-rose-700 font-semibold' : ''}`}
                          value={it.new_sell_price || 0}
                          placeholder={matchedPart ? formatNumber(matchedPart.sell_price) : 'Tự tính'}
                          onChange={(v) => updateRow(idx, { new_sell_price: v })}
                        />
                        {priceWarn && <div className="text-[10px] text-rose-600">Sát/vượt giá bán!</div>}
                      </td>
                    )}
                    <td className="text-center">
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
                  <td colSpan={isImport ? 10 : 9} className="py-10 text-center text-slate-400">
                    Chưa có phụ tùng nào. Hãy dùng thanh công cụ <b>Đọc Hóa đơn .xml</b>, <b>Tải Excel / Dán Ctrl+V</b>, <b>Tích chọn kho</b> hoặc bấm <b>+ Thêm dòng lẻ</b>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Totals & Supplier Payment */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <Field label="Ghi chú phiếu kho">
              <textarea
                rows={3}
                className="input"
                value={form.notes || ''}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Ghi chú người giao hàng, biển số xe tải, điều kiện thanh toán..."
              />
            </Field>
          </div>
          <div className="rounded-lg border bg-slate-50 p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Cộng tiền hàng trước thuế:</span>
              <span className="font-semibold">{formatCurrency(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Thuế GTGT 8%:</span>
              <span className="font-medium text-blue-700">{formatCurrency(totals.vat8)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Thuế GTGT 10%:</span>
              <span className="font-medium text-orange-600">{formatCurrency(totals.vat10)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Chiết khấu hóa đơn (VNĐ):</span>
              <div className="w-36">
                <NumberInput
                  className="input-sm text-right"
                  value={form.discount_amount || 0}
                  onChange={(v) => setForm({ ...form, discount_amount: v })}
                />
              </div>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-bold text-slate-900">
              <span>TỔNG CỘNG CÓ THUẾ:</span>
              <span className="text-blue-700">{formatCurrency(totals.total)}</span>
            </div>

            {isImport && (
              <div className="border-t pt-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-slate-700">Thanh toán ngay cho NCC:</span>
                    <button
                      type="button"
                      className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-200"
                      onClick={() => setForm({ ...form, paid_amount: totals.total })}
                    >
                      Trả đủ 100%
                    </button>
                    <button
                      type="button"
                      className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-300"
                      onClick={() => setForm({ ...form, paid_amount: 0 })}
                    >
                      Nợ 100%
                    </button>
                  </div>
                  <div className="w-36">
                    <NumberInput
                      className="input-sm text-right font-semibold text-emerald-700"
                      value={form.paid_amount || 0}
                      onChange={(v) => setForm({ ...form, paid_amount: v })}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span>Hình thức thanh toán:</span>
                  <select
                    className="input-sm w-36"
                    value={form.payment_method || 'Chuyển khoản'}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                  >
                    <option value="Chuyển khoản">Chuyển khoản</option>
                    <option value="Tiền mặt">Tiền mặt</option>
                  </select>
                </div>
                <div className="flex justify-between font-semibold text-rose-600">
                  <span>Tự động ghi vào Công nợ NCC:</span>
                  <span>{formatCurrency(totals.debt)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {showBulkModal && (
        <BulkImportModal
          defaultVat={defaultVat}
          savedMapping={form.supplier_id ? savedMappings[String(form.supplier_id)] : null}
          onSaveMapping={async (m) => {
            if (!form.supplier_id) return;
            const next = { ...savedMappings, [String(form.supplier_id)]: m };
            setSavedMappings(next);
            await api('setSetting', 'supplier_excel_mappings', next);
          }}
          onImport={(lines) => appendParsedLines(lines, false)}
          onClose={() => setShowBulkModal(false)}
        />
      )}

      {showMultiPicker && (
        <MultiPartPickerModal
          parts={parts}
          onClose={() => setShowMultiPicker(false)}
          onPick={(selected) => {
            const added: StockTransactionItem[] = selected.map((p) => ({
              part_id: p.id,
              part_sku: p.sku,
              part_name: p.name,
              base_unit: p.unit,
              input_unit: p.unit,
              conversion_rate: 1,
              input_qty: 1,
              base_qty: 1,
              unit_price: p.last_purchase_price || p.cost_price,
              vat_rate: p.vat_rate ?? defaultVat,
              line_before_tax: 0,
              line_vat: 0,
              line_total: 0,
              new_sell_price: p.sell_price
            }));
            setForm((f: any) => ({ ...f, items: [...f.items, ...added] }));
          }}
        />
      )}
    </Modal>
  );
}

// ============================================================
// Stocktaking / Audit Detail Component
// ============================================================

function NewAuditModal({
  categories,
  onClose,
  onCreated
}: {
  categories: string[];
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const { notify } = useToast();
  const [scope, setScope] = useState('');
  const [auditor, setAuditor] = useState('Thủ kho');
  const [notes, setNotes] = useState('');

  const handleCreate = async () => {
    try {
      const id = await api<number>('createStockAudit', {
        audit_date: todayISO(),
        scope_category: scope,
        auditor_name: auditor,
        notes
      });
      notify('Đã khởi tạo bảng kiểm kê kho!');
      onCreated(id);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <Modal
      title="Khởi tạo Đợt Kiểm Kê Kho Phụ Tùng"
      onClose={onClose}
      width="max-w-lg"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Hủy
          </button>
          <button className="btn-primary" onClick={handleCreate}>
            Bắt đầu kiểm kê
          </button>
        </>
      }
    >
      <div className="p-5 space-y-3">
        <Field label="Phạm vi kiểm kê (Không cần đóng cửa cả xưởng)">
          <select className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">Toàn bộ kho phụ tùng</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                Chỉ kiểm nhóm: {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Người phụ trách kiểm đếm">
          <input className="input" value={auditor} onChange={(e) => setAuditor(e.target.value)} />
        </Field>
        <Field label="Ghi chú đợt kiểm kê">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="VD: Kiểm kê định kỳ cuối tháng" />
        </Field>
      </div>
    </Modal>
  );
}

function AuditDetailView({
  audit,
  profile,
  template,
  onBack,
  onPreview,
  onReload
}: {
  audit: StockAudit;
  profile: GarageProfile;
  template: PrintTemplateConfig;
  onBack: () => void;
  onPreview: (p: any) => void;
  onReload: () => Promise<void>;
}) {
  const { notify } = useToast();
  const confirm = useConfirm();
  const excelRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<any[]>(audit.items || []);
  const [search, setSearch] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [hideSystemOnPrint, setHideSystemOnPrint] = useState(true);
  const [barcode, setBarcode] = useState('');
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');

  useEffect(() => {
    setItems(audit.items || []);
  }, [audit]);

  const isBalanced = audit.status === 'balanced';

  const updateItem = (idx: number, actualVal: number | null, reason?: string) => {
    setItems((prev) => {
      const next = [...prev];
      const row = { ...next[idx] };
      row.actual_qty = actualVal;
      if (reason !== undefined) row.reason = reason;
      row.diff_qty = actualVal === null ? 0 : Math.round((actualVal - row.system_qty) * 100) / 100;
      row.diff_value = Math.round(row.diff_qty * row.cost_price);
      next[idx] = row;
      return next;
    });
  };

  const fillMatchedEqual = () => {
    setItems((prev) =>
      prev.map((r) =>
        r.actual_qty === null ? { ...r, actual_qty: r.system_qty, diff_qty: 0, diff_value: 0 } : r
      )
    );
    notify('Đã điền khớp số tồn sổ sách cho các mã chưa nhập');
  };

  const handleSaveDraft = async () => {
    await api('saveStockAuditCounts', audit.id, items, { auditor_name: audit.auditor_name, notes: audit.notes });
    notify('Đã lưu tạm số liệu kiểm đếm!');
    await onReload();
  };

  const handleBalance = async () => {
    await api('saveStockAuditCounts', audit.id, items, { auditor_name: audit.auditor_name, notes: audit.notes });
    const diffCount = items.filter((i) => i.actual_qty !== null && Math.abs(i.diff_qty) > 0.0001).length;
    const ok = await confirm({
      title: 'Duyệt & Cân bằng kho phụ tùng',
      message: `Xác nhận cân bằng tồn kho theo kết quả kiểm đếm (${diffCount} mã có chênh lệch)? Hệ thống sẽ tự động cập nhật tồn kho về đúng thực tế và ghi vết vào Thẻ kho.`
    });
    if (!ok) return;
    try {
      await api('balanceStockAudit', audit.id);
      notify('Đã duyệt & cân bằng tồn kho thành công!');
      await onReload();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const exportCountExcel = async () => {
    await saveExcelWorkbook(`BangDemKiemKe_${audit.code}.xlsx`, [
      {
        name: 'KiemKe',
        colWidths: [15, 36, 14, 10, 14, 14, 15, 25],
        rows: [
          [
            'Mã hàng',
            'Tên phụ tùng',
            'Vị trí kệ',
            'ĐVT',
            hideSystemOnPrint ? 'Tồn sổ (Đã ẩn)' : 'Tồn sổ sách',
            'Đang trên xe',
            'Thực tế đếm',
            'Lý do lệch'
          ],
          ...items.map((i) => [
            i.part_sku,
            i.part_name,
            i.location || '',
            i.unit,
            hideSystemOnPrint ? '' : i.system_qty,
            i.on_ro_qty || 0,
            i.actual_qty ?? '',
            i.reason || ''
          ])
        ]
      }
    ]);
  };

  const applyImportedCounts = (lines: ParsedImportLine[]) => {
    let matched = 0;
    setItems((prev) =>
      prev.map((row) => {
        const hit = lines.find(
          (l) =>
            (l.part_sku && l.part_sku.toLowerCase() === row.part_sku.toLowerCase()) ||
            normalizeItemName(l.part_name) === normalizeItemName(row.part_name)
        );
        if (!hit) return row;
        matched++;
        const actual = Number(hit.input_qty || 0);
        const diff = Math.round((actual - row.system_qty) * 100) / 100;
        return {
          ...row,
          actual_qty: actual,
          diff_qty: diff,
          diff_value: Math.round(diff * row.cost_price),
          reason: hit.reason || row.reason
        };
      })
    );
    notify(`Đã khớp số lượng thực đếm cho ${matched} mã phụ tùng!`);
  };

  const handleUploadCountExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const res = readSpreadsheetRows(buf);
      const map = autoDetectColumnMapping(res.headers);
      const lines = applyColumnMapping(res.rows, map, 8);
      applyImportedCounts(lines);
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleBarcodeCount = (code: string) => {
    const c = code.trim();
    if (!c) return;
    const idx = items.findIndex((i) => i.barcode === c || i.part_sku.toLowerCase() === c.toLowerCase());
    if (idx < 0) {
      notify(`Mã "${c}" không có trong đợt kiểm kê này`, 'error');
      return;
    }
    const cur = Number(items[idx].actual_qty || 0);
    updateItem(idx, cur + 1);
    setBarcode('');
  };

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (onlyDiff && !(item.actual_qty !== null && Math.abs(item.diff_qty) > 0.0001)) return false;
        if (!q) return true;
        return (item.part_sku + ' ' + item.part_name + ' ' + (item.location || '')).toLowerCase().includes(q);
      });
  }, [items, search, onlyDiff]);

  const summary = useMemo(() => {
    let plus = 0;
    let minus = 0;
    let diffCount = 0;
    for (const i of items) {
      if (i.actual_qty !== null && Math.abs(i.diff_qty) > 0.0001) {
        diffCount++;
        if (i.diff_value > 0) plus += i.diff_value;
        else minus += i.diff_value;
      }
    }
    return { plus, minus, net: plus + minus, diffCount };
  }, [items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3">
        <div className="flex items-center gap-3">
          <button className="btn-outline" onClick={onBack}>
            ← Quay lại danh sách
          </button>
          <div>
            <div className="font-bold text-slate-800">
              Phiếu kiểm kê {audit.code} — {audit.scope_category || 'Toàn bộ kho'}
            </div>
            <div className="text-xs text-slate-500">
              Ngày: {formatDateVN(audit.audit_date)} • Lệch {summary.diffCount} mã • Thừa:{' '}
              <b className="text-emerald-600">{formatCurrency(summary.plus)}</b> • Thiếu:{' '}
              <b className="text-rose-600">{formatCurrency(summary.minus)}</b>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1 text-xs text-slate-600">
            <input type="checkbox" checked={hideSystemOnPrint} onChange={(e) => setHideSystemOnPrint(e.target.checked)} />
            Ẩn số tồn khi in phiếu đếm
          </label>
          <button
            className="btn-outline text-xs"
            onClick={() => {
              const built = buildDocument('stock_audit', { ...audit, items }, profile, template, {
                countSheet: true,
                hideSystem: hideSystemOnPrint
              });
              onPreview({
                title: 'Phiếu đi đếm thực tế tại kệ',
                html: built.html,
                fileName: built.fileName,
                onExportExcel: exportCountExcel
              });
            }}
          >
            <Printer size={14} /> In / Xuất Excel Bảng đi đếm
          </button>

          {!isBalanced && (
            <>
              <input ref={excelRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleUploadCountExcel} />
              <button className="btn-outline text-xs" onClick={() => excelRef.current?.click()}>
                <FileSpreadsheet size={14} /> Tải Excel kết quả đếm lên
              </button>
              <button className="btn-outline text-xs" onClick={() => setShowPasteModal(true)}>
                Dán Ctrl+V số đếm
              </button>
              <button className="btn-outline text-xs" onClick={fillMatchedEqual}>
                Điền khớp mã còn trống
              </button>
              <button className="btn-outline text-xs" onClick={handleSaveDraft}>
                Lưu tạm
              </button>
              <button className="btn-success text-xs" onClick={handleBalance}>
                <CheckCircle2 size={15} /> Duyệt & Cân bằng kho
              </button>
            </>
          )}

          <button
            className="btn-primary text-xs"
            onClick={() => {
              const built = buildDocument('stock_audit', { ...audit, items }, profile, template);
              onPreview({
                title: `Biên bản Kiểm kê kho ${audit.code}`,
                html: built.html,
                fileName: built.fileName,
                onExportExcel: exportCountExcel
              });
            }}
          >
            <Printer size={14} /> In Biên bản Kiểm kê
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SearchBox value={search} onChange={setSearch} placeholder="Tìm mã hàng, tên phụ tùng, vị trí kệ..." className="w-80" />
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-white px-3 py-1.5 text-xs font-semibold">
            <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
            <span className="text-rose-600">Chỉ hiện mã bị lệch ({summary.diffCount})</span>
          </label>
        </div>
        {!isBalanced && (
          <div className="flex items-center gap-1.5">
            <Barcode size={16} className="text-slate-500" />
            <input
              className="input-sm w-56"
              placeholder="Quét mã vạch đếm +1 (Enter)..."
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleBarcodeCount(barcode);
                }
              }}
            />
          </div>
        )}
      </div>

      <div className="card overflow-hidden">
        <table className="table-base">
          <thead>
            <tr>
              <th className="w-28">Mã PT</th>
              <th>Tên phụ tùng</th>
              <th className="w-24">Kệ</th>
              <th className="w-16">ĐVT</th>
              <th className="w-24 text-right">Tồn sổ sách</th>
              <th className="w-24 text-right">Đang trên xe</th>
              <th className="w-28 text-right">Thực tế trên kệ</th>
              <th className="w-24 text-right">Chênh lệch</th>
              <th className="w-32 text-right">Giá trị lệch</th>
              <th className="w-56">Nguyên nhân / Lý do</th>
            </tr>
          </thead>
          <tbody>
            {visibleItems.map(({ item, idx }, vIdx) => (
              <tr key={item.id} className={item.diff_qty < 0 ? 'bg-rose-50/40' : item.diff_qty > 0 ? 'bg-emerald-50/40' : ''}>
                <td className="font-mono text-xs font-semibold">{item.part_sku}</td>
                <td className="font-medium">{item.part_name}</td>
                <td className="text-xs text-slate-500">{item.location}</td>
                <td>{item.unit}</td>
                <td className="text-right font-semibold">{formatNumber(item.system_qty, 2)}</td>
                <td className="text-right text-xs font-medium text-amber-600">
                  {item.on_ro_qty ? formatNumber(item.on_ro_qty, 2) : '-'}
                </td>
                <td>
                  <input
                    id={`audit-input-${vIdx}`}
                    disabled={isBalanced}
                    className="input-sm text-right font-bold"
                    placeholder="Nhập đếm..."
                    value={item.actual_qty === null || item.actual_qty === undefined ? '' : item.actual_qty}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      updateItem(idx, val === '' ? null : Number(val.replace(',', '.')) || 0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const nextEl = document.getElementById(`audit-input-${vIdx + 1}`) as HTMLInputElement | null;
                        nextEl?.focus();
                        nextEl?.select();
                      }
                    }}
                  />
                </td>
                <td
                  className={`text-right font-bold ${
                    item.diff_qty < 0 ? 'text-rose-600' : item.diff_qty > 0 ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  {item.actual_qty === null ? '-' : (item.diff_qty > 0 ? '+' : '') + formatNumber(item.diff_qty, 2)}
                </td>
                <td
                  className={`text-right font-semibold ${
                    item.diff_value < 0 ? 'text-rose-600' : item.diff_value > 0 ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  {item.actual_qty === null || !item.diff_value ? '-' : formatCurrency(item.diff_value)}
                </td>
                <td>
                  <input
                    disabled={isBalanced}
                    className="input-sm text-xs"
                    placeholder="Ghi lý do nếu lệch..."
                    value={item.reason || ''}
                    onChange={(e) => updateItem(idx, item.actual_qty, e.target.value)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showPasteModal && (
        <Modal
          title="Dán nhanh số lượng thực đếm từ Excel (Ctrl + V)"
          onClose={() => setShowPasteModal(false)}
          width="max-w-xl"
          footer={
            <>
              <button className="btn-outline" onClick={() => setShowPasteModal(false)}>
                Hủy
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  const lines = parsePastedClipboardText(pasteText, 8);
                  applyImportedCounts(lines);
                  setShowPasteModal(false);
                  setPasteText('');
                }}
              >
                Áp dụng số đếm
              </button>
            </>
          }
        >
          <div className="p-4 space-y-2">
            <div className="text-xs text-slate-600">
              Copy 2 cột <b>Mã phụ tùng (hoặc Tên phụ tùng)</b> và <b>Số lượng thực tế</b> từ Excel rồi dán vào đây:
            </div>
            <textarea
              autoFocus
              rows={8}
              className="input font-mono text-xs"
              placeholder={'LOC-NHOT-TOY\t28\nNHOT-5W30\t189.5'}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
