import type { YearMonth } from "@/types";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface VietnamDateParts extends YearMonth {
  day: number;
}

export interface DailyGroup<T> {
  dayKey: string;
  dayLabel: string;
  items: T[];
}

const VN_WEEKDAYS = [
  "Chủ nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
] as const;

function getShiftedVietnamDate(isoString: string): Date | null {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + VN_OFFSET_MS);
}

/**
 * Returns calendar year, month (1..12), and day in Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7).
 * Uses UTC+7 fixed offset arithmetic so SSR and client hydration never disagree due to host locale/TZ.
 */
export function getVietnamDateParts(date: Date = new Date()): VietnamDateParts {
  const shifted = new Date(date.getTime() + VN_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/**
 * Builds a timestamp on a chosen Vietnam calendar day while preserving the
 * current Vietnam time. A date-only choice therefore sorts and displays on
 * the selected day instead of shifting across UTC boundaries.
 */
export function getVietnamDateTimeOnDay(
  dayKey: string,
  now: Date = new Date(),
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthLengths = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  if (month < 1 || month > 12 || day < 1 || day > monthLengths[month - 1]) {
    return null;
  }

  const currentVietnamTime = new Date(now.getTime() + VN_OFFSET_MS);
  const hours = String(currentVietnamTime.getUTCHours()).padStart(2, "0");
  const minutes = String(currentVietnamTime.getUTCMinutes()).padStart(2, "0");
  const seconds = String(currentVietnamTime.getUTCSeconds()).padStart(2, "0");
  const milliseconds = String(currentVietnamTime.getUTCMilliseconds()).padStart(
    3,
    "0",
  );

  return `${dayKey}T${hours}:${minutes}:${seconds}.${milliseconds}+07:00`;
}

export function getVietnamYearMonth(date: Date = new Date()): YearMonth {
  const { year, month } = getVietnamDateParts(date);
  return { year, month };
}

export function getCurrentVNMonthYear(date: Date = new Date()): {
  month: number;
  year: number;
  label: string;
} {
  const { year, month } = getVietnamDateParts(date);
  return { month, year, label: `Tháng ${month}/${year}` };
}

export function compareYearMonth(a: YearMonth, b: YearMonth): number {
  return a.year * 12 + a.month - (b.year * 12 + b.month);
}

export function isSameYearMonth(a: YearMonth, b: YearMonth): boolean {
  return a.year === b.year && a.month === b.month;
}

export function formatYearMonthKey(ym: YearMonth): string {
  return `${ym.year}-${String(ym.month).padStart(2, "0")}`;
}

export function parseYearMonthKey(key: string): YearMonth | null {
  const match = /^(\d{4})-(\d{1,2})$/.exec(key.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  return { year, month };
}

/**
 * Canonical display label: `Tháng MM/YYYY` (zero-padded month).
 */
export function formatMonthLabelPadded(ym: YearMonth): string {
  return `Tháng ${String(ym.month).padStart(2, "0")}/${ym.year}`;
}

/**
 * Canonical DB cycle name matching historical rows: `Tháng M/YYYY`.
 */
export function formatCycleStorageName(ym: YearMonth): string {
  return `Tháng ${ym.month}/${ym.year}`;
}

/**
 * Extracts YearMonth from cycle names like `Tháng 12/2026`, `Tháng 01/2027`, `1/2027`, or `2026-12`.
 * Falls back to `created_at` in Vietnam timezone for legacy custom names like `Kỳ 1`.
 */
export function parseCycleYearMonth(
  name: string | null | undefined,
  fallbackIso?: string | null,
): YearMonth {
  const raw = (name ?? "").trim();

  const slashMatch = /(?:Tháng\s*)?(\d{1,2})\s*\/\s*(\d{4})/i.exec(raw);
  if (slashMatch) {
    const month = Number.parseInt(slashMatch[1], 10);
    const year = Number.parseInt(slashMatch[2], 10);
    if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
      return { year, month };
    }
  }

  const dashMatch = /(\d{4})-(\d{1,2})/.exec(raw);
  if (dashMatch) {
    const year = Number.parseInt(dashMatch[1], 10);
    const month = Number.parseInt(dashMatch[2], 10);
    if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
      return { year, month };
    }
  }

  if (fallbackIso) {
    const d = new Date(fallbackIso);
    if (!Number.isNaN(d.getTime())) {
      return getVietnamYearMonth(d);
    }
  }

  return getVietnamYearMonth();
}

/**
 * Returns `YYYY-MM-DD` date key in Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7).
 */
export function getVietnamDateKey(isoString: string): string {
  const shifted = getShiftedVietnamDate(isoString);
  const parts = shifted
    ? {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
      }
    : getVietnamDateParts();
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

/**
 * Returns `HH:mm` in Vietnam timezone (UTC+7).
 */
export function formatVNTime(isoString: string): string {
  const shifted = getShiftedVietnamDate(isoString);
  if (!shifted) return "";
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Returns `DD-MM, HH:mm` in Vietnam timezone (UTC+7), SSR-safe with zero local timezone drift.
 */
export function formatVNShortDateTime(isoString: string): string {
  const shifted = getShiftedVietnamDate(isoString);
  if (!shifted) return "";
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const min = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${dd}-${mm}, ${hh}:${min}`;
}

/**
 * Formats natural Vietnamese day group key + label relative to `todayParts` (UTC+7):
 * `{ dayKey: 'YYYY-MM-DD', label: 'Hôm nay • DD/MM' | 'Hôm qua • DD/MM' | 'Thứ X, DD/MM' }`.
 */
export function formatVNDayHeader(
  isoOrDateKey: string,
  todayParts: VietnamDateParts | null = null,
): { dayKey: string; label: string } {
  const isDateKey = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDateKey);
  const dayKey = isDateKey ? isoOrDateKey : getVietnamDateKey(isoOrDateKey);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return { dayKey, label: dayKey };

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const ddmm = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`;

  if (todayParts) {
    const todayKey = `${todayParts.year}-${String(todayParts.month).padStart(2, "0")}-${String(todayParts.day).padStart(2, "0")}`;
    if (dayKey === todayKey) {
      return { dayKey, label: `Hôm nay • ${ddmm}` };
    }

    const yestDate = new Date(
      Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day - 1),
    );
    const yestKey = `${yestDate.getUTCFullYear()}-${String(yestDate.getUTCMonth() + 1).padStart(2, "0")}-${String(yestDate.getUTCDate()).padStart(2, "0")}`;
    if (dayKey === yestKey) {
      return { dayKey, label: `Hôm qua • ${ddmm}` };
    }
  }

  const weekdayIdx = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekdayLabel = VN_WEEKDAYS[weekdayIdx] ?? "Ngày";
  return { dayKey, label: `${weekdayLabel}, ${ddmm}` };
}

/**
 * Groups an already-sorted item list by Vietnam calendar day (UTC+7) preserving input order.
 */
export function groupItemsByVNDay<T>(
  items: T[],
  getDate: (item: T) => string,
  todayParts: VietnamDateParts | null = null,
): DailyGroup<T>[] {
  const groups: DailyGroup<T>[] = [];
  const groupMap = new Map<string, DailyGroup<T>>();

  for (const item of items) {
    const { dayKey, label } = formatVNDayHeader(getDate(item), todayParts);
    let group = groupMap.get(dayKey);
    if (!group) {
      group = { dayKey, dayLabel: label, items: [] };
      groupMap.set(dayKey, group);
      groups.push(group);
    }
    group.items.push(item);
  }

  return groups;
}
