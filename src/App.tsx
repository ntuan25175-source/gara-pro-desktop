import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  Package,
  Users,
  Truck,
  Wallet,
  Settings,
  Wrench
} from 'lucide-react';
import { api } from './api';
import { GarageProfile, PrintDocType, PrintTemplateConfig, Vehicle } from './types';
import { ConfirmProvider, ToastProvider } from './components/ui';
import { DEFAULT_PROFILE, DEFAULT_TEMPLATES } from './utils/print';
import { DashboardPage } from './pages/DashboardPage';
import { RepairOrdersPage } from './pages/RepairOrdersPage';
import { InventoryPage } from './pages/InventoryPage';
import { CustomersVehiclesPage } from './pages/CustomersVehiclesPage';
import { SuppliersTechsPage } from './pages/SuppliersTechsPage';
import { DebtPage } from './pages/DebtPage';
import { SettingsPage } from './pages/SettingsPage';

type NavKey =
  | 'dashboard'
  | 'repair_orders'
  | 'inventory'
  | 'customers'
  | 'suppliers_techs'
  | 'debt'
  | 'settings';

export default function App() {
  const [nav, setNav] = useState<NavKey>('dashboard');
  const [visited, setVisited] = useState<Record<NavKey, boolean>>({
    dashboard: true,
    repair_orders: false,
    inventory: false,
    customers: false,
    suppliers_techs: false,
    debt: false,
    settings: false
  });

  const switchNav = (next: NavKey) => {
    setVisited((prev) => (prev[next] ? prev : { ...prev, [next]: true }));
    setNav(next);
    window.dispatchEvent(new CustomEvent('garapro:refresh', { detail: next }));
  };
  const [profile, setProfile] = useState<GarageProfile>(DEFAULT_PROFILE);
  const [templates, setTemplates] = useState<Record<PrintDocType, PrintTemplateConfig>>(DEFAULT_TEMPLATES);
  const [ready, setReady] = useState(false);

  // Cross-page navigation state
  const [openRoId, setOpenRoId] = useState<number | null>(null);
  const [prefillVehicle, setPrefillVehicle] = useState<Vehicle | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [savedProfile, savedTemplates] = await Promise.all([
          api<Partial<GarageProfile>>('getSetting', 'profile', {}),
          api<Partial<Record<PrintDocType, PrintTemplateConfig>>>('getSetting', 'print_templates', {})
        ]);
        setProfile({ ...DEFAULT_PROFILE, ...(savedProfile || {}) });
        const merged = { ...DEFAULT_TEMPLATES };
        if (savedTemplates) {
          for (const k of Object.keys(DEFAULT_TEMPLATES) as PrintDocType[]) {
            if (savedTemplates[k]) merged[k] = { ...DEFAULT_TEMPLATES[k], ...savedTemplates[k] };
          }
        }
        setTemplates(merged);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const handleSaveProfile = async (next: GarageProfile) => {
    setProfile(next);
    await api('setSetting', 'profile', next);
  };

  const handleSaveTemplates = async (next: Record<PrintDocType, PrintTemplateConfig>) => {
    setTemplates(next);
    await api('setSetting', 'print_templates', next);
  };

  const navItems: { key: NavKey; label: string; sub: string; icon: React.ReactNode }[] = [
    { key: 'dashboard', label: 'Tổng quan & Báo cáo', sub: 'Doanh thu, Lãi gộp xe', icon: <LayoutDashboard size={18} /> },
    { key: 'repair_orders', label: 'Lệnh SC & Báo giá', sub: 'Tiến độ, Nghiệm thu, QT', icon: <ClipboardList size={18} /> },
    { key: 'inventory', label: 'Kho Phụ tùng (X-N-T)', sub: 'Nhập XML/Excel, Kiểm kê', icon: <Package size={18} /> },
    { key: 'customers', label: 'Khách hàng & Lịch sử Xe', sub: 'Tra cứu biển số, ODO', icon: <Users size={18} /> },
    { key: 'debt', label: 'Công nợ & In đối chiếu', sub: 'Khách hàng & Nhà cung cấp', icon: <Wallet size={18} /> },
    { key: 'suppliers_techs', label: 'Nhà cung cấp & Thợ', sub: 'Gia công & Hoa hồng KTV', icon: <Truck size={18} /> },
    { key: 'settings', label: 'Cài đặt Gara & Mẫu in', sub: 'Logo, Tải mẫu phiếu, Sao lưu', icon: <Settings size={18} /> }
  ];

  return (
    <ToastProvider>
      <ConfirmProvider>
        <div className="flex h-screen w-screen overflow-hidden bg-slate-100">
          {/* Left Sidebar */}
          <aside className="flex w-60 shrink-0 flex-col bg-slate-900 text-slate-200 shadow-xl">
            <div className="flex items-center gap-2.5 border-b border-slate-800 px-4 py-3.5">
              {profile.logoDataUrl ? (
                <img src={profile.logoDataUrl} alt="logo" className="h-9 w-9 rounded bg-white object-contain p-0.5" />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow">
                  <Wrench size={18} />
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold tracking-tight text-white">{profile.name}</div>
                <div className="truncate text-[11px] text-slate-400">GaraPro Desktop ERP</div>
              </div>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
              {navItems.map((item) => {
                const active = nav === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => switchNav(item.key)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition ${
                      active
                        ? 'bg-blue-600 text-white shadow-md'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold leading-tight">{item.label}</div>
                      <div className={`truncate text-[11px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                        {item.sub}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-800 px-4 py-2.5 text-[11px] text-slate-400">
              <div>VAT mặc định: <b className="text-slate-200">{profile.defaultVatRate ?? 8}%</b> (Tự nhớ mặt hàng)</div>
              <div>Chạy 100% Offline • Tự sao lưu hàng ngày</div>
            </div>
          </aside>

          {/* Main Content Area (keep visited tabs mounted for 0ms instant tab switching) */}
          <main className="flex-1 min-w-0 overflow-hidden bg-slate-50">
            {ready && (
              <>
                {visited.dashboard && (
                  <div className={nav === 'dashboard' ? 'h-full w-full' : 'hidden'}>
                    <DashboardPage
                      profile={profile}
                      onNavigate={(p) => switchNav(p as NavKey)}
                      onOpenRo={(id) => {
                        setOpenRoId(id);
                        switchNav('repair_orders');
                      }}
                    />
                  </div>
                )}
                {visited.repair_orders && (
                  <div className={nav === 'repair_orders' ? 'h-full w-full' : 'hidden'}>
                    <RepairOrdersPage
                      profile={profile}
                      templates={templates}
                      openRoId={openRoId}
                      prefillVehicle={prefillVehicle}
                      onClearExternalTrigger={() => {
                        setOpenRoId(null);
                        setPrefillVehicle(null);
                      }}
                    />
                  </div>
                )}
                {visited.inventory && (
                  <div className={nav === 'inventory' ? 'h-full w-full' : 'hidden'}>
                    <InventoryPage profile={profile} templates={templates} />
                  </div>
                )}
                {visited.customers && (
                  <div className={nav === 'customers' ? 'h-full w-full' : 'hidden'}>
                    <CustomersVehiclesPage
                      profile={profile}
                      onOpenRepairOrder={(id) => {
                        setOpenRoId(id);
                        switchNav('repair_orders');
                      }}
                      onCreateRoForVehicle={(v) => {
                        setPrefillVehicle(v);
                        switchNav('repair_orders');
                      }}
                    />
                  </div>
                )}
                {visited.suppliers_techs && (
                  <div className={nav === 'suppliers_techs' ? 'h-full w-full' : 'hidden'}>
                    <SuppliersTechsPage profile={profile} templates={templates} />
                  </div>
                )}
                {visited.debt && (
                  <div className={nav === 'debt' ? 'h-full w-full' : 'hidden'}>
                    <DebtPage profile={profile} templates={templates} />
                  </div>
                )}
                {visited.settings && (
                  <div className={nav === 'settings' ? 'h-full w-full' : 'hidden'}>
                    <SettingsPage
                      profile={profile}
                      templates={templates}
                      onSaveProfile={handleSaveProfile}
                      onSaveTemplates={handleSaveTemplates}
                    />
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </ConfirmProvider>
    </ToastProvider>
  );
}
