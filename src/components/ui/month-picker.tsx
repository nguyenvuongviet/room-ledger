"use client";

import { useIsClient } from "@/hooks";
import {
  formatMonthLabelPadded,
  formatYearMonthKey,
  getVietnamYearMonth,
  parseYearMonthKey,
} from "@/lib/vietnam-time";
import type { YearMonth } from "@/types";
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

interface MonthPickerProps {
  id?: string;
  value: string; // YYYY-MM
  onChange: (ymValue: string, parts: YearMonth) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * 1-tap frosted glass month picker (read-only trigger button + 3x4 month grid popover).
 * Defaults highlights using Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7).
 */
export function MonthPicker({
  id,
  value,
  onChange,
  disabled = false,
  className = "",
}: MonthPickerProps) {
  const isClient = useIsClient();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const currentVnYM: YearMonth | null = isClient ? getVietnamYearMonth() : null;
  const parsedValue =
    parseYearMonthKey(value) ?? currentVnYM ?? { year: 2026, month: 12 };

  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [browseYearState, setBrowseYearState] = useState<{
    openSession: boolean;
    year: number;
  }>({ openSession: false, year: parsedValue.year });

  const displayYear = browseYearState.openSession
    ? browseYearState.year
    : parsedValue.year;

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setBrowseYearState((curr) => ({ ...curr, openSession: false }));
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setBrowseYearState((curr) => ({ ...curr, openSession: false }));
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleToggle() {
    if (disabled) return;
    if (!open) {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect && typeof window !== "undefined") {
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        setOpenUpward(spaceBelow < 290 && spaceAbove > 290);
      } else {
        setOpenUpward(false);
      }
      setBrowseYearState({ openSession: true, year: parsedValue.year });
      setOpen(true);
    } else {
      setOpen(false);
      setBrowseYearState((curr) => ({ ...curr, openSession: false }));
    }
  }

  function handlePickMonth(month: number) {
    const next: YearMonth = { year: displayYear, month };
    onChange(formatYearMonthKey(next), next);
    setOpen(false);
    setBrowseYearState({ openSession: false, year: displayYear });
  }

  const displayLabel = isClient
    ? formatMonthLabelPadded(parsedValue)
    : parseYearMonthKey(value)
      ? formatMonthLabelPadded(parsedValue)
      : "Chọn tháng";

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={handleToggle}
        className={`glass-input flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-slate-900 transition-all hover:bg-white/90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 ${
          open ? "ring-2 ring-sky-500/35" : ""
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Calendar className="h-4 w-4 shrink-0 text-slate-600" />
          <span className="truncate tabular-nums">{displayLabel}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${
            open ? "rotate-180 text-sky-600" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Chọn tháng"
          className={`absolute left-0 right-0 z-50 rounded-2xl bg-white/95 p-3.5 shadow-xl ring-1 ring-slate-900/10 backdrop-blur-2xl ${
            openUpward ? "bottom-full mb-2" : "top-full mt-2"
          }`}
        >
          {/* Year Row */}
          <div className="mb-3 flex items-center justify-between rounded-xl bg-slate-100/90 px-2 py-1.5">
            <button
              type="button"
              onClick={() =>
                setBrowseYearState((curr) => ({
                  openSession: true,
                  year: curr.year - 1,
                }))
              }
              aria-label="Năm trước"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 active:scale-95"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold text-slate-900 tabular-nums">
              {displayYear}
            </span>
            <button
              type="button"
              onClick={() =>
                setBrowseYearState((curr) => ({
                  openSession: true,
                  year: curr.year + 1,
                }))
              }
              aria-label="Năm sau"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 active:scale-95"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* 3x4 Month Grid */}
          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS.map((m) => {
              const isSelected =
                parsedValue.year === displayYear && parsedValue.month === m;
              const isCurrentVnMonth =
                currentVnYM !== null &&
                currentVnYM.year === displayYear &&
                currentVnYM.month === m;

              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => handlePickMonth(m)}
                  className={`rounded-xl py-2 text-xs font-semibold transition-all duration-150 active:scale-[0.96] ${
                    isSelected
                      ? "bg-linear-to-r from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/25"
                      : isCurrentVnMonth
                        ? "bg-sky-50/75 text-sky-700 ring-1 ring-sky-500/40 hover:bg-sky-100/80"
                        : "bg-slate-50/80 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Thg {m}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
