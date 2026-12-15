import React, { useEffect, useMemo, useState } from 'react';
import { Wallet, Printer, FileSpreadsheet, Plus, Trash2, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { api } from '../api';
import {
  Customer,
  DebtStatement,
  GarageProfile,
  PaymentVoucher,
  PrintDocType,
  PrintTemplateConfig,
  Supplier
} from '../types';
import {
  Combobox,
  DateRange,
  EmptyState,
  Field,
  Modal,
  NumberInput,
  PageHeader,
  SearchBox,
  StatCard,
  useConfirm,
  useToast
} from '../components/ui';
import { PrintPreviewModal } from '../components/PrintPreviewModal';
import { firstDayOfMonthISO, formatCurrency, formatDateVN, todayISO } from '../utils/format';
import { buildDocument, buildReportHtml, esc } from '../utils/print';
import { saveExcelWorkbook } from '../utils/excel';

export function DebtPage({
  profile,
  templates
}: {
  profile: GarageProfile;
  templates: Record<PrintDocType, PrintTemplateConfig>;
}) {
  const { notify } = useToast();
  const confirm = useConfirm();

  const [tab, setTab] = useState<'customer' | 'supplier' | 'vouchers'>('customer');
  const [search, setSearch] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [vouchers, setVouchers] = useState<PaymentVoucher[]>([]);

  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 60);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(todayISO());

  const [selectedEntity, setSelectedEntity] = useState<{ type: 'customer' | 'supplier'; id: number } | null>(null);
  const [statement, setStatement] = useState<DebtStatement | null>(null);

  const [voucherModal, setVoucherModal] = useState<{
    type: 'customer_receipt' | 'supplier_payment';
    entityId?: number;
    defaultAmount?: number;
  } | null>(null);
  const [preview, setPreview] = useState<any>(null);

  const loadAll = async () => {
    const [cList, sList, vList] = await Promise.all([
      api<Customer[]>('listCustomers', ''),
      api<Supplier[]>('listSuppliers', ''),
      api<PaymentVoucher[]>('listVouchers', {})
    ]);
    setCustomers(cList);
    setSuppliers(sList);
    setVouchers(vList);
  };

  useEffect(() => {
    loadAll();
    const onRefresh = (e: any) => {
      if (e.detail === 'debt') loadAll();
    };
    window.addEventListener('garapro:refresh', onRefresh);
    return () => window.removeEventListener('garapro:refresh', onRefresh);
  }, []);

  useEffect(() => {
    if (selectedEntity) {
      api<DebtStatement>('getDebtStatement', selectedEntity.type, selectedEntity.id, fromDate, toDate)
        .then(setStatement)
        .catch((e) => notify(e.message, 'error'));
    } else {
      setStatement(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEntity, fromDate, toDate]);

  const totalReceivable = useMemo(
    () => customers.reduce((s, c) => s + Math.max(0, Number(c.current_debt || 0)), 0),
    [customers]
  );
  const totalPayable = useMemo(
    () => suppliers.reduce((s, x) => s + Math.max(0, Number(x.current_debt || 0)), 0),
    [suppliers]
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => !q || (c.name + ' ' + c.phone + ' ' + c.code + ' ' + ((c as any).plates || '')).toLowerCase().includes(q))
      .sort((a, b) => Number(b.current_debt || 0) - Number(a.current_debt || 0));
  }, [customers, search]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers
      .filter((s) => !q || (s.name + ' ' + s.phone + ' ' + s.code).toLowerCase().includes(q))
      .sort((a, b) => Number(b.current_debt || 0) - Number(a.current_debt || 0));
  }, [suppliers, search]);

  const exportStatementExcel = async (st: DebtStatement, isCustomer: boolean) => {
    const code = (st.entity as any).code || st.entity.id;
    await saveExcelWorkbook(`BienBan_DoiChieuCongNo_${code}_${st.toDate}.xlsx`, [
      {
        name: 'DoiChieuCongNo',
        colWidths: [6, 14, 18, 14, 42, 18, 18, 18],
        rows: [
          ['BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ ' + (isCustomer ? 'KHÁCH HÀNG' : 'NHÀ CUNG CẤP')],
          ['Đơn vị Gara:', profile.name, 'SĐT:', profile.phone],
          [isCustomer ? 'Khách hàng:' : 'Nhà cung cấp:', st.entity.name, 'SĐT:', st.entity.phone],
          ['Kỳ đối chiếu:', `Từ ${formatDateVN(st.fromDate)} đến ${formatDateVN(st.toDate)}`],
          [],
          ['STT', 'Ngày', 'Chứng từ', 'Biển số', 'Nội dung diễn giải', 'Phát sinh tăng', 'Đã thanh toán', 'Số dư lũy kế'],
          ['', '', '', '', 'SỐ DƯ NỢ ĐẦU KỲ', '', '', st.openingBalance],
          ...st.entries.map((e, i) => [
            i + 1,
            formatDateVN(e.date),
            e.code,
            e.plate || '',
            `${e.type_label}: ${e.description}`,
            e.increase || 0,
            e.decrease || 0,
            e.balance
          ]),
          ['', '', '', '', 'CỘNG PHÁT SINH TRONG KỲ', st.totalIncrease, st.totalDecrease, ''],
          ['', '', '', '', 'SỐ DƯ NỢ CUỐI KỲ PHẢI THANH TOÁN', '', '', st.closingBalance]
        ]
      }
    ]);
  };

  const openPrintStatement = (st: DebtStatement, isCustomer: boolean) => {
    const docType: PrintDocType = isCustomer ? 'customer_debt' : 'supplier_debt';
    const built = buildDocument(docType, st, profile, templates[docType]);
    setPreview({
      title: `Biên bản Đối chiếu Công nợ — ${st.entity.name}`,
      html: built.html,
      fileName: built.fileName,
      onExportExcel: () => exportStatementExcel(st, isCustomer)
    });
  };

  const printDebtSummaryList = (isCustomer: boolean) => {
    const rows = (isCustomer ? filteredCustomers : filteredSuppliers).filter((x) => Math.abs(Number(x.current_debt || 0)) > 0);
    const total = rows.reduce((s, r) => s + Number(r.current_debt || 0), 0);
    const body = `<table class="grid"><thead><tr><th style="width:32px">STT</th><th style="width:85px">Mã</th><th>Tên ${
      isCustomer ? 'Khách hàng' : 'Nhà cung cấp'
    }</th><th style="width:105px">Điện thoại</th><th>Địa chỉ / Biển số</th><th style="width:110px">Dư nợ hiện tại</th></tr></thead>
    <tbody>${rows
      .map(
        (r: any, idx) =>
          `<tr><td class="c">${idx + 1}</td><td>${esc(r.code)}</td><td><b>${esc(r.name)}</b></td><td class="c">${esc(
            r.phone
          )}</td><td>${esc(isCustomer ? r.plates || r.address : r.address)}</td><td class="r"><b>${Math.round(
            r.current_debt
          ).toLocaleString('vi-VN')}</b></td></tr>`
      )
      .join('')}
      <tr class="sum"><td colspan="5" class="r">TỔNG CỘNG DƯ NỢ:</td><td class="r" style="color:#b91c1c">${Math.round(
        total
      ).toLocaleString('vi-VN')}</td></tr></tbody></table>`;
    const html = buildReportHtml(
      profile,
      isCustomer ? 'BẢNG TỔNG HỢP CÔNG NỢ PHẢI THU KHÁCH HÀNG' : 'BẢNG TỔNG HỢP CÔNG NỢ PHẢI TRẢ NHÀ CUNG CẤP',
      `Tính đến ngày ${formatDateVN(todayISO())}`,
      body
    );
    setPreview({
      title: isCustomer ? 'Tổng hợp Công nợ Khách hàng' : 'Tổng hợp Công nợ Nhà cung cấp',
      html,
      fileName: isCustomer ? `TongHopCongNoKhachHang_${todayISO()}.pdf` : `TongHopCongNoNCC_${todayISO()}.pdf`
    });
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<Wallet size={20} />}
        title="Quản Lý Công Nợ Khách Hàng & Nhà Cung Cấp (In & Xuất File Đối Chiếu)"
        subtitle="Theo dõi chi tiết công nợ từng đầu xe, từng hóa đơn nhập hàng / gia công và xuất Biên bản đối chiếu gửi Zalo / Email"
        actions={
          <>
            <button
              className="btn-success"
              onClick={() => setVoucherModal({ type: 'customer_receipt', entityId: selectedEntity?.type === 'customer' ? selectedEntity.id : undefined })}
            >
              <ArrowDownLeft size={16} /> + Lập Phiếu Thu nợ Khách hàng
            </button>
            <button
              className="btn-warning"
              onClick={() => setVoucherModal({ type: 'supplier_payment', entityId: selectedEntity?.type === 'supplier' ? selectedEntity.id : undefined })}
            >
              <ArrowUpRight size={16} /> + Lập Phiếu Chi trả nợ NCC
            </button>
          </>
        }
      />

      {/* Top KPI Cards & Tabs */}
      <div className="border-b bg-white px-6 pt-3">
        <div className="grid grid-cols-1 gap-3 pb-3 md:grid-cols-3">
          <StatCard
            label="Tổng Công Nợ Phải Thu Khách Hàng"
            value={formatCurrency(totalReceivable)}
            sub={`${customers.filter((c) => Number(c.current_debt || 0) > 0).length} khách hàng đang còn dư nợ`}
            tone="rose"
            onClick={() => setTab('customer')}
          />
          <StatCard
            label="Tổng Công Nợ Phải Trả Nhà Cung Cấp"
            value={formatCurrency(totalPayable)}
            sub={`${suppliers.filter((s) => Number(s.current_debt || 0) > 0).length} nhà cung cấp / xưởng gia công`}
            tone="amber"
            onClick={() => setTab('supplier')}
          />
          <StatCard
            label="Chênh Lệch Công Nợ (Phải thu - Phải trả)"
            value={formatCurrency(totalReceivable - totalPayable)}
            sub={`Tổng số phiếu thu/chi đã lập: ${vouchers.length} phiếu`}
            tone="blue"
            onClick={() => setTab('vouchers')}
          />
        </div>

        <div className="flex items-center justify-between">
          <div className="flex gap-1">
            <button
              className={`tab ${tab === 'customer' ? 'tab-active' : ''}`}
              onClick={() => {
                setTab('customer');
                setSelectedEntity(null);
              }}
            >
              1. Công nợ Khách hàng (In gửi khách đối chiếu)
            </button>
            <button
              className={`tab ${tab === 'supplier' ? 'tab-active' : ''}`}
              onClick={() => {
                setTab('supplier');
                setSelectedEntity(null);
              }}
            >
              2. Công nợ Nhà cung cấp & Gia công ngoài
            </button>
            <button className={`tab ${tab === 'vouchers' ? 'tab-active' : ''}`} onClick={() => setTab('vouchers')}>
              3. Sổ Phiếu Thu – Phiếu Chi ({vouchers.length})
            </button>
          </div>
        </div>
      </div>

      {/* Tab 1 & 2: Split View (Left = List of Debtors, Right = Detailed Reconciliation Statement) */}
      {(tab === 'customer' || tab === 'supplier') && (
        <div className="flex flex-1 min-h-0 overflow-hidden p-4 gap-4">
          {/* Left Panel */}
          <div className="flex w-[420px] shrink-0 flex-col overflow-hidden rounded-lg border bg-white shadow-sm">
            <div className="border-b p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-slate-600">
                  Danh sách {tab === 'customer' ? 'Khách hàng' : 'Nhà cung cấp'}
                </span>
                <button
                  className="btn-outline px-2 py-1 text-xs"
                  onClick={() => printDebtSummaryList(tab === 'customer')}
                >
                  <Printer size={13} /> In bảng tổng hợp
                </button>
              </div>
              <SearchBox
                value={search}
                onChange={setSearch}
                placeholder={tab === 'customer' ? 'Tìm khách hàng, SĐT, biển số...' : 'Tìm nhà cung cấp, SĐT...'}
                className="w-full"
              />
            </div>

            <div className="flex-1 overflow-auto divide-y">
              {(tab === 'customer' ? filteredCustomers : filteredSuppliers).map((item: any) => {
                const isSelected = selectedEntity?.type === tab && selectedEntity?.id === item.id;
                const debt = Number(item.current_debt || 0);
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedEntity({ type: tab, id: item.id })}
                    className={`cursor-pointer px-3.5 py-2.5 transition hover:bg-blue-50/50 ${
                      isSelected ? 'bg-blue-50 border-l-4 border-l-blue-600' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-800">{item.name}</div>
                        <div className="truncate text-xs text-slate-400">
                          {item.code} {item.phone ? `• ${item.phone}` : ''} {item.plates ? `• Xe: ${item.plates}` : ''}
                        </div>
                      </div>
                      <div className={`shrink-0 text-right font-bold ${debt > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {formatCurrency(debt)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Detailed Statement & Print / Export Controls */}
          <div className="flex flex-1 flex-col overflow-hidden rounded-lg border bg-white shadow-sm">
            {statement ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-4 py-3">
                  <div>
                    <div className="font-bold text-slate-800">
                      Sổ đối chiếu công nợ: {statement.entity.name} ({(statement.entity as any).code})
                    </div>
                    <div className="text-xs text-slate-500">
                      Chọn khoảng ngày rồi bấm <b>In / Xuất PDF</b> hoặc <b>Xuất Excel</b> để gửi đối chiếu
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <DateRange from={fromDate} to={toDate} onChange={(f, t) => { setFromDate(f); setToDate(t); }} />
                    <button
                      className={tab === 'customer' ? 'btn-success text-xs' : 'btn-warning text-xs'}
                      onClick={() =>
                        setVoucherModal({
                          type: tab === 'customer' ? 'customer_receipt' : 'supplier_payment',
                          entityId: statement.entity.id,
                          defaultAmount: Math.max(0, statement.closingBalance)
                        })
                      }
                    >
                      <Plus size={14} /> {tab === 'customer' ? 'Thu nợ khách này' : 'Trả nợ NCC này'}
                    </button>
                    <button
                      className="btn-outline text-xs"
                      onClick={() => exportStatementExcel(statement, tab === 'customer')}
                    >
                      <FileSpreadsheet size={15} /> Xuất Excel (.xlsx)
                    </button>
                    <button
                      className="btn-primary text-xs"
                      onClick={() => openPrintStatement(statement, tab === 'customer')}
                    >
                      <Printer size={15} /> In / Xuất PDF Đối chiếu
                    </button>
                  </div>
                </div>

                {/* Statement 4-card summary */}
                <div className="grid grid-cols-4 gap-3 border-b bg-white px-4 py-2.5 text-xs">
                  <div className="rounded border bg-slate-50 p-2">
                    <div className="text-slate-500">1. Dư nợ đầu kỳ</div>
                    <div className="mt-0.5 text-sm font-bold">{formatCurrency(statement.openingBalance)}</div>
                  </div>
                  <div className="rounded border bg-amber-50/50 p-2">
                    <div className="text-slate-500">2. Phát sinh tăng trong kỳ</div>
                    <div className="mt-0.5 text-sm font-bold text-amber-700">+{formatCurrency(statement.totalIncrease)}</div>
                  </div>
                  <div className="rounded border bg-emerald-50/50 p-2">
                    <div className="text-slate-500">3. Đã thanh toán / Giảm trừ</div>
                    <div className="mt-0.5 text-sm font-bold text-emerald-700">-{formatCurrency(statement.totalDecrease)}</div>
                  </div>
                  <div className="rounded border border-rose-200 bg-rose-50/60 p-2">
                    <div className="text-rose-700 font-semibold">4. Dư nợ cuối kỳ</div>
                    <div className="mt-0.5 text-base font-extrabold text-rose-700">{formatCurrency(statement.closingBalance)}</div>
                  </div>
                </div>

                {/* Ledger lines */}
                <div className="flex-1 overflow-auto">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th className="w-24">Ngày</th>
                        <th className="w-32">Chứng từ</th>
                        {tab === 'customer' && <th className="w-28">Biển số</th>}
                        <th className="w-36">Nghiệp vụ</th>
                        <th>Diễn giải chi tiết</th>
                        <th className="w-32 text-right">Phát sinh tăng</th>
                        <th className="w-32 text-right">Đã thanh toán</th>
                        <th className="w-32 text-right">Dư nợ lũy kế</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="bg-slate-50 font-semibold">
                        <td colSpan={tab === 'customer' ? 5 : 4}>Số dư đầu kỳ (trước {formatDateVN(fromDate)})</td>
                        <td></td>
                        <td></td>
                        <td className="text-right">{formatCurrency(statement.openingBalance)}</td>
                      </tr>
                      {statement.entries.map((e, idx) => (
                        <tr key={idx}>
                          <td>{formatDateVN(e.date)}</td>
                          <td className="font-mono text-xs font-semibold text-blue-700">{e.code}</td>
                          {tab === 'customer' && <td className="font-mono font-bold">{e.plate || '-'}</td>}
                          <td className="text-xs font-medium">{e.type_label}</td>
                          <td className="text-xs text-slate-600">{e.description}</td>
                          <td className="text-right font-semibold text-amber-700">
                            {e.increase ? '+' + formatCurrency(e.increase) : '-'}
                          </td>
                          <td className="text-right font-semibold text-emerald-700">
                            {e.decrease ? '-' + formatCurrency(e.decrease) : '-'}
                          </td>
                          <td className="text-right font-bold text-slate-900">{formatCurrency(e.balance)}</td>
                        </tr>
                      ))}
                      {!statement.entries.length && (
                        <tr>
                          <td colSpan={tab === 'customer' ? 8 : 7} className="py-10 text-center text-slate-400">
                            Không có giao dịch phát sinh trong khoảng thời gian này
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-slate-400 text-sm">
                ← Chọn một {tab === 'customer' ? 'Khách hàng' : 'Nhà cung cấp'} ở danh sách bên trái để xem chi tiết sổ đối chiếu & in gửi đối tác
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Vouchers History */}
      {tab === 'vouchers' && (
        <div className="flex-1 overflow-auto p-6">
          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-32">Số phiếu</th>
                  <th className="w-28">Ngày</th>
                  <th className="w-44">Loại phiếu</th>
                  <th>Khách hàng / Nhà cung cấp</th>
                  <th className="w-36">Chứng từ gốc</th>
                  <th className="w-32">Hình thức</th>
                  <th>Nội dung</th>
                  <th className="w-36 text-right">Số tiền</th>
                  <th className="w-16"></th>
                </tr>
              </thead>
              <tbody>
                {vouchers.map((v: any) => (
                  <tr key={v.id}>
                    <td className="font-mono text-xs font-bold text-blue-700">{v.code}</td>
                    <td>{formatDateVN(v.voucher_date)}</td>
                    <td>
                      <span
                        className={`badge ${
                          v.voucher_type === 'customer_receipt'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-700'
                        }`}
                      >
                        {v.voucher_type === 'customer_receipt' ? 'Phiếu Thu Khách hàng' : 'Phiếu Chi Nhà cung cấp'}
                      </span>
                    </td>
                    <td className="font-semibold">{v.customer_name || v.supplier_name}</td>
                    <td className="font-mono text-xs">{v.repair_order_code || v.stock_tx_code || '-'}</td>
                    <td>{v.payment_method}</td>
                    <td className="text-xs text-slate-500">{v.notes}</td>
                    <td
                      className={`text-right font-bold ${
                        v.voucher_type === 'customer_receipt' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {formatCurrency(v.amount)}
                    </td>
                    <td className="text-right">
                      <button
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        onClick={async () => {
                          if (!(await confirm({ message: `Xóa phiếu ${v.code}? Công nợ sẽ được tính lại tự động.`, danger: true })))
                            return;
                          await api('deleteVoucher', v.id);
                          notify('Đã xóa phiếu thu/chi');
                          loadAll();
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
                {!vouchers.length && (
                  <tr>
                    <td colSpan={9}>
                      <EmptyState text="Chưa có phiếu thu / chi nào" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Create Payment Voucher */}
      {voucherModal && (
        <VoucherCreatorModal
          type={voucherModal.type}
          defaultEntityId={voucherModal.entityId}
          defaultAmount={voucherModal.defaultAmount}
          customers={customers}
          suppliers={suppliers}
          onClose={() => setVoucherModal(null)}
          onSaved={async () => {
            setVoucherModal(null);
            await loadAll();
            if (selectedEntity) {
              setStatement(await api<DebtStatement>('getDebtStatement', selectedEntity.type, selectedEntity.id, fromDate, toDate));
            }
          }}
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

function VoucherCreatorModal({
  type,
  defaultEntityId,
  defaultAmount,
  customers,
  suppliers,
  onClose,
  onSaved
}: {
  type: 'customer_receipt' | 'supplier_payment';
  defaultEntityId?: number;
  defaultAmount?: number;
  customers: Customer[];
  suppliers: Supplier[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useToast();
  const isCust = type === 'customer_receipt';
  const [entityId, setEntityId] = useState<number | null>(defaultEntityId || null);
  const [amount, setAmount] = useState<number>(defaultAmount || 0);
  const [method, setMethod] = useState('Chuyển khoản');
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [unpaidRos, setUnpaidRos] = useState<any[]>([]);

  useEffect(() => {
    if (isCust && entityId) {
      api<any[]>('getUnpaidRepairOrders', entityId).then((ros) => {
        setUnpaidRos(ros);
        if (!defaultAmount) {
          const c = customers.find((x) => x.id === entityId);
          setAmount(Math.max(0, Number(c?.current_debt || 0)));
        }
      });
    } else if (!isCust && entityId && !defaultAmount) {
      const s = suppliers.find((x) => x.id === entityId);
      setAmount(Math.max(0, Number(s?.current_debt || 0)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityId]);

  const handleSave = async () => {
    if (!entityId) {
      notify(isCust ? 'Vui lòng chọn khách hàng' : 'Vui lòng chọn nhà cung cấp', 'error');
      return;
    }
    try {
      if (isCust) {
        await api('receiveCustomerPayment', {
          customer_id: entityId,
          amount,
          auto_allocate: true,
          payment_method: method,
          voucher_date: date,
          notes
        });
      } else {
        await api('createVoucher', {
          voucher_type: 'supplier_payment',
          supplier_id: entityId,
          amount,
          payment_method: method,
          voucher_date: date,
          notes
        });
      }
      notify(isCust ? 'Đã lập phiếu thu nợ khách hàng!' : 'Đã lập phiếu chi trả nợ nhà cung cấp!');
      onSaved();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <Modal
      title={isCust ? 'Lập Phiếu Thu Công Nợ Khách Hàng' : 'Lập Phiếu Chi Trả Nợ Nhà Cung Cấp'}
      onClose={onClose}
      width="max-w-lg"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>
            Hủy
          </button>
          <button className={isCust ? 'btn-success' : 'btn-warning'} onClick={handleSave}>
            Lưu phiếu {isCust ? 'thu' : 'chi'}
          </button>
        </>
      }
    >
      <div className="p-5 space-y-3">
        <Field label={isCust ? 'Chọn Khách hàng (*)' : 'Chọn Nhà cung cấp (*)'}>
          <Combobox
            value={entityId}
            options={(isCust ? customers : suppliers).map((x) => ({
              value: x.id,
              label: x.name,
              sub: `${x.code} • ${x.phone || ''}`,
              right: `Nợ: ${formatCurrency(x.current_debt)}`
            }))}
            onChange={(v) => setEntityId(v)}
          />
        </Field>

        {isCust && unpaidRos.length > 0 && (
          <div className="rounded border bg-slate-50 p-2.5 text-xs">
            <div className="font-semibold text-slate-600 mb-1">
              Các lệnh sửa chữa còn nợ (Hệ thống sẽ tự động gạch nợ từ lệnh cũ nhất):
            </div>
            {unpaidRos.map((r) => (
              <div key={r.id} className="flex justify-between py-0.5">
                <span>
                  <b>{r.code}</b> — Xe <b>{r.plate}</b> ({formatDateVN(r.completed_at)})
                </span>
                <span className="font-bold text-rose-600">{formatCurrency(r.debt_amount)}</span>
              </div>
            ))}
          </div>
        )}

        <Field label="Số tiền thanh toán (VNĐ) (*)">
          <NumberInput className="input text-right text-base font-bold" value={amount} onChange={setAmount} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Hình thức thanh toán">
            <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="Chuyển khoản">Chuyển khoản</option>
              <option value="Tiền mặt">Tiền mặt</option>
            </select>
          </Field>
          <Field label="Ngày chứng từ">
            <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        <Field label="Diễn giải / Nội dung">
          <input
            className="input"
            placeholder={isCust ? 'VD: Khách chuyển khoản tất toán công nợ tháng...' : 'VD: Thanh toán công nợ phụ tùng đợt 1...'}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
