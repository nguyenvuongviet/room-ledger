"use client";

import { formatMonthLabelPadded, getVietnamDateParts } from "@/lib/date";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";

interface DatePickerProps {
  value: string;
  disabled?: boolean;
  compact?: boolean;
  allowPastDates?: boolean;
  todayKey?: string;
  placeholder?: string;
  dialogTitle?: string;
  dialogDescription?: string;
  onChange: (value: string) => void;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function getDaysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Monday-first offset, calculated without browser-local date parsing. */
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

function getDateParts(
  value: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > getDaysInMonth(year, month)) {
    return null;
  }

  return { year, month, day };
}

function toDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDateLabel(value: string): string {
  const date = getDateParts(value);
  if (!date) return "";
  return `${String(date.day).padStart(2, "0")}/${String(date.month).padStart(2, "0")}/${date.year}`;
}

export function DatePicker({
  value,
  disabled = false,
  compact = false,
  allowPastDates = false,
  todayKey: initialTodayKey = "",
  placeholder = "Chọn ngày",
  dialogTitle = "Chọn ngày",
  dialogDescription = "Chọn một ngày trên lịch.",
  onChange,
}: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState(0);
  const [viewMonth, setViewMonth] = useState(0);
  const [todayKey, setTodayKey] = useState(initialTodayKey);

  function openPicker() {
    if (disabled) return;
    const today = getVietnamDateParts();
    const initialDate = getDateParts(value);
    setTodayKey(toDateKey(today.year, today.month, today.day));
    setViewYear(initialDate?.year ?? today.year);
    setViewMonth(initialDate?.month ?? today.month);
    setIsOpen(true);
  }

  function shiftMonth(amount: number) {
    const nextIndex = viewYear * 12 + viewMonth - 1 + amount;
    setViewYear(Math.floor(nextIndex / 12));
    setViewMonth((nextIndex % 12) + 1);
  }

  const offset = viewYear > 0 ? getMonthStartOffset(viewYear, viewMonth) : 0;
  const dayCount = viewYear > 0 ? getDaysInMonth(viewYear, viewMonth) : 0;
  const days = Array.from({ length: offset + dayCount }, (_, index) =>
    index < offset ? null : index - offset + 1,
  );
  const formattedValue = formatDateLabel(value);
  const displayValue =
    value && value === (initialTodayKey || todayKey)
      ? `Hôm nay · ${formattedValue}`
      : formattedValue;

  return (
    <>
      <div
        className={
          compact ? "relative w-fit max-w-full" : "relative min-w-0"
        }
      >
        <input
          type="text"
          readOnly
          inputMode="none"
          value={displayValue}
          placeholder={placeholder}
          aria-label={dialogTitle}
          aria-haspopup="dialog"
          aria-controls="calendar-date-picker-dialog"
          onClick={openPicker}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              openPicker();
            }
          }}
          disabled={disabled}
          className={`glass-input block min-w-0 max-w-full cursor-pointer font-semibold tabular-nums placeholder:font-medium placeholder:text-slate-400 disabled:cursor-not-allowed disabled:opacity-60 ${
            compact
              ? "w-52 rounded-xl py-2 pl-9 pr-9 text-xs placeholder:text-xs"
              : "w-full rounded-2xl py-3 pl-11 pr-10 text-base placeholder:text-sm"
          }`}
        />
        <CalendarDays
          className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-700 ${
            compact ? "h-4 w-4" : "h-5 w-5"
          }`}
        />
        <ChevronDown
          className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 ${
            compact ? "h-4 w-4" : "h-4.5 w-4.5"
          }`}
        />
      </div>

      {isOpen &&
        createPortal(
          <div className="fixed inset-0 z-70 flex items-end justify-center bg-slate-950/35 backdrop-blur-sm sm:items-center sm:p-4">
            <button
              type="button"
              aria-label="Đóng lịch chọn ngày"
              onClick={() => setIsOpen(false)}
              className="absolute inset-0 h-full w-full cursor-default"
            />
            <section
              id="calendar-date-picker-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Chọn ngày dự kiến quay lại"
              className="relative z-10 max-h-[88dvh] w-full overflow-y-auto rounded-t-[28px] border border-white/90 bg-[#f7faff] px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-5 shadow-[0_-16px_48px_rgba(15,23,42,0.2)] sm:max-w-sm sm:rounded-[28px] sm:pb-5"
            >
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-300 sm:hidden" />
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {dialogTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {dialogDescription}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Đóng lịch"
                  onClick={() => setIsOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200/70 text-slate-600 transition hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mb-3 flex items-center justify-between rounded-2xl bg-white/80 px-2 py-2 shadow-sm ring-1 ring-slate-200/70">
                <button
                  type="button"
                  aria-label="Tháng trước"
                  onClick={() => shiftMonth(-1)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-sky-50 hover:text-blue-700"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <p className="text-sm font-bold text-slate-800">
                  {formatMonthLabelPadded({ year: viewYear, month: viewMonth })}
                </p>
                <button
                  type="button"
                  aria-label="Tháng sau"
                  onClick={() => shiftMonth(1)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-sky-50 hover:text-blue-700"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center">
                {WEEKDAYS.map((weekday) => (
                  <span
                    key={weekday}
                    className="py-2 text-[10px] font-bold uppercase tracking-wide text-slate-400"
                  >
                    {weekday}
                  </span>
                ))}
                {days.map((day, index) => {
                  if (day === null) {
                    return <span key={`empty-${index}`} aria-hidden="true" />;
                  }

                  const dateKey = toDateKey(viewYear, viewMonth, day);
                  const isSelected = value === dateKey;
                  const isToday = todayKey === dateKey;
                  const isPast = !allowPastDates && dateKey < todayKey;

                  return (
                    <button
                      key={dateKey}
                      type="button"
                      disabled={isPast}
                      aria-pressed={isSelected}
                      aria-label={`${day}/${viewMonth}/${viewYear}`}
                      onClick={() => {
                        onChange(dateKey);
                        setIsOpen(false);
                      }}
                      className={`relative flex h-11 items-center justify-center rounded-xl text-sm font-semibold tabular-nums transition active:scale-95 disabled:cursor-not-allowed disabled:text-slate-300 ${
                        isSelected
                          ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                          : isToday
                            ? "bg-sky-100 text-blue-800 ring-1 ring-sky-200"
                            : "text-slate-700 hover:bg-sky-100"
                      }`}
                    >
                      {day}
                      {isToday && !isSelected && (
                        <span className="absolute bottom-1 h-1 w-1 rounded-full bg-blue-600" />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
