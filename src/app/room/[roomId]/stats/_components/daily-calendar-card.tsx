"use client";

import { formatMonthLabelPadded, getVietnamDateKey } from "@/lib/date";
import { formatCompactVND, formatVND } from "@/lib/format";
import type { ExpenseItem, YearMonth } from "@/types";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";

interface DailyCalendarCardProps {
  month: YearMonth;
  expenses: ExpenseItem[];
  onSelectDay: (dayKey: string) => void;
}

interface DaySummary {
  amount: number;
  count: number;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function getDaysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Returns Monday-first weekday offset for the first day, without local timezone rules. */
function getMonthStartOffset(year: number, month: number): number {
  let adjustedYear = year;
  let adjustedMonth = month;
  if (adjustedMonth < 3) {
    adjustedMonth += 12;
    adjustedYear -= 1;
  }

  const yearOfCentury = adjustedYear % 100;
  const zeroBasedCentury = Math.floor(adjustedYear / 100);
  const zellerWeekday =
    (1 +
      Math.floor((13 * (adjustedMonth + 1)) / 5) +
      yearOfCentury +
      Math.floor(yearOfCentury / 4) +
      Math.floor(zeroBasedCentury / 4) +
      5 * zeroBasedCentury) %
    7;

  return (zellerWeekday + 5) % 7;
}

export function DailyCalendarCard({
  month,
  expenses,
  onSelectDay,
}: DailyCalendarCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const summariesByDay = useMemo(() => {
    const summaries = new Map<string, DaySummary>();
    const monthPrefix = `${month.year}-${String(month.month).padStart(2, "0")}-`;

    for (const expense of expenses) {
      const dayKey = getVietnamDateKey(expense.spent_at || expense.created_at);
      if (!dayKey.startsWith(monthPrefix)) continue;

      const summary = summaries.get(dayKey) ?? { amount: 0, count: 0 };
      summary.amount += expense.total_amount;
      summary.count += 1;
      summaries.set(dayKey, summary);
    }

    return summaries;
  }, [expenses, month.year, month.month]);

  const monthSummary = useMemo(() => {
    let amount = 0;
    for (const summary of summariesByDay.values()) {
      amount += summary.amount;
    }
    return { amount, days: summariesByDay.size };
  }, [summariesByDay]);

  const calendarDays = useMemo(() => {
    const offset = getMonthStartOffset(month.year, month.month);
    const daysInMonth = getDaysInMonth(month.year, month.month);
    const maxDailyAmount = Math.max(
      ...Array.from(summariesByDay.values(), (summary) => summary.amount),
      0,
    );

    return Array.from({ length: offset + daysInMonth }, (_, index) => {
      const day = index - offset + 1;
      if (day < 1) return null;

      const dayKey = `${month.year}-${String(month.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const summary = summariesByDay.get(dayKey);
      const intensity =
        summary && maxDailyAmount > 0 ? summary.amount / maxDailyAmount : 0;

      return { day, dayKey, summary, intensity };
    });
  }, [month.year, month.month, summariesByDay]);

  return (
    <section className="glass-card overflow-hidden p-4">
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls="daily-expense-calendar"
        onClick={() => setIsExpanded((expanded) => !expanded)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-[#007AFF]">
              <CalendarDays className="h-4 w-4" />
            </span>
            Tổng chi theo ngày
          </span>
          <span className="mt-1.5 block pl-10 text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700">
              {monthSummary.days} ngày có chi
            </span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="font-semibold tabular-nums text-sky-700">
              {formatVND(monthSummary.amount)}
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/80 bg-white/70 py-1.5 pl-2.5 pr-2 text-right shadow-sm">
          <span className="text-[10px] font-semibold text-slate-600">
            {formatMonthLabelPadded(month)}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-500 transition-transform ${
              isExpanded ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {isExpanded && (
        <div
          id="daily-expense-calendar"
          className="mt-4 grid grid-cols-7 gap-x-1.5 gap-y-2 text-center"
        >
          {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((weekday) => (
            <span
              key={weekday}
              className="pb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400"
            >
              {weekday}
            </span>
          ))}

          {calendarDays.map((item, index) => {
            if (!item) {
              return <span key={`blank-${index}`} aria-hidden="true" />;
            }

            const summary = item.summary;
            const hasExpenses = summary !== undefined;
            const intensityClass =
              item.intensity >= 0.75
                ? "border-sky-300 bg-sky-100/90 shadow-sm shadow-sky-900/5"
                : item.intensity >= 0.4
                  ? "border-sky-200 bg-sky-50/90"
                  : "border-sky-100/90 bg-white/85";
            const content = (
              <>
                <span
                  className={`text-xs font-bold leading-none tabular-nums ${
                    hasExpenses ? "text-slate-900" : "text-slate-600"
                  }`}
                >
                  {item.day}
                </span>
                {hasExpenses ? (
                  <>
                    <span className="max-w-full truncate text-[10px] font-bold leading-tight tabular-nums text-sky-700">
                      {formatCompactVND(summary.amount)}
                    </span>
                    <span className="text-[9px] leading-tight text-slate-500">
                      {summary.count} khoản
                    </span>
                  </>
                ) : (
                  <span className="mt-0.5 h-1 w-1 rounded-full bg-slate-200" />
                )}
              </>
            );

            return hasExpenses ? (
              <button
                key={item.dayKey}
                type="button"
                onClick={() => onSelectDay(item.dayKey)}
                aria-label={`Ngày ${item.day}, ${summary.count} khoản, tổng ${formatCompactVND(summary.amount)}`}
                className={`flex min-h-15 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-0.5 py-1.5 transition duration-150 hover:-translate-y-0.5 hover:border-sky-300 hover:bg-white hover:shadow-md hover:shadow-sky-900/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:translate-y-0 active:scale-[0.97] ${intensityClass}`}
              >
                {content}
              </button>
            ) : (
              <div
                key={item.dayKey}
                className="flex min-h-15 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-1.5"
              >
                {content}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
