export function formatCurrency(value: number | undefined | null): string {
  const num = Number(value || 0);
  return Math.round(num).toLocaleString('vi-VN') + ' đ';
}

export function formatNumber(value: number | undefined | null, maxDecimals = 2): string {
  const num = Number(value || 0);
  return num.toLocaleString('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals
  });
}

export function formatDateVN(dateStr?: string | null): string {
  if (!dateStr) return '';
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

export function formatDateTimeVN(dtStr?: string | null): string {
  if (!dtStr) return '';
  const normalized = dtStr.trim().replace('T', ' ');
  const datePart = formatDateVN(normalized.slice(0, 10));
  const timePart = normalized.length >= 16 ? normalized.slice(11, 16) : '';
  return timePart ? `${timePart} • ${datePart}` : datePart;
}

export function formatWorkshopDuration(receivedAt?: string | null, endAt?: string | null): string {
  if (!receivedAt) return '';
  const parseLocal = (s: string) => {
    const clean = s.trim().replace(' ', 'T');
    const d = new Date(clean.length === 10 ? `${clean}T08:00:00` : clean);
    return d.getTime();
  };
  const startMs = parseLocal(receivedAt);
  const endMs = endAt ? parseLocal(endAt) : Date.now();
  if (isNaN(startMs) || isNaN(endMs)) return '';
  const diffMin = Math.max(1, Math.floor((endMs - startMs) / 60000));
  if (diffMin < 60) return `${diffMin} phút`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) return mins > 0 ? `${hours} giờ ${mins} phút` : `${hours} giờ`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} ngày ${remHours} giờ` : `${days} ngày`;
}

export function nowLocalInputISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function firstDayOfMonthISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function normalizeItemName(name: string): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function stripVietnameseAccents(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function compactPlate(str: string): string {
  return stripVietnameseAccents(str || '')
    .toLowerCase()
    .replace(/[.\-\s/_,]/g, '');
}

/**
 * Smart multi-token search:
 * - Matches exact/substring (with or without Vietnamese accents)
 * - Matches compact license plates / codes without punctuation (e.g. "12345" matches "30H-123.45")
 */
export function matchesSearch(haystack: string, query: string): boolean {
  const q = (query || '').trim().toLowerCase();
  if (!q) return true;
  const hayLower = (haystack || '').toLowerCase();
  const hayPlain = stripVietnameseAccents(hayLower);
  const hayCompact = hayPlain.replace(/[.\-\s/_,]/g, '');
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => {
    const tokPlain = stripVietnameseAccents(tok);
    const tokCompact = tokPlain.replace(/[.\-\s/_,]/g, '');
    return (
      hayLower.includes(tok) ||
      hayPlain.includes(tokPlain) ||
      (tokCompact.length > 0 && hayCompact.includes(tokCompact))
    );
  });
}

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readThreeDigits(num: number, fullGroup: boolean): string {
  const hundred = Math.floor(num / 100);
  const ten = Math.floor((num % 100) / 10);
  const unit = num % 10;
  let res = '';

  if (hundred > 0 || fullGroup) {
    res += DIGITS[hundred] + ' trăm';
  }

  if (ten > 1) {
    res += (res ? ' ' : '') + DIGITS[ten] + ' mươi';
    if (unit === 1) res += ' mốt';
    else if (unit === 4) res += ' tư';
    else if (unit === 5) res += ' lăm';
    else if (unit > 0) res += ' ' + DIGITS[unit];
  } else if (ten === 1) {
    res += (res ? ' ' : '') + 'mười';
    if (unit === 5) res += ' lăm';
    else if (unit > 0) res += ' ' + DIGITS[unit];
  } else if (ten === 0 && unit > 0) {
    if (res) res += ' lẻ';
    res += (res ? ' ' : '') + DIGITS[unit];
  }

  return res.trim();
}

export function moneyToVietnameseWords(amount: number): string {
  const rounded = Math.round(Math.abs(amount || 0));
  if (rounded === 0) return 'Không đồng';

  const units = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ'];
  const groups: number[] = [];
  let temp = rounded;
  while (temp > 0) {
    groups.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g > 0) {
      const full = i < groups.length - 1;
      const text = readThreeDigits(g, full);
      parts.push(text + (units[i] ? ' ' + units[i] : ''));
    }
  }

  const sentence = (amount < 0 ? 'Âm ' : '') + parts.join(' ').replace(/\s+/g, ' ').trim() + ' đồng chẵn';
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

export const RO_STATUS_META: Record<
  string,
  { label: string; badge: string; step: number; shortLabel: string }
> = {
  received: {
    label: '1. Mới tiếp nhận',
    shortLabel: 'Mới tiếp nhận',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    step: 1
  },
  quoted: {
    label: '2. Đã báo giá / Chờ duyệt',
    shortLabel: 'Chờ khách duyệt',
    badge: 'bg-amber-50 text-amber-700 border-amber-300',
    step: 2
  },
  repairing: {
    label: '3. Đang sửa chữa',
    shortLabel: 'Đang sửa chữa',
    badge: 'bg-blue-50 text-blue-700 border-blue-300',
    step: 3
  },
  waiting_parts: {
    label: '4. Chờ phụ tùng',
    shortLabel: 'Chờ phụ tùng',
    badge: 'bg-orange-50 text-orange-700 border-orange-300',
    step: 4
  },
  qc_pending: {
    label: '5. KCS / Chờ nghiệm thu',
    shortLabel: 'Chờ nghiệm thu',
    badge: 'bg-purple-50 text-purple-700 border-purple-300',
    step: 5
  },
  completed: {
    label: '6. Hoàn tất & Quyết toán',
    shortLabel: 'Hoàn tất',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-300',
    step: 6
  },
  cancelled: {
    label: 'Đã hủy',
    shortLabel: 'Đã hủy',
    badge: 'bg-rose-50 text-rose-700 border-rose-300',
    step: 0
  }
};

export const OLD_PARTS_LABELS: Record<string, string> = {
  returned_to_customer: 'Đã bàn giao toàn bộ phụ tùng cũ tháo xe cho Khách hàng mang về',
  kept_at_garage: 'Khách hàng đồng ý bỏ lại phụ tùng cũ cho Gara thu gom xử lý / hủy',
  insurance_collected: 'Đơn vị Bảo hiểm / Đối tác giám định thu hồi phụ tùng cũ'
};
