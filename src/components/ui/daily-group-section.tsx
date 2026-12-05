"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

interface DailyGroupSectionProps {
  dayLabel: string;
  countLabel: string;
  rightSummary: ReactNode;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/**
 * Shared Daily Accordion section header + unified frosted glass list container
 * used across Sổ chợ and Chốt sổ -> Đã xong.
 */
export function DailyGroupSection({
  dayLabel,
  countLabel,
  rightSummary,
  collapsed,
  onToggle,
  children,
}: DailyGroupSectionProps) {
  return (
    <div className="mt-4 first:mt-1">
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={onToggle}
        className="mb-2 flex w-full cursor-pointer items-center justify-between gap-2 px-1.5 py-1.5 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-800"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
              collapsed ? "-rotate-90" : ""
            }`}
          />
          <span className="truncate">{dayLabel}</span>
          <span className="shrink-0 rounded-full bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-600 tabular-nums">
            {countLabel}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
          {rightSummary}
        </span>
      </button>

      {!collapsed && (
        <div className="glass-card divide-y divide-slate-200/85 overflow-hidden rounded-3xl">
          {children}
        </div>
      )}
    </div>
  );
}
