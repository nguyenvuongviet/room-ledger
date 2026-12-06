"use client";

import { formatVNShortDateTime } from "@/lib/date";
import { formatMemberName, formatPaymentMethod, formatVND } from "@/lib/format";
import type {
  ExpenseItem,
  PaySplitItem,
  RoomMember,
  UnpaidGroupByReceiver,
} from "@/types";
import { ArrowRight, BadgeCheck, Check, Layers } from "lucide-react";
import {
  GROUP_EXPAND_STEP,
  GROUP_PREVIEW_LIMIT,
  GroupOverflowFooter,
} from "./group-overflow-footer";

interface PayTabProps {
  selectedCycleId: string;
  toPayCount: number;
  unpaidGroups: UnpaidGroupByReceiver[];
  claimedToPayItems: PaySplitItem[];
  memberMap: Map<string, RoomMember>;
  deselectedIds: Record<string, boolean>;
  groupVisibleCounts: Record<string, number>;
  isOnline?: boolean;
  onToggleSplit: (splitId: string) => void;
  onUpdateGroupLimit: (groupKey: string, nextLimit: number) => void;
  onPaySplits: (
    splits: PaySplitItem[],
    toMember: RoomMember | undefined,
  ) => void;
  onOpenExpenseDetail: (expense: ExpenseItem) => void;
}

/**
 * Tab "Cần trả" — grouped unpaid debts by receiver with multi-select batch pay
 * and pending-confirmation claimed items.
 */
