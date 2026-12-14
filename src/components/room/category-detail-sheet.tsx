"use client";

import { LoadMoreButton } from "@/components/ui/load-more-button";
import { usePagination } from "@/hooks";
import type { ExpenseGroupDef } from "@/lib/categories";
import { formatVNShortDateTime } from "@/lib/date";
import { formatMemberName, formatVND } from "@/lib/format";
import type { ExpenseGroupId, ExpenseItem, RoomMember } from "@/types";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Package,
  ShoppingBag,
  ShoppingBasket,
  X,
  Zap,
} from "lucide-react";

const CATEGORY_PAGE_SIZE = 15;

export function ExpenseGroupIcon({
  groupId,
  className = "h-4 w-4",
}: {
  groupId: ExpenseGroupId;
  className?: string;
}) {
  if (groupId === "food") return <ShoppingBasket className={className} />;
  if (groupId === "utilities") return <Zap className={className} />;
  if (groupId === "supplies") return <ShoppingBag className={className} />;
  return <Package className={className} />;
}

interface CategoryDetailSheetProps {
  group:
    | (ExpenseGroupDef & { amount: number; count: number; pct: number })
    | null;
  title?: string;
  summaryAmount?: number;
  summaryCaption?: string;
  amountByExpenseId?: ReadonlyMap<string, number>;
  amountCaption?: string;
  expenses: ExpenseItem[];
  members: RoomMember[];
  currentMemberId: string;
  monthLabel: string;
  onClose: () => void;
  onSelectExpense?: (expense: ExpenseItem) => void;
}

export function CategoryDetailSheet({
  group,
  title,
  summaryAmount,
  summaryCaption,
  amountByExpenseId,
  amountCaption,
  expenses,
  members,
  currentMemberId,
  monthLabel,
  onClose,
  onSelectExpense,
}: CategoryDetailSheetProps) {
  const sheetTitle = title ?? group?.label;
  const resetKey = sheetTitle ? `${sheetTitle}|${monthLabel}` : "";
  const { visibleCount, remainingCount, loadMore } = usePagination(
    expenses.length,
    resetKey,
    CATEGORY_PAGE_SIZE,
  );

  if (!sheetTitle) return null;

  const visibleExpenses = expenses.slice(0, visibleCount);
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const displayedSummaryAmount =
    summaryAmount ??
    group?.amount ??
    expenses.reduce((sum, expense) => sum + expense.total_amount, 0);
  const fallbackIconClass = "bg-slate-100 text-slate-600";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-md max-h-[85dvh] flex-col overflow-hidden rounded-t-4xl border-t border-white bg-white/92 px-5 pb-8 pt-3.5 shadow-[0_-16px_48px_rgba(15,23,42,0.16)] backdrop-blur-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Grabber */}
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <div className="w-8" />
          <div className="h-1.5 w-10 rounded-full bg-slate-400/40" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 transition-all hover:bg-slate-900/10 active:scale-[0.97]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Group Summary Header */}
        <div className="mb-4 flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white/80 p-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${group ? `${group.bgClass} ${group.colorClass}` : fallbackIconClass}`}
            >
              <ExpenseGroupIcon
                groupId={group?.id ?? "other"}
                className="h-5 w-5"
              />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-slate-900">
                {sheetTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {monthLabel} • {expenses.length} khoản
                {group ? ` (${group.pct}%)` : ""}
              </p>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-base font-bold text-slate-900 tabular-nums">
              {formatVND(displayedSummaryAmount)}
            </p>
            {summaryCaption && (
              <p className="text-[10px] text-slate-400">{summaryCaption}</p>
            )}
          </div>
        </div>

        {/* Scrollable Expense List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto pr-0.5">
          {expenses.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-100 bg-white/70 px-5 py-10 text-center">
              <span
                className={`mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl ${group ? `${group.bgClass} ${group.colorClass}` : fallbackIconClass}`}
              >
                <ExpenseGroupIcon
                  groupId={group?.id ?? "other"}
                  className="h-5 w-5"
                />
              </span>
              <p className="text-sm font-semibold text-slate-700">
                {group
                  ? "Chưa có khoản chi nào trong nhóm này"
                  : "Chưa có khoản chi phù hợp"}
              </p>
            </div>
          ) : (
            <>
              {visibleExpenses.map((exp) => {
                const payer = memberMap.get(exp.paid_by);
                const isMyExpense = exp.paid_by === currentMemberId;
                const confirmedCount = exp.splits.filter(
                  (s) => s.status === "confirmed",
                ).length;
                const totalSplits = exp.splits.length;
                const allDone =
                  totalSplits > 0 && confirmedCount === totalSplits;

                const splitNames = exp.splits
                  .map((s) => memberMap.get(s.member_id)?.display_name ?? "Bạn")
                  .join(", ");

                return (
                  <div
                    key={exp.id}
                    role={onSelectExpense ? "button" : undefined}
                    tabIndex={onSelectExpense ? 0 : undefined}
                    onClick={() => onSelectExpense?.(exp)}
                    onKeyDown={(e) => {
                      if (
                        onSelectExpense &&
                        (e.key === "Enter" || e.key === " ")
                      ) {
                        e.preventDefault();
                        onSelectExpense(exp);
                      }
                    }}
                    className={`rounded-2xl border border-slate-200/70 bg-white/85 p-3.5 shadow-2xs transition-all ${
                      onSelectExpense
                        ? "cursor-pointer hover:bg-white active:scale-[0.99]"
                        : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {exp.title}
                          </p>
                          {allDone ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Đã xong
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-slate-900/5 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                              Đã trả {confirmedCount}/{totalSplits}
                            </span>
                          )}
                        </div>

                        <p className="mt-1 text-xs text-slate-600">
                          <strong
                            className={
                              isMyExpense
                                ? "font-semibold text-[#007AFF]"
                                : "font-semibold text-slate-800"
                            }
                          >
                            {formatMemberName(payer, currentMemberId)}
                          </strong>{" "}
                          ứng tiền
                        </p>

                        {splitNames && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            Chia cho: {splitNames}
                          </p>
                        )}

                        <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                          <Clock className="h-3 w-3" />
                          <span>
                            {formatVNShortDateTime(
                              exp.spent_at || exp.created_at,
                            )}
                          </span>
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatVND(
                              amountByExpenseId?.get(exp.id) ??
                                exp.total_amount,
                            )}
                          </p>
                          {amountCaption && (
                            <p className="text-[10px] text-slate-400">
                              {amountCaption}
                            </p>
                          )}
                        </div>
                        {onSelectExpense && (
                          <ChevronRight className="h-4 w-4 text-slate-300" />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              <LoadMoreButton
                remainingCount={remainingCount}
                unitLabel="khoản"
                onClick={loadMore}
                className="flex w-full items-center justify-center rounded-2xl border border-slate-200/80 bg-white/85 py-2.5 text-xs font-semibold text-slate-700 transition-all hover:bg-white active:scale-[0.98]"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
