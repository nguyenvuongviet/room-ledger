"use client";

import { formatPaymentMethod, formatVND } from "@/lib/format";
import type {
  ExpenseItem,
  ExpenseSplit,
  PairwiseNetDebt,
  PaySplitItem,
  RoomMember,
} from "@/types";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { useMemo, useState } from "react";
import { PendingSplitStatus } from "./pending-split-status";

interface PayTabProps {
  selectedCycleId: string;
  expenses: ExpenseItem[];
  pairwiseDebts: PairwiseNetDebt[];
  memberMap: Map<string, RoomMember>;
  currentMemberId: string;
  deselectedIds: Record<string, boolean>;
  groupVisibleCounts: Record<string, number>;
  busyRowAction: { splitId: string; type: "confirm" | "reset" } | null;
  isAnyActionBusy: boolean;
  isOnline: boolean;
  onToggleSplit: (splitId: string) => void;
  onUpdateGroupLimit: (groupKey: string, nextLimit: number) => void;
  onPaySplits: (
    splits: PaySplitItem[],
    toMember: RoomMember | undefined,
  ) => void;
  onResetClaimed: (split: ExpenseSplit) => Promise<void>;
  onOpenExpenseDetail: (expense: ExpenseItem) => void;
  onOpenPairwise?: (pair: PairwiseNetDebt) => void;
}

