"use client";

import type { ExpenseGroupDef } from "@/lib/categories";
import { formatCompactVND, formatVND } from "@/lib/format";
import type { ExpenseGroupId } from "@/types";
import { ChevronRight } from "lucide-react";

const CATEGORY_COLORS: Record<ExpenseGroupId, string> = {
  food: "#10b981",
  supplies: "#f97316",
  utilities: "#0ea5e9",
  other: "#64748b",
};

type CategoryStatItem = ExpenseGroupDef & {
  amount: number;
  count: number;
  pct: number;
};

interface CategoryBreakdownCardProps {
  categories: CategoryStatItem[];
  onSelectGroup: (groupId: ExpenseGroupId) => void;
}

/**
 * Compact donut chart and category legend linking to CategoryDetailSheet.
 */
export function CategoryBreakdownCard({
  categories,
  onSelectGroup,
}: CategoryBreakdownCardProps) {
  const totalAmount = categories.reduce(
    (sum, category) => sum + category.amount,
    0,
  );
  let currentAngle = 0;
  const gradientStops = categories
    .filter((category) => category.amount > 0)
    .map((category) => {
      const start = currentAngle;
      currentAngle += (category.amount / totalAmount) * 360;
      return `${CATEGORY_COLORS[category.id]} ${start}deg ${currentAngle}deg`;
    });
  const chartBackground =
    totalAmount > 0 ? `conic-gradient(${gradientStops.join(", ")})` : "#e2e8f0";

  return (
    <section className="glass-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">
          Phân bổ theo nhóm chi tiêu
        </h2>
      </div>

      <div className="flex items-center gap-4">
        <div
          role="img"
          aria-label={`Biểu đồ phân bổ chi tiêu, tổng ${formatVND(totalAmount)}`}
          className="relative h-28 w-28 shrink-0 rounded-full"
          style={{ background: chartBackground }}
        >
          <div className="absolute inset-[22%] flex flex-col items-center justify-center rounded-full bg-white/95 text-center">
            <span className="text-[9px] font-medium text-slate-400">
              Tổng chi
            </span>
            <span className="max-w-full truncate px-1 text-xs font-bold text-slate-900 tabular-nums">
              {formatCompactVND(totalAmount)}
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => onSelectGroup(category.id)}
              className="flex w-full min-w-0 items-center gap-2 rounded-lg py-1 text-left transition-colors hover:bg-white/60 active:scale-[0.98]"
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: CATEGORY_COLORS[category.id] }}
              />
              <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-700">
                {category.label}
              </span>
              <span className="shrink-0 text-right text-[10px] font-bold text-slate-800 tabular-nums">
                {category.pct}%
                <span className="ml-1 font-medium text-slate-500">
                  {formatCompactVND(category.amount)}
                </span>
              </span>
              <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
