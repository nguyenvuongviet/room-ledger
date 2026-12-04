import type { YearMonth } from "@/types";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface VietnamDateParts extends YearMonth {
  day: number;
}

/**
 * Returns current calendar year, month (1..12), and day in Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7).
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

export function getVietnamYearMonth(date: Date = new Date()): YearMonth {
  const { year, month } = getVietnamDateParts(date);
  return { year, month };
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