const DEFAULT_PAGE_SIZE = 10;

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}`;
}

export function PayTab({
  selectedCycleId,
  expenses,
  pairwiseDebts,
  memberMap,
  currentMemberId,
  deselectedIds,
  groupVisibleCounts,
  busyRowAction,
  isAnyActionBusy,
  isOnline,
  onToggleSplit,
  onUpdateGroupLimit,
  onPaySplits,
  onResetClaimed,
  onOpenExpenseDetail,
  onOpenPairwise,
}: PayTabProps) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  );

  // Map counterpartMemberId -> two-way PairwiseNetDebt
  const pairwiseByCounterpart = useMemo(() => {
    const map = new Map<string, PairwiseNetDebt>();
    for (const pair of pairwiseDebts) {
      if (!pair.isTwoWayOffset) continue;
      if (pair.fromMemberId === currentMemberId) {
        map.set(pair.toMemberId, pair);
      } else if (pair.toMemberId === currentMemberId) {
        map.set(pair.fromMemberId, pair);
      }
    }
    return map;
  }, [pairwiseDebts, currentMemberId]);

  // Chỉ khóa các split.id đang nằm trong lệnh bù trừ chờ duyệt
  const lockedSplitIds = useMemo(() => {
    const set = new Set<string>();
    for (const pair of pairwiseDebts) {
      if (pair.isTwoWayOffset && pair.claimedCount > 0) {
        for (const id of pair.splitIdsToSettle) {
          set.add(id);
        }
      }
    }
    return set;
  }, [pairwiseDebts]);

  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        receiverId: string;
        receiver: RoomMember | undefined;
        items: PaySplitItem[];
        unpaidItems: PaySplitItem[];
        claimedItems: PaySplitItem[];
        totalAmount: number;
      }
    >();

    for (const expense of expenses) {
      if (expense.paid_by === currentMemberId) continue;
      for (const split of expense.splits) {
        if (split.member_id !== currentMemberId) continue;
        if (split.status === "confirmed") continue;

        let group = map.get(expense.paid_by);
        if (!group) {
          group = {
            receiverId: expense.paid_by,
            receiver: memberMap.get(expense.paid_by),
            items: [],
            unpaidItems: [],
            claimedItems: [],
            totalAmount: 0,
          };
          map.set(expense.paid_by, group);
        }

        const item: PaySplitItem = { split, expense };
        group.items.push(item);
        group.totalAmount += split.amount;
        if (split.status === "claimed") {
          group.claimedItems.push(item);
        } else {
          group.unpaidItems.push(item);
        }
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.totalAmount - a.totalAmount,
    );
  }, [expenses, memberMap, currentMemberId]);

  if (groups.length === 0) {
    return (
      <div className="glass-card flex flex-col items-center justify-center px-6 py-10 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/12 text-[#0066D6]">
          <CheckCircle2 className="h-5 w-5" />
        </div>
        <p className="mt-2.5 text-sm font-bold text-slate-800">
          Bạn đã thanh toán hết trong kỳ này
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Không còn khoản nợ nào cần trả cho thành viên khác
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {groups.map((group) => {
        const groupKey = `${selectedCycleId}:pay:${group.receiverId}`;
        const isExpanded = Boolean(expandedGroups[groupKey]);
        const visibleLimit = groupVisibleCounts[groupKey] ?? DEFAULT_PAGE_SIZE;
        const visibleItems = group.items.slice(0, visibleLimit);
        const remainingCount = group.items.length - visibleItems.length;

        const receiverName = group.receiver?.display_name ?? "Thành viên";
        const activePair = pairwiseByCounterpart.get(group.receiverId);

        const unlockedItems = group.items.filter(
          ({ split }) => !lockedSplitIds.has(split.id),
        );
        const lockedCount = group.items.length - unlockedItems.length;
        const isAllLockedInPairwise =
          group.items.length > 0 && unlockedItems.length === 0;
        const hasPartialLockedInPairwise =
          lockedCount > 0 && unlockedItems.length > 0;

        const unlockedUnpaidItems = unlockedItems.filter(
          ({ split }) => split.status === "unpaid",
        );
        const unlockedClaimedItems = unlockedItems.filter(
          ({ split }) => split.status === "claimed",
        );
        const lockedAmount = group.items
          .filter(({ split }) => lockedSplitIds.has(split.id))
          .reduce((sum, { split }) => sum + split.amount, 0);
        const payableAmount = unlockedUnpaidItems.reduce(
          (sum, { split }) => sum + split.amount,
          0,
        );
        const waitingApprovalAmount = unlockedClaimedItems.reduce(
          (sum, { split }) => sum + split.amount,
          0,
        );

        const selectedUnpaidItems = unlockedUnpaidItems.filter(
          ({ split }) => !deselectedIds[split.id],
        );
        const selectedUnpaidAmount = selectedUnpaidItems.reduce(
          (sum, { split }) => sum + split.amount,
          0,
        );

        const statusSubtitle =
          isAllLockedInPairwise && activePair
            ? activePair.isTie
              ? `Đang chốt hòa 0đ với ${receiverName}`
              : `Đang bù trừ (${formatVND(activePair.netAmount)}) với ${receiverName}`
            : hasPartialLockedInPairwise
              ? unlockedUnpaidItems.length > 0 &&
                unlockedClaimedItems.length > 0
                ? `${lockedCount} đang bù trừ • ${unlockedUnpaidItems.length} chưa trả • ${unlockedClaimedItems.length} chờ duyệt`
                : unlockedUnpaidItems.length > 0
                  ? `${lockedCount} khoản đang bù trừ • ${unlockedUnpaidItems.length} chưa trả`
                  : `${lockedCount} khoản đang bù trừ • ${unlockedClaimedItems.length} chờ duyệt`
              : unlockedUnpaidItems.length === 0
                ? `Đã báo trả — chờ ${receiverName} duyệt`
                : unlockedClaimedItems.length === 0
                  ? activePair
                    ? `Có thể bù trừ 2 chiều với ${receiverName}`
                    : "Chưa thanh toán"
                  : `${unlockedUnpaidItems.length} chưa trả • ${unlockedClaimedItems.length} chờ duyệt`;

        return (
          <div key={groupKey} className="glass-card overflow-hidden">
            {/* Collapsed Summary Header — Tap anywhere to toggle list */}
            <div
              role="button"
              tabIndex={0}
              onClick={() =>
                setExpandedGroups((prev) => ({
                  ...prev,
                  [groupKey]: !prev[groupKey],
                }))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setExpandedGroups((prev) => ({
                    ...prev,
                    [groupKey]: !prev[groupKey],
                  }));
                }
              }}
              className="cursor-pointer p-3.5 transition-colors select-none hover:bg-white/40 focus:outline-none"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-slate-900">
                      Bạn nợ {receiverName}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-900/6 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                      <span>{group.items.length} khoản</span>
                      <ChevronDown
                        className={`h-3 w-3 text-slate-500 transition-transform duration-200 ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </div>
                  {hasPartialLockedInPairwise ? (
                    <PendingSplitStatus
                      settlingCount={lockedCount}
                      settlingAmount={lockedAmount}
                      unpaidCount={unlockedUnpaidItems.length}
                      unpaidAmount={payableAmount}
                      claimedCount={unlockedClaimedItems.length}
                      claimedAmount={waitingApprovalAmount}
                    />
                  ) : (
                    <p
                      className={`mt-1 flex items-center gap-1 text-xs ${
                        lockedCount > 0
                          ? "font-semibold text-[#0066D6]"
                          : "text-slate-500"
                      }`}
                    >
                      {activePair && (
                        <ArrowLeftRight className="h-3 w-3 shrink-0 text-[#0066D6]" />
                      )}
                      <span className="truncate">{statusSubtitle}</span>
                    </p>
                  )}
                </div>

                <span className="flex shrink-0 flex-col items-end">
                  <span className="text-base font-extrabold text-rose-600 tabular-nums">
                    {formatVND(payableAmount)}
                  </span>
                  <span className="text-[10px] font-medium text-slate-400">
                    cần trả
                  </span>
                </span>
              </div>

              {/* Group Action Bar */}
              <div
                className="mt-3"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                {isAllLockedInPairwise && activePair ? (
                  <button
                    type="button"
                    onClick={() => onOpenPairwise?.(activePair)}
                    className="flex w-full items-center justify-between gap-2 rounded-full bg-sky-500/12 px-3.5 py-2 text-xs font-semibold text-[#0066D6] transition-colors hover:bg-sky-500/18 active:scale-[0.98]"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {activePair.isTie
                          ? "Đã có đề nghị chốt hòa 0đ — xử lý ở mục Bù trừ"
                          : "Đang xử lý bù trừ 2 chiều ở khung trên"}
                      </span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                ) : unlockedUnpaidItems.length > 0 ? (
                  <button
                    type="button"
                    disabled={
                      !isOnline ||
                      isAnyActionBusy ||
                      selectedUnpaidItems.length === 0
                    }
                    onClick={() =>
                      onPaySplits(selectedUnpaidItems, group.receiver)
                    }
                    className="ml-auto flex w-fit max-w-full items-center justify-center gap-1.5 rounded-full bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 px-3 py-2 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
                  >
                    <span>
                      Thanh toán gộp ({selectedUnpaidItems.length} khoản •{" "}
                      {formatVND(selectedUnpaidAmount)})
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : lockedCount > 0 && activePair ? (
                  <button
                    type="button"
                    onClick={() => onOpenPairwise?.(activePair)}
                    className="flex w-full items-center justify-between gap-2 rounded-full bg-sky-500/12 px-3.5 py-2 text-xs font-semibold text-[#0066D6] transition-colors hover:bg-sky-500/18 active:scale-[0.98]"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Đang xử lý bù trừ 2 chiều ở khung trên
                      </span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-full bg-amber-500/12 px-3.5 py-2 text-xs font-semibold text-amber-800">
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Đã báo trả • Chờ {receiverName} duyệt
                      </span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Expanded Split List — Tap each item to open ExpenseDetailModal */}
            {isExpanded && (
              <div className="border-t border-slate-200/70 bg-white/55 px-3.5 py-1.5">
                <div className="divide-y divide-slate-200/60">
                  {visibleItems.map(({ expense, split }) => {
                    const isSplitLocked = lockedSplitIds.has(split.id);
                    const isUnpaid = split.status === "unpaid";
                    const isChecked =
                      isUnpaid && !isSplitLocked && !deselectedIds[split.id];
                    const isResettingRow =
                      busyRowAction?.splitId === split.id &&
                      busyRowAction.type === "reset";
                    const dateStr = formatShortDate(expense.spent_at);

                    return (
                      <div
                        key={split.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenExpenseDetail(expense)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onOpenExpenseDetail(expense);
                          }
                        }}
                        className="flex cursor-pointer items-center justify-between gap-2.5 py-2.5 transition-colors hover:bg-white/70 focus:outline-none active:scale-[0.99]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {isUnpaid && !isSplitLocked && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleSplit(split.id);
                              }}
                              aria-label={
                                isChecked ? "Bỏ chọn khoản" : "Chọn khoản"
                              }
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                isChecked
                                  ? "border-blue-600 bg-blue-600 text-white"
                                  : "border-slate-300 bg-white text-transparent"
                              }`}
                            >
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                            </button>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <p className="truncate text-xs font-bold text-slate-900">
                                {expense.title}
                              </p>
                              <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {dateStr && (
                                <span className="text-[11px] text-slate-400">
                                  {dateStr}
                                </span>
                              )}
                              {isSplitLocked ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold text-[#0066D6]">
                                  Đang bù trừ
                                </span>
                              ) : split.status === "claimed" ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                  Đã báo trả (
                                  {formatPaymentMethod(
                                    split.payment_method ?? "bank",
                                  )}
                                  )
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  • Chưa trả
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <span className="text-xs font-extrabold text-rose-600 tabular-nums">
                            {formatVND(split.amount)}
                          </span>

                          {!isSplitLocked && split.status === "claimed" && (
                            <button
                              type="button"
                              disabled={!isOnline || isAnyActionBusy}
                              onClick={() => void onResetClaimed(split)}
                              aria-label="Hoàn lại chưa trả"
                              title="Hoàn lại chưa trả"
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/12 text-rose-600 transition-all hover:bg-rose-500/20 active:scale-[0.95] disabled:opacity-50"
                            >
                              {isResettingRow ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {remainingCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateGroupLimit(
                        groupKey,
                        visibleLimit + DEFAULT_PAGE_SIZE,
                      )
                    }
                    className="my-1.5 w-full rounded-xl bg-slate-900/5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-900/10"
                  >
                    Xem thêm {remainingCount} khoản
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
