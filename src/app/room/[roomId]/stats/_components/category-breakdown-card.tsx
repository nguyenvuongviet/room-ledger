"use client";

import { ExpenseGroupIcon } from "@/components/room/category-detail-sheet";
import type { ExpenseGroupDef } from "@/lib/categories";
import { formatVND } from "@/lib/format";
import type { ExpenseGroupId } from "@/types";
import { ChevronRight } from "lucide-react";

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
 * Interactive category spending breakdown bars linking to CategoryDetailSheet.
 */
export function CategoryBreakdownCard({
  categories,
  onSelectGroup,
}: CategoryBreakdownCardProps) {
  return (
    <section className="glass-card p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">
          Phân bổ theo nhóm chi tiêu
        </h2>
        <span className="text-[11px] text-slate-400">Chạm nhóm để xem</span>
      </div>

      <div className="space-y-2">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectGroup(cat.id)}
            className="-mx-2 flex w-[calc(100%+16px)] flex-col rounded-2xl p-2 text-left transition-all duration-150 hover:bg-white/60 active:scale-[0.98]"
          >
            <div className="mb-1.5 flex w-full items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${cat.bgClass} ${cat.colorClass}`}
                >
                  <ExpenseGroupIcon groupId={cat.id} />
                </span>
                <div className="min-w-0">
                  <span className="font-semibold text-slate-800">
                    {cat.label}
                  </span>
                  <span className="ml-1 text-[11px] font-medium text-slate-400 tabular-nums">
                    · {cat.count} khoản
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 text-right tabular-nums">
                <span className="font-bold text-slate-900">
                  {formatVND(cat.amount)}
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  ({cat.pct}%)
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/70">
              <div
                className={`h-full rounded-full transition-all duration-300 ${cat.barClass}`}
                style={{ width: `${cat.pct}%` }}
              />
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