export function PayTab({
  selectedCycleId,
  toPayCount,
  unpaidGroups,
  claimedToPayItems,
  memberMap,
  deselectedIds,
  groupVisibleCounts,
  isOnline = true,
  onToggleSplit,
  onUpdateGroupLimit,
  onPaySplits,
  onOpenExpenseDetail,
}: PayTabProps) {
  if (toPayCount === 0) {
    return (
      <div className="glass-card flex flex-col items-center px-5 py-10 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-600">
          <BadgeCheck className="h-6 w-6" />
        </div>
        <p className="text-sm font-semibold text-slate-800">
          Bạn không nợ khoản nào!
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Tất cả các khoản chia tiền của bạn đều đã hoàn tất.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!isOnline && (
        <div className="rounded-2xl bg-amber-500/15 px-3.5 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-500/30">
          Đang ngoại tuyến — cần có mạng để thanh toán gộp hoặc trả lẻ.
        </div>
      )}
      {unpaidGroups.map((group) => {
        const receiverName = formatMemberName(group.receiver, undefined, {
          includeLeftBadge: false,
        });
        const receiverFullName = formatMemberName(group.receiver);
        const isMulti = group.items.length >= 2;

        if (!isMulti) {
          const singleItem = group.items[0];
          return (
            <div
              key={group.receiverId}
              role="button"
              tabIndex={0}
              onClick={() => onOpenExpenseDetail(singleItem.expense)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  onOpenExpenseDetail(singleItem.expense);
                }
              }}
              className="glass-card cursor-pointer p-4 transition-colors hover:bg-white/85"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {singleItem.expense.title}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <span>Trả cho</span>
                    <ArrowRight className="h-3 w-3 text-sky-600" />
                    <strong className="font-semibold text-slate-800">
                      {receiverFullName}
                    </strong>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {formatVNShortDateTime(
                      singleItem.expense.spent_at ||
                        singleItem.expense.created_at,
                    )}
                  </p>
                </div>

                <p className="shrink-0 text-base font-bold text-rose-600 tabular-nums">
                  {formatVND(singleItem.split.amount)}
                </p>
              </div>

              <button
                type="button"
                disabled={!isOnline}
                onClick={(e) => {
                  e.stopPropagation();
                  onPaySplits([singleItem], group.receiver);
                }}
                className="mt-3 flex w-full items-center justify-center rounded-2xl bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 ring-1 ring-inset ring-white/25 transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:bg-none disabled:text-slate-400 disabled:shadow-none disabled:ring-0"
              >
                {isOnline
                  ? `Trả ngay ${formatVND(singleItem.split.amount)}`
                  : "Cần có mạng để trả ngay"}
              </button>
            </div>
          );
        }

        const selectedItems = group.items.filter(
          (item) => !deselectedIds[item.split.id],
        );
        const selectedTotal = selectedItems.reduce(
          (sum, item) => sum + item.split.amount,
          0,
        );
        const allSelected = selectedItems.length === group.items.length;
        const payGroupKey = `${selectedCycleId}:pay:${group.receiverId}`;
        const visibleLimit =
          groupVisibleCounts[payGroupKey] ?? GROUP_PREVIEW_LIMIT;
        const visiblePayItems = group.items.slice(0, visibleLimit);

        return (
          <div key={group.receiverId} className="glass-card p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-bold text-slate-900">
                    Trả cho {receiverFullName}
                  </p>
                  <span className="shrink-0 rounded-full bg-slate-900/6 px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-900/10 tabular-nums">
                    {group.items.length} khoản
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Tổng đang nợ {receiverName}
                </p>
              </div>

              <p className="shrink-0 text-lg font-bold text-rose-600 tabular-nums">
                {formatVND(group.totalAmount)}
              </p>
            </div>

            <button
              type="button"
              disabled={!isOnline || selectedItems.length === 0}
              onClick={() => onPaySplits(selectedItems, group.receiver)}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 ring-1 ring-inset ring-white/25 transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:bg-none disabled:text-slate-400 disabled:shadow-none disabled:ring-0"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>
                {!isOnline
                  ? "Cần có mạng để thanh toán gộp"
                  : selectedItems.length === 0
                    ? "Chọn ít nhất 1 khoản"
                    : allSelected
                      ? `Thanh toán gộp (${group.items.length} khoản • ${formatVND(selectedTotal)})`
                      : `Thanh toán gộp (${selectedItems.length}/${group.items.length} khoản • ${formatVND(selectedTotal)})`}
              </span>
            </button>

            <div className="mt-3 divide-y divide-slate-200/60 border-t border-slate-200/60 pt-2">
              {visiblePayItems.map((item) => {
                const checked = !deselectedIds[item.split.id];
                return (
                  <div
                    key={item.split.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenExpenseDetail(item.expense)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        onOpenExpenseDetail(item.expense);
                      }
                    }}
                    className="-mx-1.5 flex cursor-pointer items-center justify-between gap-2 rounded-xl px-1.5 py-2.5 transition-colors first:pt-1.5 last:pb-0 hover:bg-slate-900/2"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <button
                        type="button"
                        aria-label={`Chọn ${item.expense.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSplit(item.split.id);
                        }}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                      >
                        <span
                          className={`flex h-4.5 w-4.5 items-center justify-center rounded-md border transition-colors ${
                            checked
                              ? "border-sky-600 bg-sky-600 text-white"
                              : "border-slate-300 bg-white/80"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3 stroke-3" />}
                        </span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {item.expense.title}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatVNShortDateTime(
                            item.expense.spent_at || item.expense.created_at,
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 tabular-nums">
                        {formatVND(item.split.amount)}
                      </span>
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPaySplits([item], group.receiver);
                        }}
                        className="rounded-lg bg-slate-100/90 px-2 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200/80 hover:bg-slate-200/70 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Trả lẻ
                      </button>
                    </div>
                  </div>
                );
              })}

              <GroupOverflowFooter
                totalCount={group.items.length}
                visibleCount={visibleLimit}
                onShowMore={() =>
                  onUpdateGroupLimit(
                    payGroupKey,
                    visibleLimit + GROUP_EXPAND_STEP,
                  )
                }
                onCollapse={() =>
                  onUpdateGroupLimit(payGroupKey, GROUP_PREVIEW_LIMIT)
                }
              />
            </div>
          </div>
        );
      })}

      {claimedToPayItems.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <p className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Đang chờ người nhận duyệt ({claimedToPayItems.length})
          </p>
          {claimedToPayItems.map((item) => {
            const payer = memberMap.get(item.expense.paid_by);
            return (
              <div
                key={item.split.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenExpenseDetail(item.expense)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    onOpenExpenseDetail(item.expense);
                  }
                }}
                className="glass-card cursor-pointer p-4 transition-colors hover:bg-white/85"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {item.expense.title}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <span>Trả cho</span>
                      <ArrowRight className="h-3 w-3 text-sky-600" />
                      <strong className="font-semibold text-slate-800">
                        {formatMemberName(payer)}
                      </strong>
                    </p>
                  </div>
                  <p className="shrink-0 text-base font-bold text-amber-600 tabular-nums">
                    {formatVND(item.split.amount)}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between rounded-2xl bg-amber-500/12 px-3 py-2 text-xs font-medium text-amber-700 ring-1 ring-amber-500/20">
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    <span>
                      Đã báo trả (
                      {formatPaymentMethod(item.split.payment_method)}) — chờ
                      duyệt
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPaySplits([item], payer);
                    }}
                    className="font-semibold text-sky-600 disabled:cursor-not-allowed disabled:text-slate-400"
                  >
                    Trả lại
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
