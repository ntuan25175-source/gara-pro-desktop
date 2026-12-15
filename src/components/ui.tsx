import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, CheckCircle2, Info, Search, ChevronDown } from 'lucide-react';
import { compactPlate, matchesSearch } from '../utils/format';

// ============================================================
// Toast
// ============================================================
type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}
const ToastCtx = createContext<{ notify: (message: string, kind?: ToastKind) => void }>({ notify: () => undefined });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const notify = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, kind, message }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), kind === 'error' ? 6000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={{ notify }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex w-96 flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm shadow-lg ${
              t.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : t.kind === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-blue-200 bg-blue-50 text-blue-800'
            }`}
          >
            {t.kind === 'success' ? (
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            ) : t.kind === 'error' ? (
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            ) : (
              <Info size={18} className="mt-0.5 shrink-0" />
            )}
            <span className="selectable whitespace-pre-line">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ============================================================
// Confirm dialog
// ============================================================
interface ConfirmOptions {
  title?: string;
  message: React.ReactNode;
  confirmText?: string;
  danger?: boolean;
}
const ConfirmCtx = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback(
    (o: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...o, resolve })),
    []
  );
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {state && (
        <Modal title={state.title || 'Xác nhận'} onClose={() => close(false)} width="max-w-md">
          <div className="p-5 text-sm text-slate-700">{state.message}</div>
          <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
            <button className="btn-outline" onClick={() => close(false)}>
              Hủy bỏ
            </button>
            <button autoFocus className={state.danger ? 'btn-danger' : 'btn-primary'} onClick={() => close(true)}>
              {state.confirmText || 'Đồng ý'}
            </button>
          </div>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

// ============================================================
// Modal
// ============================================================
export function Modal({
  title,
  children,
  onClose,
  width = 'max-w-3xl',
  footer,
  fullHeight
}: {
  title: React.ReactNode;
  children: React.ReactNode;
  onClose: () => void;
  width?: string;
  footer?: React.ReactNode;
  fullHeight?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div
        className={`flex w-full ${width} flex-col overflow-hidden rounded-xl bg-white shadow-xl ${
          fullHeight ? 'h-[94vh]' : 'max-h-[94vh]'
        }`}
      >
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h3 className="text-base font-semibold text-slate-800">{title}</h3>
          <button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

// ============================================================
// Form helpers
// ============================================================
export function Field({
  label,
  children,
  className = '',
  hint
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  hint?: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

/** Number input that shows thousand separators (vi-VN) and allows decimals */
export function NumberInput({
  value,
  onChange,
  className = 'input text-right',
  decimals = 2,
  placeholder,
  disabled,
  autoFocus,
  onKeyDown,
  onBlur
}: {
  value: number | null | undefined;
  onChange: (v: number) => void;
  className?: string;
  decimals?: number;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState('');
  const display = useMemo(() => {
    const n = Number(value || 0);
    if (!n && value !== 0) return '';
    return n.toLocaleString('vi-VN', { maximumFractionDigits: decimals });
  }, [value, decimals]);
  return (
    <input
      className={className}
      disabled={disabled}
      autoFocus={autoFocus}
      placeholder={placeholder}
      value={focused ? text : value === null || value === undefined ? '' : display}
      onFocus={(e) => {
        setFocused(true);
        const n = Number(value || 0);
        setText(n ? String(n).replace('.', ',') : '');
        setTimeout(() => e.target.select(), 0);
      }}
      onBlur={() => {
        setFocused(false);
        onBlur?.();
      }}
      onKeyDown={onKeyDown}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        onChange(parseVnNumber(raw));
      }}
    />
  );
}

export function parseVnNumber(raw: any): number {
  if (typeof raw === 'number') return raw;
  let s = String(raw ?? '')
    .trim()
    .replace(/\s|đ|vnd|VNĐ|VND/gi, '');
  if (!s) return 0;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // whichever is last is decimal separator
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length !== 3) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) s = s.replace(/\./g, '');
  }
  const n = parseFloat(s.replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? 0 : n;
}

// ============================================================
// VAT quick picker (0 / 8 / 10)
// ============================================================
export function VatPicker({
  value,
  onChange,
  compact = true,
  disabled
}: {
  value: number;
  onChange: (v: number) => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  const options = [0, 8, 10];
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-slate-300 bg-white">
      {options.map((o) => {
        const active = Number(value) === o;
        return (
          <button
            key={o}
            type="button"
            disabled={disabled}
            tabIndex={-1}
            onClick={() => onChange(o)}
            className={`${compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'} font-semibold transition ${
              active
                ? o === 10
                  ? 'bg-orange-500 text-white'
                  : o === 8
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-600 text-white'
                : 'text-slate-500 hover:bg-slate-100'
            } ${o !== 0 ? 'border-l border-slate-300' : ''}`}
          >
            {o}%
          </button>
        );
      })}
    </div>
  );
}

// ============================================================
// Floating Portal Position Helper (prevents overflow-auto table clipping even with 1 row!)
// ============================================================
function useFloatingPosition(open: boolean, triggerRef: React.RefObject<HTMLElement | null>, desiredMinWidth = 320) {
  const [style, setStyle] = useState<React.CSSProperties>({ position: 'fixed', top: -9999, left: -9999, zIndex: 9999 });

  const update = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(rect.width, desiredMinWidth);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 12));
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;

    if (spaceBelow < 240 && spaceAbove > spaceBelow) {
      setStyle({
        position: 'fixed',
        left,
        bottom: window.innerHeight - rect.top + 4,
        width,
        maxHeight: Math.min(288, Math.max(120, spaceAbove)),
        zIndex: 9999
      });
    } else {
      setStyle({
        position: 'fixed',
        left,
        top: rect.bottom + 4,
        width,
        maxHeight: Math.min(288, Math.max(120, spaceBelow)),
        zIndex: 9999
      });
    }
  }, [triggerRef, desiredMinWidth]);

  useLayoutEffect(() => {
    if (!open) return;
    update();
    const raf = requestAnimationFrame(update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, update]);

  return style;
}

// ============================================================
// Searchable select / combobox
// ============================================================
export interface ComboOption {
  value: any;
  label: string;
  sub?: string;
  right?: string;
  data?: any;
}

export function Combobox({
  options,
  value,
  onChange,
  placeholder = 'Chọn...',
  className = '',
  allowClear = true,
  disabled,
  onCreate,
  createLabel
}: {
  options: ComboOption[];
  value: any;
  onChange: (value: any, option?: ComboOption) => void;
  placeholder?: string;
  className?: string;
  allowClear?: boolean;
  disabled?: boolean;
  onCreate?: (text: string) => void;
  createLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const floatStyle = useFloatingPosition(open, ref, 340);

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const k = q.trim();
    if (!k) return options.slice(0, 200);
    const kCompact = compactPlate(k);
    return options
      .filter((o) => matchesSearch(`${o.label} ${o.sub || ''} ${o.right || ''}`, k))
      .sort((a, b) => {
        const aLabel = compactPlate(a.label);
        const bLabel = compactPlate(b.label);
        const aScore = aLabel === kCompact ? 3 : aLabel.endsWith(kCompact) || aLabel.startsWith(kCompact) ? 2 : aLabel.includes(kCompact) ? 1 : 0;
        const bScore = bLabel === kCompact ? 3 : bLabel.endsWith(kCompact) || bLabel.startsWith(kCompact) ? 2 : bLabel.includes(kCompact) ? 1 : 0;
        return bScore - aScore;
      })
      .slice(0, 200);
  }, [q, options]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const pick = (o: ComboOption) => {
    onChange(o.value, o);
    setOpen(false);
    setQ('');
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        className="input flex items-center justify-between text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`truncate ${selected ? '' : 'text-slate-400'}`}>{selected ? selected.label : placeholder}</span>
        <ChevronDown size={16} className="shrink-0 text-slate-400" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={floatStyle}
            className="flex flex-col overflow-hidden rounded-md border border-slate-300 bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-center gap-2 border-b px-2.5 py-1.5">
              <Search size={14} className="text-slate-400" />
              <input
                autoFocus
                className="w-full text-sm outline-none"
                placeholder="Gõ để tìm..."
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setHi(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHi((h) => Math.min(h + 1, filtered.length - 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHi((h) => Math.max(h - 1, 0));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filtered[hi]) pick(filtered[hi]);
                    else if (onCreate && q.trim()) {
                      onCreate(q.trim());
                      setOpen(false);
                      setQ('');
                    }
                  } else if (e.key === 'Escape') {
                    setOpen(false);
                  }
                }}
              />
            </div>
            <div className="min-h-0 flex-1 overflow-auto py-1">
              {allowClear && value && (
                <div
                  className="cursor-pointer px-3 py-1.5 text-xs text-slate-400 hover:bg-slate-50"
                  onClick={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                >
                  — Bỏ chọn —
                </div>
              )}
              {filtered.map((o, i) => (
                <div
                  key={String(o.value)}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => pick(o)}
                  className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm ${
                    i === hi ? 'bg-blue-50' : ''
                  } ${o.value === value ? 'font-semibold text-blue-700' : ''}`}
                >
                  <div className="min-w-0">
                    <div className="truncate">{o.label}</div>
                    {o.sub && <div className="truncate text-xs text-slate-400">{o.sub}</div>}
                  </div>
                  {o.right && <div className="shrink-0 text-xs text-slate-500">{o.right}</div>}
                </div>
              ))}
              {!filtered.length && !onCreate && (
                <div className="px-3 py-3 text-center text-xs text-slate-400">Không tìm thấy</div>
              )}
              {onCreate && q.trim() && (
                <div
                  className="cursor-pointer border-t px-3 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50"
                  onClick={() => {
                    onCreate(q.trim());
                    setOpen(false);
                    setQ('');
                  }}
                >
                  + {createLabel || 'Tạo mới'}: "{q.trim()}"
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

/** Free-text input with suggestion dropdown rendered via body Portal so 1-row tables never clip it */
export function AutocompleteInput({
  value,
  onChange,
  onPick,
  options,
  placeholder,
  className = 'input-sm',
  autoFocus,
  disabled
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (o: ComboOption) => void;
  options: ComboOption[];
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const floatStyle = useFloatingPosition(open, ref, 520);

  const filtered = useMemo(() => {
    const k = (value || '').trim();
    if (!k) return options.slice(0, 40);
    const kCompact = compactPlate(k);
    return options
      .filter((o) => matchesSearch(`${o.label} ${o.sub || ''}`, k))
      .sort((a, b) => {
        const aLabel = compactPlate(a.label);
        const bLabel = compactPlate(b.label);
        const aScore = aLabel === kCompact ? 4 : aLabel.endsWith(kCompact) ? 3 : aLabel.startsWith(kCompact) ? 2 : aLabel.includes(kCompact) ? 1 : 0;
        const bScore = bLabel === kCompact ? 4 : bLabel.endsWith(kCompact) ? 3 : bLabel.startsWith(kCompact) ? 2 : bLabel.includes(kCompact) ? 1 : 0;
        return bScore - aScore;
      })
      .slice(0, 40);
  }, [value, options]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <input
        autoFocus={autoFocus}
        disabled={disabled}
        className={className}
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          setHi(0);
        }}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHi(0);
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            setOpen(true);
            return;
          }
          if (!open) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHi((h) => Math.min(h + 1, Math.max(0, filtered.length - 1)));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === 'Enter' && filtered[hi]) {
            e.preventDefault();
            onPick(filtered[hi]);
            setOpen(false);
          } else if (e.key === 'Escape' || e.key === 'Tab') {
            setOpen(false);
          }
        }}
      />
      {open &&
        filtered.length > 0 &&
        createPortal(
          <div
            ref={menuRef}
            style={floatStyle}
            className="overflow-auto rounded-md border border-slate-300 bg-white py-1 shadow-2xl"
          >
            {filtered.map((o, i) => (
              <div
                key={String(o.value) + i}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onPick(o);
                  setOpen(false);
                }}
                className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-sm ${
                  i === hi ? 'bg-blue-50 ring-1 ring-inset ring-blue-200' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">{o.label}</div>
                  {o.sub && <div className="truncate text-xs text-slate-500">{o.sub}</div>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {o.right && <div className="text-right text-xs font-medium text-blue-700">{o.right}</div>}
                  {i === hi && (
                    <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">↵ Chọn</span>
                  )}
                </div>
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}

// ============================================================
// Layout helpers
// ============================================================
export function PageHeader({
  title,
  subtitle,
  actions,
  icon
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-6 py-3">
      <div className="flex items-center gap-3">
        {icon && <div className="rounded-lg bg-blue-50 p-2 text-blue-600">{icon}</div>}
        <div>
          <h1 className="text-lg font-bold text-slate-800">{title}</h1>
          {subtitle && <div className="text-xs text-slate-500">{subtitle}</div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

export function useDebouncedValue<T>(value: T, delay = 220): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

export function SearchBox({
  value,
  onChange,
  placeholder = 'Tìm kiếm...',
  className = 'w-72'
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => {
    setLocal(value);
  }, [value]);
  useEffect(() => {
    if (local === value) return;
    if (local === '') {
      onChange('');
      return;
    }
    const timer = setTimeout(() => onChange(local), 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local]);

  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="absolute left-2.5 top-2.5 text-slate-400" />
      <input
        className="input pl-8"
        value={local}
        placeholder={placeholder}
        onChange={(e) => setLocal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onChange(local);
        }}
      />
    </div>
  );
}

export function EmptyState({ text, icon }: { text: string; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-14 text-slate-400">
      {icon}
      <div className="text-sm">{text}</div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  tone = 'blue',
  onClick
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: 'blue' | 'green' | 'amber' | 'rose' | 'purple' | 'slate';
  onClick?: () => void;
}) {
  const tones: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
    purple: 'bg-purple-50 text-purple-600',
    slate: 'bg-slate-100 text-slate-600'
  };
  return (
    <div className={`card p-4 ${onClick ? 'cursor-pointer hover:border-blue-300 hover:shadow' : ''}`} onClick={onClick}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
          <div className="mt-1 truncate text-xl font-bold text-slate-800">{value}</div>
          {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
        </div>
        {icon && <div className={`rounded-lg p-2 ${tones[tone]}`}>{icon}</div>}
      </div>
    </div>
  );
}

export function useAsync<T>(fn: () => Promise<T>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { notify } = useToast();
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const d = await fn();
      setData(d);
      setError('');
    } catch (e: any) {
      setError(e.message);
      notify(e.message, 'error');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, loading, error, reload, setData };
}

export function DateRange({
  from,
  to,
  onChange
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const setPreset = (p: string) => {
    const d = new Date();
    const iso = (x: Date) =>
      `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    if (p === 'month') onChange(iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(d));
    if (p === 'prev') onChange(iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0)));
    if (p === 'quarter') {
      const q = Math.floor(d.getMonth() / 3);
      onChange(iso(new Date(d.getFullYear(), q * 3, 1)), iso(d));
    }
    if (p === 'year') onChange(iso(new Date(d.getFullYear(), 0, 1)), iso(d));
  };
  return (
    <div className="flex items-center gap-1.5">
      <input type="date" className="input w-36" value={from} onChange={(e) => onChange(e.target.value, to)} />
      <span className="text-slate-400">→</span>
      <input type="date" className="input w-36" value={to} onChange={(e) => onChange(from, e.target.value)} />
      <select className="input w-28" value="" onChange={(e) => setPreset(e.target.value)}>
        <option value="">Nhanh...</option>
        <option value="month">Tháng này</option>
        <option value="prev">Tháng trước</option>
        <option value="quarter">Quý này</option>
        <option value="year">Năm nay</option>
      </select>
    </div>
  );
}
