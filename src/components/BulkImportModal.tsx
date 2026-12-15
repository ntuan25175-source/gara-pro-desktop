import React, { useMemo, useState } from 'react';
import { ClipboardPaste, FileSpreadsheet, Download, CheckSquare } from 'lucide-react';
import { Modal, Field, SearchBox, useToast } from './ui';
import {
  ParsedImportLine,
  ColumnMapping,
  readSpreadsheetRows,
  autoDetectColumnMapping,
  applyColumnMapping,
  parsePastedClipboardText
} from '../utils/importers';
import { downloadSamplePurchaseExcel } from '../utils/excel';
import { formatCurrency, formatNumber } from '../utils/format';
import { InventoryItem } from '../types';

export function BulkImportModal({
  title = 'Nhập nhanh hàng loạt từ Excel / Copy-Paste',
  defaultVat = 8,
  savedMapping,
  onSaveMapping,
  onImport,
  onClose
}: {
  title?: string;
  defaultVat?: number;
  savedMapping?: ColumnMapping | null;
  onSaveMapping?: (m: ColumnMapping) => void;
  onImport: (lines: ParsedImportLine[]) => void;
  onClose: () => void;
}) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'paste' | 'excel'>('excel');
  const [pasteText, setPasteText] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<any[][]>([]);
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<ColumnMapping>({
    skuCol: -1,
    nameCol: 0,
    unitCol: -1,
    qtyCol: 1,
    priceCol: 2,
    vatCol: -1,
    sellPriceCol: -1,
    categoryCol: -1,
    locationCol: -1,
    reasonCol: -1
  });

  const parsedLines = useMemo(() => {
    if (tab === 'paste') return parsePastedClipboardText(pasteText, defaultVat);
    if (!rawRows.length) return [];
    return applyColumnMapping(rawRows, mapping, defaultVat);
  }, [tab, pasteText, rawRows, mapping, defaultVat]);

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const res = readSpreadsheetRows(buf);
      setFileName(file.name);
      setHeaders(res.headers);
      setRawRows(res.rows);
      const detected = autoDetectColumnMapping(res.headers);
      if (savedMapping && savedMapping.nameCol < res.headers.length) {
        setMapping({ ...detected, ...savedMapping });
      } else {
        setMapping(detected);
      }
    } catch (err: any) {
      notify('Không đọc được file Excel: ' + err.message, 'error');
    }
  };

  const colSelect = (key: keyof ColumnMapping, label: string) => (
    <Field label={label}>
      <select
        className="input-sm"
        value={mapping[key]}
        onChange={(e) => setMapping((m) => ({ ...m, [key]: Number(e.target.value) }))}
      >
        <option value={-1}>-- Bỏ qua --</option>
        {headers.map((h, idx) => (
          <option key={idx} value={idx}>
            Cột {idx + 1}: {h}
          </option>
        ))}
      </select>
    </Field>
  );

  const handleConfirm = () => {
    if (!parsedLines.length) {
      notify('Chưa có dòng dữ liệu nào hợp lệ để đưa vào phiếu', 'error');
      return;
    }
    if (tab === 'excel' && onSaveMapping) {
      onSaveMapping(mapping);
    }
    onImport(parsedLines);
    onClose();
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      width="max-w-5xl"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Đóng
          </button>
          <button className="btn-primary" disabled={!parsedLines.length} onClick={handleConfirm}>
            Đưa {parsedLines.length} dòng vào phiếu
          </button>
        </>
      }
    >
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b">
          <div className="flex gap-2">
            <button className={`tab ${tab === 'excel' ? 'tab-active' : ''}`} onClick={() => setTab('excel')}>
              <span className="inline-flex items-center gap-1.5">
                <FileSpreadsheet size={16} /> 1. Tải file Excel / CSV của Đại lý
              </span>
            </button>
            <button className={`tab ${tab === 'paste' ? 'tab-active' : ''}`} onClick={() => setTab('paste')}>
              <span className="inline-flex items-center gap-1.5">
                <ClipboardPaste size={16} /> 2. Copy - Paste trực tiếp (Ctrl + V)
              </span>
            </button>
          </div>
          <button className="btn-ghost text-xs text-blue-600" onClick={() => downloadSamplePurchaseExcel()}>
            <Download size={14} /> Tải file Excel mẫu chuẩn
          </button>
        </div>

        {tab === 'excel' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-dashed border-blue-200 bg-blue-50/40 p-4">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelFile}
                className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-blue-700"
              />
              <span className="text-xs text-slate-600">
                {fileName
                  ? `Đang đọc file: ${fileName} (${rawRows.length} dòng)`
                  : 'Chọn bất kỳ file Excel (.xlsx, .xls, .csv) bảng kê nào của đại lý phụ tùng — phần mềm tự nhận diện cột!'}
              </span>
            </div>

            {headers.length > 0 && (
              <div className="rounded-lg border bg-slate-50 p-3">
                <div className="mb-2 text-xs font-semibold text-slate-600">
                  Ghép cột thông minh (Phần mềm đã tự nhận diện, bạn có thể chỉnh lại nếu đại lý đặt tên cột khác):
                </div>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  {colSelect('skuCol', 'Cột Mã phụ tùng')}
                  {colSelect('nameCol', 'Cột Tên phụ tùng (*)')}
                  {colSelect('unitCol', 'Cột ĐVT')}
                  {colSelect('qtyCol', 'Cột Số lượng (*)')}
                  {colSelect('priceCol', 'Cột Đơn giá')}
                  {colSelect('vatCol', 'Cột Thuế VAT %')}
                  {colSelect('sellPriceCol', 'Cột Giá bán đề xuất')}
                  {colSelect('categoryCol', 'Cột Nhóm hàng')}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-xs text-slate-600">
              Mở file Excel hoặc bảng giá trên Zalo, bôi đen các dòng phụ tùng bấm <b>Ctrl + C</b> rồi click vào ô dưới bấm <b>Ctrl + V</b>.
              Hỗ trợ các cột: <i>[Mã hàng] - Tên phụ tùng - [ĐVT] - Số lượng - Đơn giá - [VAT%]</i> (có hoặc không có dòng tiêu đề đều được).
            </div>
            <textarea
              autoFocus
              rows={6}
              className="input font-mono text-xs"
              placeholder={'Ví dụ dán từ Excel:\nLOC-TOY-01\tLọc nhớt Toyota Vios\tCái\t20\t65000\t8\nNHOT-5W30\tDầu nhớt tổng hợp 5W-30\tLít\t40\t115000\t10'}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Xem trước dữ liệu nhận diện ({parsedLines.length} dòng):</span>
            <span>Mặc định mặt hàng chưa ghi thuế sẽ áp VAT {defaultVat}% (hoặc mức thuế đã ghi nhớ trong kho)</span>
          </div>
          <div className="max-h-64 overflow-auto rounded border">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-10">#</th>
                  <th className="w-28">Mã hàng</th>
                  <th>Tên phụ tùng / hạng mục</th>
                  <th className="w-16">ĐVT</th>
                  <th className="w-20 text-right">Số lượng</th>
                  <th className="w-28 text-right">Đơn giá</th>
                  <th className="w-16 text-center">VAT</th>
                </tr>
              </thead>
              <tbody>
                {parsedLines.slice(0, 100).map((l, idx) => (
                  <tr key={idx}>
                    <td className="text-slate-400">{idx + 1}</td>
                    <td className="font-mono text-xs">{l.part_sku || <span className="text-slate-400">Tự tạo</span>}</td>
                    <td className="font-medium">{l.part_name}</td>
                    <td>{l.input_unit}</td>
                    <td className="text-right font-semibold">{formatNumber(l.input_qty, 3)}</td>
                    <td className="text-right">{formatCurrency(l.unit_price)}</td>
                    <td className="text-center">{l.vat_rate}%</td>
                  </tr>
                ))}
                {!parsedLines.length && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Chưa có dữ liệu. Hãy chọn file Excel hoặc dán (Ctrl+V) bảng dữ liệu.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function MultiPartPickerModal({
  parts,
  onPick,
  onClose
}: {
  parts: InventoryItem[];
  onPick: (selected: InventoryItem[]) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const categories = useMemo(() => Array.from(new Set(parts.map((p) => p.category))).sort(), [parts]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parts.filter((p) => {
      if (category && p.category !== category) return false;
      if (!q) return true;
      return (p.name + ' ' + p.sku + ' ' + p.compatible_models).toLowerCase().includes(q);
    });
  }, [parts, search, category]);

  const toggle = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    const allChecked = filtered.length > 0 && filtered.every((p) => selectedIds.has(p.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const p of filtered) {
        if (allChecked) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });
  };

  return (
    <Modal
      title="Tích chọn nhanh nhiều phụ tùng từ kho"
      onClose={onClose}
      width="max-w-4xl"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Hủy
          </button>
          <button
            className="btn-primary"
            disabled={selectedIds.size === 0}
            onClick={() => {
              onPick(parts.filter((p) => selectedIds.has(p.id)));
              onClose();
            }}
          >
            <CheckSquare size={16} /> Đưa {selectedIds.size} phụ tùng đã chọn vào phiếu
          </button>
        </>
      }
    >
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={search} onChange={setSearch} placeholder="Tìm tên, mã phụ tùng, dòng xe..." className="flex-1" />
          <select className="input w-52" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Tất cả nhóm hàng</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button className="btn-outline text-xs" onClick={toggleAllVisible}>
            Chọn / Bỏ chọn danh sách lọc
          </button>
        </div>

        <div className="max-h-96 overflow-auto rounded border">
          <table className="table-base">
            <thead>
              <tr>
                <th className="w-10 text-center">Chọn</th>
                <th className="w-28">Mã PT</th>
                <th>Tên phụ tùng</th>
                <th className="w-20">ĐVT</th>
                <th className="w-24 text-right">Tồn kho</th>
                <th className="w-28 text-right">Giá nhập</th>
                <th className="w-28 text-right">Giá bán</th>
                <th className="w-16 text-center">VAT</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const checked = selectedIds.has(p.id);
                return (
                  <tr
                    key={p.id}
                    onClick={() => toggle(p.id)}
                    className={`cursor-pointer ${checked ? 'bg-blue-50' : ''}`}
                  >
                    <td className="text-center">
                      <input type="checkbox" checked={checked} onChange={() => undefined} />
                    </td>
                    <td className="font-mono text-xs font-semibold">{p.sku}</td>
                    <td>
                      <div className="font-medium">{p.name}</div>
                      {p.purchase_unit && p.conversion_rate > 1 && (
                        <div className="text-xs text-slate-400">
                          Quy đổi: 1 {p.purchase_unit} = {p.conversion_rate} {p.unit}
                        </div>
                      )}
                    </td>
                    <td>{p.unit}</td>
                    <td className={`text-right font-semibold ${p.stock_qty <= p.min_stock ? 'text-rose-600' : 'text-slate-700'}`}>
                      {formatNumber(p.stock_qty, 2)}
                    </td>
                    <td className="text-right text-slate-600">{formatCurrency(p.cost_price)}</td>
                    <td className="text-right font-medium text-blue-700">{formatCurrency(p.sell_price)}</td>
                    <td className="text-center">{p.vat_rate}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
