import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  Car,
  Wallet,
  AlertTriangle,
  Printer,
  FileSpreadsheet,
  Package,
  Clock
} from 'lucide-react';
import { api } from '../api';
import { GarageProfile } from '../types';
import { DateRange, PageHeader, StatCard } from '../components/ui';
import { PrintPreviewModal } from '../components/PrintPreviewModal';
import {
  firstDayOfMonthISO,
  formatCurrency,
  formatDateTimeVN,
  formatDateVN,
  formatNumber,
  formatWorkshopDuration,
  RO_STATUS_META,
  todayISO
} from '../utils/format';
import { buildReportHtml, esc } from '../utils/print';
import { saveExcelWorkbook } from '../utils/excel';

export function DashboardPage({
  profile,
  onNavigate,
  onOpenRo
}: {
  profile: GarageProfile;
  onNavigate: (page: string) => void;
  onOpenRo: (roId: number) => void;
}) {
  const [tab, setTab] = useState<'overview' | 'profit_report'>('overview');
  const [chartMode, setChartMode] = useState<'daily' | 'monthly'>('daily');
  const [dash, setDash] = useState<any>(null);

  const [repFrom, setRepFrom] = useState(firstDayOfMonthISO());
  const [repTo, setRepTo] = useState(todayISO());
  const [revReport, setRevReport] = useState<any>({ rows: [], totals: {} });
  const [preview, setPreview] = useState<any>(null);

  useEffect(() => {
    api('getDashboard').then(setDash);
    const onRefresh = (e: any) => {
      if (e.detail === 'dashboard') api('getDashboard').then(setDash);
    };
    window.addEventListener('garapro:refresh', onRefresh);
    return () => window.removeEventListener('garapro:refresh', onRefresh);
  }, []);

  useEffect(() => {
    if (tab === 'profit_report') {
      api('getRevenueReport', repFrom, repTo).then(setRevReport);
    }
  }, [tab, repFrom, repTo]);

  const exportProfitExcel = async () => {
    const t = revReport.totals || {};
    await saveExcelWorkbook(`BaoCao_DoanhThu_LoiNhuan_${repFrom}_${repTo}.xlsx`, [
      {
        name: 'DoanhThuLoiNhuan',
        colWidths: [6, 18, 18, 16, 14, 24, 16, 14, 14, 16, 16, 16, 16, 18],
        rows: [
          [`BÁO CÁO DOANH THU & LỢI NHUẬN TỪNG ĐẦU XE (${formatDateVN(repFrom)} - ${formatDateVN(repTo)})`],
          [],
          [
            'STT',
            'Thời gian vào xưởng',
            'Thời gian QT',
            'Mã Lệnh',
            'Biển số',
            'Khách hàng',
            'Trước thuế',
            'VAT 8%',
            'VAT 10%',
            'Tổng có thuế',
            'Vốn phụ tùng',
            'Vốn gia công',
            'Hoa hồng thợ',
            'Lãi gộp thực'
          ],
          ...(revReport.rows || []).map((r: any, idx: number) => [
            idx + 1,
            formatDateTimeVN(r.received_at),
            formatDateTimeVN(r.completed_at),
            r.code,
            r.plate,
            r.customer_name,
            r.subtotal_before_tax,
            r.vat_8_amount,
            r.vat_10_amount,
            r.total_amount,
            r.total_parts_cost,
            r.total_outsource_cost,
            r.total_tech_commission,
            r.gross_profit
          ]),
          [
            '',
            '',
            '',
            '',
            '',
            'TỔNG CỘNG',
            t.subtotal_before_tax || 0,
            t.vat_8_amount || 0,
            t.vat_10_amount || 0,
            t.total_amount || 0,
            t.total_parts_cost || 0,
            t.total_outsource_cost || 0,
            t.total_tech_commission || 0,
            t.gross_profit || 0
          ]
        ]
      }
    ]);
  };

  const printProfitReport = () => {
    const t = revReport.totals || {};
    const body = `<table class="grid"><thead><tr><th>STT</th><th>Ngày QT</th><th>Mã Lệnh</th><th>Biển số</th><th>Khách hàng</th><th>Trước thuế</th><th>VAT 8%</th><th>VAT 10%</th><th>Tổng TT</th><th>Vốn PT</th><th>Gia công</th><th>HH Thợ</th><th>Lãi gộp</th></tr></thead>
    <tbody>${(revReport.rows || [])
      .map(
        (r: any, i: number) =>
          `<tr><td class="c">${i + 1}</td><td class="c">${formatDateVN(r.completed_at)}</td><td>${esc(r.code)}</td><td class="c"><b>${esc(
            r.plate
          )}</b></td><td>${esc(r.customer_name)}</td><td class="r">${Math.round(r.subtotal_before_tax).toLocaleString(
            'vi-VN'
          )}</td><td class="r">${Math.round(r.vat_8_amount).toLocaleString('vi-VN')}</td><td class="r">${Math.round(
            r.vat_10_amount
          ).toLocaleString('vi-VN')}</td><td class="r"><b>${Math.round(r.total_amount).toLocaleString(
            'vi-VN'
          )}</b></td><td class="r">${Math.round(r.total_parts_cost).toLocaleString('vi-VN')}</td><td class="r">${Math.round(
            r.total_outsource_cost
          ).toLocaleString('vi-VN')}</td><td class="r">${Math.round(r.total_tech_commission).toLocaleString(
            'vi-VN'
          )}</td><td class="r"><b>${Math.round(r.gross_profit).toLocaleString('vi-VN')}</b></td></tr>`
      )
      .join('')}
      <tr class="sum"><td colspan="5" class="r">TỔNG CỘNG (${revReport.count || 0} xe):</td>
      <td class="r">${Math.round(t.subtotal_before_tax || 0).toLocaleString('vi-VN')}</td>
      <td class="r">${Math.round(t.vat_8_amount || 0).toLocaleString('vi-VN')}</td>
      <td class="r">${Math.round(t.vat_10_amount || 0).toLocaleString('vi-VN')}</td>
      <td class="r">${Math.round(t.total_amount || 0).toLocaleString('vi-VN')}</td>
      <td class="r">${Math.round(t.total_parts_cost || 0).toLocaleString('vi-VN')}</td>
      <td class="r">${Math.round(t.total_outsource_cost || 0).toLocaleString('vi-VN')}</td>
      <td class="r">${Math.round(t.total_tech_commission || 0).toLocaleString('vi-VN')}</td>
      <td class="r" style="color:#047857">${Math.round(t.gross_profit || 0).toLocaleString('vi-VN')}</td></tr></tbody></table>`;
    const html = buildReportHtml(
      profile,
      'BÁO CÁO DOANH THU – CHI PHÍ – LỢI NHUẬN TỪNG XE',
      `Từ ngày ${formatDateVN(repFrom)} đến ngày ${formatDateVN(repTo)}`,
      body,
      { landscape: true }
    );
    setPreview({
      title: 'Báo cáo Doanh thu & Lợi nhuận từng xe',
      html,
      landscape: true,
      fileName: `BaoCao_DoanhThu_LoiNhuan_${repFrom}_${repTo}.pdf`,
      onExportExcel: exportProfitExcel
    });
  };

  if (!dash) return null;

  const chartSeries = chartMode === 'daily' ? dash.daily || [] : dash.monthly || [];
  const maxVal = Math.max(1, ...chartSeries.map((x: any) => Number(x.revenue || 0)));
  const mixTotal = Math.max(1, (dash.mix || []).reduce((s: number, m: any) => s + Number(m.amount || 0), 0));

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={<LayoutDashboard size={20} />}
        title={`Tổng Quan Hoạt Động & Báo Cáo — ${profile.name}`}
        subtitle={`Cập nhật ngày ${formatDateVN(dash.today)} • Thực thu tiền mặt/CK tháng này: ${formatCurrency(dash.collectedMonth)}`}
      />

      <div className="flex border-b bg-white px-6">
        <button className={`tab ${tab === 'overview' ? 'tab-active' : ''}`} onClick={() => setTab('overview')}>
          1. Bảng điều khiển Tổng quan (Dashboard)
        </button>
        <button className={`tab ${tab === 'profit_report' ? 'tab-active' : ''}`} onClick={() => setTab('profit_report')}>
          2. Báo cáo Doanh thu – Chi phí – Lãi gộp từng đầu xe (In & Xuất Excel)
        </button>
      </div>

      {tab === 'overview' ? (
        <div className="flex-1 overflow-auto p-6 space-y-5">
          {/* 5 Top KPI Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
            <StatCard
              label="Doanh thu tháng này"
              value={formatCurrency(dash.monthRevenue?.total)}
              sub={`${dash.monthRevenue?.cnt || 0} xe quyết toán • Hôm nay: ${formatCurrency(dash.todayRevenue?.total)}`}
              icon={<TrendingUp size={20} />}
              tone="blue"
              onClick={() => setTab('profit_report')}
            />
            <StatCard
              label="Lợi nhuận gộp tháng này"
              value={formatCurrency(dash.monthRevenue?.profit)}
              sub="Đã trừ vốn phụ tùng, gia công & hoa hồng thợ"
              icon={<TrendingUp size={20} />}
              tone="green"
              onClick={() => setTab('profit_report')}
            />
            <StatCard
              label="Xe đang trong xưởng"
              value={`${dash.inWorkshop} xe`}
              sub={dash.overdue?.length ? `${dash.overdue.length} xe quá giờ hẹn giao` : 'Tiến độ đúng hẹn'}
              icon={<Car size={20} />}
              tone="purple"
              onClick={() => onNavigate('repair_orders')}
            />
            <StatCard
              label="Công nợ Phải thu KH"
              value={formatCurrency(dash.receivable)}
              sub={`Phải trả NCC: ${formatCurrency(dash.payable)}`}
              icon={<Wallet size={20} />}
              tone="rose"
              onClick={() => onNavigate('debt')}
            />
            <StatCard
              label="Giá trị Kho Phụ tùng"
              value={formatCurrency(dash.inventoryValue)}
              sub={`${dash.lowStock?.length || 0} mã chạm ngưỡng cần nhập`}
              icon={<Package size={20} />}
              tone="amber"
              onClick={() => onNavigate('inventory')}
            />
          </div>

          {/* Middle Row: Bar Chart + Revenue Mix */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="card p-4 lg:col-span-2 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="font-bold text-slate-800">Biểu đồ Doanh thu & Lợi nhuận gộp</div>
                  <div className="text-xs text-slate-400">Cột xanh dương: Doanh thu quyết toán • Cột xanh lá: Lãi gộp thực tế</div>
                </div>
                <div className="inline-flex rounded border bg-slate-50 p-0.5 text-xs">
                  <button
                    className={`rounded px-2.5 py-1 font-semibold ${chartMode === 'daily' ? 'bg-white shadow text-blue-700' : 'text-slate-500'}`}
                    onClick={() => setChartMode('daily')}
                  >
                    30 ngày gần nhất
                  </button>
                  <button
                    className={`rounded px-2.5 py-1 font-semibold ${chartMode === 'monthly' ? 'bg-white shadow text-blue-700' : 'text-slate-500'}`}
                    onClick={() => setChartMode('monthly')}
                  >
                    12 tháng
                  </button>
                </div>
              </div>

              <div className="flex h-52 items-end gap-2 border-b border-slate-200 pt-4 pb-1 px-2 overflow-x-auto">
                {chartSeries.map((pt: any) => {
                  const revH = Math.max(4, Math.round((Number(pt.revenue || 0) / maxVal) * 165));
                  const profH = Math.max(2, Math.round((Math.max(0, Number(pt.profit || 0)) / maxVal) * 165));
                  const label = chartMode === 'daily' ? pt.day.slice(5).split('-').reverse().join('/') : pt.month;
                  return (
                    <div key={pt.day || pt.month} className="group flex flex-1 min-w-[36px] flex-col items-center gap-1">
                      <div className="hidden group-hover:block text-[10px] font-bold text-slate-700 whitespace-nowrap">
                        {formatCurrency(pt.revenue)}
                      </div>
                      <div className="flex items-end gap-0.5">
                        <div style={{ height: revH }} className="w-3.5 rounded-t bg-blue-600 transition-all" title={`Doanh thu: ${formatCurrency(pt.revenue)}`} />
                        <div style={{ height: profH }} className="w-3 rounded-t bg-emerald-500 transition-all" title={`Lãi gộp: ${formatCurrency(pt.profit)}`} />
                      </div>
                      <div className="text-[10px] text-slate-500">{label}</div>
                    </div>
                  );
                })}
                {!chartSeries.length && (
                  <div className="flex w-full items-center justify-center h-full text-sm text-slate-400">
                    Chưa có dữ liệu quyết toán trong kỳ
                  </div>
                )}
              </div>
            </div>

            {/* Revenue Mix & Workshop Breakdown */}
            <div className="card p-4 space-y-4">
              <div>
                <div className="font-bold text-slate-800 mb-2">Cơ cấu Doanh thu tháng này</div>
                {(['part', 'labor', 'outsource'] as const).map((k) => {
                  const row = (dash.mix || []).find((m: any) => m.item_type === k);
                  const amt = Number(row?.amount || 0);
                  const pct = Math.round((amt / mixTotal) * 100);
                  const labels = {
                    part: { name: 'Phụ tùng - Vật tư', bar: 'bg-blue-600' },
                    labor: { name: 'Tiền công sửa chữa', bar: 'bg-emerald-600' },
                    outsource: { name: 'Gia công ngoài', bar: 'bg-purple-600' }
                  };
                  return (
                    <div key={k} className="mb-2.5 text-xs">
                      <div className="flex justify-between mb-1">
                        <span className="font-medium text-slate-700">{labels[k].name}</span>
                        <span className="font-bold">
                          {formatCurrency(amt)} ({amt ? pct : 0}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div className={`h-full ${labels[k].bar}`} style={{ width: `${amt ? pct : 0}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t pt-3">
                <div className="font-bold text-slate-800 mb-2">Tiến độ xe hiện tại trong xưởng</div>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {(['received', 'quoted', 'repairing', 'waiting_parts', 'qc_pending'] as const).map((st) => {
                    const cnt = (dash.statusCounts || []).find((x: any) => x.status === st)?.cnt || 0;
                    return (
                      <div
                        key={st}
                        onClick={() => onNavigate('repair_orders')}
                        className="flex cursor-pointer items-center justify-between rounded border bg-slate-50 px-2.5 py-1.5 hover:border-blue-300"
                      >
                        <span>{RO_STATUS_META[st].shortLabel}</span>
                        <b className="text-blue-700">{cnt}</b>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Active Vehicles in Workshop + Entry Time */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-2.5">
              <span className="flex items-center gap-2 text-xs font-bold uppercase text-slate-800">
                <Car size={15} className="text-blue-600" />
                Xe đang trong xưởng & Thời gian vào xưởng ({dash.workshopVehicles?.length || 0} xe)
              </span>
              <button className="text-xs font-semibold text-blue-600 hover:underline" onClick={() => onNavigate('repair_orders')}>
                Mở bảng tiến độ →
              </button>
            </div>
            <div className="max-h-72 overflow-auto">
              <table className="table-base text-xs">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th className="w-32">Biển số</th>
                    <th>Khách hàng & Dòng xe</th>
                    <th className="w-32">Mã lệnh</th>
                    <th className="w-40">Thời gian vào xưởng</th>
                    <th className="w-32">Lưu xưởng</th>
                    <th className="w-40">Hẹn giao dự kiến</th>
                    <th className="w-36">KTV phụ trách</th>
                    <th className="w-36">Tiến độ</th>
                    <th className="w-28 text-right">Tạm tính</th>
                  </tr>
                </thead>
                <tbody>
                  {(dash.workshopVehicles || []).map((w: any) => {
                    const isOverdue =
                      w.promised_at &&
                      w.promised_at.replace(' ', 'T').slice(0, 16) < new Date().toISOString().slice(0, 16);
                    return (
                      <tr key={w.id} className="cursor-pointer hover:bg-blue-50/50" onClick={() => onOpenRo(w.id)}>
                        <td>
                          <span className="rounded border-2 border-slate-800 bg-white px-2 py-0.5 font-mono text-xs font-extrabold text-slate-900">
                            {w.plate}
                          </span>
                        </td>
                        <td>
                          <div className="font-semibold text-slate-800">{w.customer_name}</div>
                          <div className="text-[11px] text-slate-400">
                            {[w.brand, w.model].filter(Boolean).join(' ') || 'Xe khách'}
                            {w.customer_request ? ` • ${w.customer_request}` : ''}
                          </div>
                        </td>
                        <td className="font-mono font-bold text-blue-700">{w.code}</td>
                        <td>
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                            <Clock size={12} className="text-blue-600" />
                            {formatDateTimeVN(w.received_at)}
                          </span>
                        </td>
                        <td>
                          <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                            {formatWorkshopDuration(w.received_at)}
                          </span>
                        </td>
                        <td className={isOverdue ? 'font-bold text-rose-600' : 'text-slate-600'}>
                          {w.promised_at ? formatDateTimeVN(w.promised_at) : '-'}
                          {isOverdue && <span className="ml-1 text-[10px]">(Quá hẹn)</span>}
                        </td>
                        <td className="text-slate-600">{w.lead_tech_name || '-'}</td>
                        <td>
                          <span className={`badge ${RO_STATUS_META[w.status]?.badge || ''}`}>
                            {RO_STATUS_META[w.status]?.shortLabel || w.status}
                          </span>
                        </td>
                        <td className="text-right font-bold text-slate-900">{formatCurrency(w.total_amount)}</td>
                      </tr>
                    );
                  })}
                  {!dash.workshopVehicles?.length && (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-400">
                        Hiện không có xe nào đang chờ/sửa trong xưởng
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Row: Low Stock Alerts + Recent Repair Orders + Top Techs */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Low stock */}
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b bg-amber-50 px-4 py-2.5">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-amber-800">
                  <AlertTriangle size={14} /> Cảnh báo phụ tùng sắp hết ({dash.lowStock?.length || 0})
                </span>
                <button className="text-xs font-semibold text-blue-600 hover:underline" onClick={() => onNavigate('inventory')}>
                  Nhập kho →
                </button>
              </div>
              <div className="max-h-64 overflow-auto divide-y">
                {(dash.lowStock || []).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between px-4 py-2 text-xs">
                    <div>
                      <div className="font-medium text-slate-800">{p.name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{p.sku}</div>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-rose-600">
                        Còn {formatNumber(p.stock_qty, 2)} {p.unit}
                      </span>
                      <div className="text-[11px] text-slate-400">Tối thiểu: {p.min_stock}</div>
                    </div>
                  </div>
                ))}
                {!dash.lowStock?.length && (
                  <div className="py-8 text-center text-xs text-slate-400">Tất cả phụ tùng đều đảm bảo định mức tồn kho</div>
                )}
              </div>
            </div>

            {/* Recent Repair Orders */}
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-2.5">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                  <Clock size={14} /> Lệnh sửa chữa gần đây
                </span>
                <button className="text-xs font-semibold text-blue-600 hover:underline" onClick={() => onNavigate('repair_orders')}>
                  Xem tất cả →
                </button>
              </div>
              <div className="max-h-64 overflow-auto divide-y">
                {(dash.recentOrders || []).map((r: any) => (
                  <div
                    key={r.id}
                    onClick={() => onOpenRo(r.id)}
                    className="flex cursor-pointer items-center justify-between px-4 py-2 text-xs hover:bg-blue-50/50"
                  >
                    <div>
                      <div className="font-mono font-bold text-slate-900">
                        {r.plate} <span className="font-normal text-blue-600">({r.code})</span>
                      </div>
                      <div className="text-slate-500">{r.customer_name}</div>
                      <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                        <Clock size={11} />
                        <span>Vào xưởng: {formatDateTimeVN(r.received_at)}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">{formatCurrency(r.total_amount)}</div>
                      <span className={`badge text-[10px] ${RO_STATUS_META[r.status]?.badge || ''}`}>
                        {RO_STATUS_META[r.status]?.shortLabel || r.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Technicians */}
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-2.5">
                <span className="text-xs font-bold uppercase text-slate-700">Sản lượng Kỹ thuật viên tháng này</span>
                <button className="text-xs font-semibold text-blue-600 hover:underline" onClick={() => onNavigate('suppliers_techs')}>
                  Bảng lương →
                </button>
              </div>
              <div className="max-h-64 overflow-auto divide-y">
                {(dash.topTechs || []).map((t: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between px-4 py-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-800">{t.name}</div>
                      <div className="text-slate-400">{t.ro_count} đầu xe hoàn thành</div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold text-slate-700">Công: {formatCurrency(t.labor)}</div>
                      <div className="font-bold text-emerald-700">HH: {formatCurrency(t.commission)}</div>
                    </div>
                  </div>
                ))}
                {!dash.topTechs?.length && (
                  <div className="py-8 text-center text-xs text-slate-400">Chưa có phát sinh trong tháng</div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Tab 2: Detailed Revenue & Vehicle Profit Report */
        <div className="flex-1 overflow-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DateRange from={repFrom} to={repTo} onChange={(f, t) => { setRepFrom(f); setRepTo(t); }} />
            <div className="flex gap-2">
              <button className="btn-success" onClick={exportProfitExcel}>
                <FileSpreadsheet size={16} /> Xuất Excel Báo cáo Lợi nhuận
              </button>
              <button className="btn-primary" onClick={printProfitReport}>
                <Printer size={16} /> In / Xuất PDF Báo cáo Lợi nhuận
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatCard label="Tổng Doanh thu (Có thuế)" value={formatCurrency(revReport.totals?.total_amount)} tone="blue" />
            <StatCard
              label="Thuế VAT (8% + 10%)"
              value={formatCurrency((revReport.totals?.vat_8_amount || 0) + (revReport.totals?.vat_10_amount || 0))}
              sub={`8%: ${formatCurrency(revReport.totals?.vat_8_amount)} • 10%: ${formatCurrency(revReport.totals?.vat_10_amount)}`}
              tone="slate"
            />
            <StatCard label="Giá vốn Phụ tùng" value={formatCurrency(revReport.totals?.total_parts_cost)} tone="amber" />
            <StatCard
              label="Gia công + Hoa hồng Thợ"
              value={formatCurrency((revReport.totals?.total_outsource_cost || 0) + (revReport.totals?.total_tech_commission || 0))}
              sub={`GC: ${formatCurrency(revReport.totals?.total_outsource_cost)} • Thợ: ${formatCurrency(revReport.totals?.total_tech_commission)}`}
              tone="purple"
            />
            <StatCard label="LỢI NHUẬN GỘP THỰC" value={formatCurrency(revReport.totals?.gross_profit)} tone="green" />
          </div>

          <div className="card overflow-hidden">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-36">Vào xưởng</th>
                  <th className="w-36">Hoàn thành QT</th>
                  <th className="w-32">Mã Lệnh</th>
                  <th className="w-28">Biển số</th>
                  <th>Khách hàng</th>
                  <th className="w-28 text-right">Trước thuế</th>
                  <th className="w-24 text-right">VAT 8%/10%</th>
                  <th className="w-28 text-right">Tổng TT</th>
                  <th className="w-28 text-right">Vốn PT</th>
                  <th className="w-24 text-right">Gia công</th>
                  <th className="w-24 text-right">HH Thợ</th>
                  <th className="w-28 text-right">Lãi gộp xe</th>
                </tr>
              </thead>
              <tbody>
                {(revReport.rows || []).map((r: any) => (
                  <tr key={r.id} className="cursor-pointer" onClick={() => onOpenRo(r.id)}>
                    <td className="text-xs text-slate-600">{formatDateTimeVN(r.received_at)}</td>
                    <td className="text-xs font-medium">{formatDateTimeVN(r.completed_at)}</td>
                    <td className="font-mono text-xs font-bold text-blue-700">{r.code}</td>
                    <td className="font-mono font-bold">{r.plate}</td>
                    <td className="font-medium">{r.customer_name}</td>
                    <td className="text-right">{formatCurrency(r.subtotal_before_tax)}</td>
                    <td className="text-right text-xs">{formatCurrency(r.vat_8_amount + r.vat_10_amount)}</td>
                    <td className="text-right font-bold">{formatCurrency(r.total_amount)}</td>
                    <td className="text-right text-slate-600">{formatCurrency(r.total_parts_cost)}</td>
                    <td className="text-right text-purple-700">{formatCurrency(r.total_outsource_cost)}</td>
                    <td className="text-right text-amber-700">{formatCurrency(r.total_tech_commission)}</td>
                    <td className={`text-right font-extrabold ${r.gross_profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {formatCurrency(r.gross_profit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
