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
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { useMemo, useState } from "react";
import { PendingSplitStatus } from "./pending-split-status";

export interface DirectConfirmPrompt {
  groupKey: string;
  debtorId: string;
  debtorName: string;
  splitIds: string[];
  totalAmount: number;
}

interface CollectTabProps {
  selectedCycleId: string;
  expenses: ExpenseItem[];
  pairwiseDebts: PairwiseNetDebt[];
  memberMap: Map<string, RoomMember>;
  currentMemberId: string;
  groupVisibleCounts: Record<string, number>;
  busyRowAction: { splitId: string; type: "confirm" | "reset" } | null;
  busyGroupKey: string | null;
  isAnyActionBusy: boolean;
  isOnline: boolean;
  directConfirmPrompt: DirectConfirmPrompt | null;
  onSetDirectConfirmPrompt: (prompt: DirectConfirmPrompt | null) => void;
  onUpdateGroupLimit: (groupKey: string, nextLimit: number) => void;
  onConfirmSingle: (split: ExpenseSplit) => Promise<void>;
  onResetClaimed: (split: ExpenseSplit) => Promise<void>;
  onBatchConfirm: (
    groupKey: string,
    debtorId: string,
    splitIds: string[],
    fallbackMethod?: "cash" | null,
  ) => Promise<void>;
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

export function CollectTab({
  selectedCycleId,
  expenses,
  pairwiseDebts,
  memberMap,
  currentMemberId,
  groupVisibleCounts,
  busyRowAction,
  busyGroupKey,
  isAnyActionBusy,
  isOnline,
  directConfirmPrompt,
  onSetDirectConfirmPrompt,
  onUpdateGroupLimit,
  onConfirmSingle,
  onResetClaimed,
  onBatchConfirm,
  onOpenExpenseDetail,
  onOpenPairwise,
}: CollectTabProps) {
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
        debtorId: string;
        debtor: RoomMember | undefined;
        items: PaySplitItem[];
        claimedSplitIds: string[];
        claimedTotal: number;
        unpaidCount: number;
        totalAmount: number;
      }
    >();

    for (const expense of expenses) {
      if (expense.paid_by !== currentMemberId) continue;
      for (const split of expense.splits) {
        if (split.member_id === currentMemberId) continue;
        if (split.status === "confirmed") continue;

        let group = map.get(split.member_id);
        if (!group) {
          group = {
            debtorId: split.member_id,
            debtor: memberMap.get(split.member_id),
            items: [],
            claimedSplitIds: [],
            claimedTotal: 0,
            unpaidCount: 0,
            totalAmount: 0,
          };
          map.set(split.member_id, group);
        }

        group.items.push({ split, expense });
        group.totalAmount += split.amount;
        if (split.status === "claimed") {
          group.claimedSplitIds.push(split.id);
          group.claimedTotal += split.amount;
        } else {
          group.unpaidCount += 1;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      const aHasClaimed = a.claimedSplitIds.length > 0 ? 1 : 0;
      const bHasClaimed = b.claimedSplitIds.length > 0 ? 1 : 0;
      if (aHasClaimed !== bHasClaimed) return bHasClaimed - aHasClaimed;
      return b.totalAmount - a.totalAmount;
    });
  }, [expenses, memberMap, currentMemberId]);

  if (groups.length === 0) {
    return (
      <div className="glass-card flex flex-col items-center justify-center px-6 py-10 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-500/12 text-teal-600">
          <CheckCircle2 className="h-5 w-5" />
        </div>
        <p className="mt-2.5 text-sm font-bold text-slate-800">
          Không còn khoản nào chờ thu
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Mọi thành viên đã thanh toán đầy đủ cho bạn trong kỳ này
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {groups.map((group) => {
        const groupKey = `${selectedCycleId}:collect:${group.debtorId}`;
        const isExpanded = Boolean(expandedGroups[groupKey]);
        const visibleLimit = groupVisibleCounts[groupKey] ?? DEFAULT_PAGE_SIZE;
        const visibleItems = group.items.slice(0, visibleLimit);
        const remainingCount = group.items.length - visibleItems.length;

        const debtorName = group.debtor?.display_name ?? "Thành viên";
        const isGroupBusy = busyGroupKey === groupKey;
        const isPromptingDirect = directConfirmPrompt?.groupKey === groupKey;

        const activePair = pairwiseByCounterpart.get(group.debtorId);
        const unlockedItems = group.items.filter(
          ({ split }) => !lockedSplitIds.has(split.id),
        );
        const lockedCount = group.items.length - unlockedItems.length;
        const isAllLockedInPairwise =
          group.items.length > 0 && unlockedItems.length === 0;
        const hasPartialLockedInPairwise =
          lockedCount > 0 && unlockedItems.length > 0;

        const unlockedClaimedIds = unlockedItems
          .filter(({ split }) => split.status === "claimed")
          .map(({ split }) => split.id);
        const unlockedClaimedCount = unlockedClaimedIds.length;
        const unlockedUnpaidCount = unlockedItems.filter(
          ({ split }) => split.status === "unpaid",
        ).length;
        const unlockedAllSplitIds = unlockedItems.map(({ split }) => split.id);
        const unlockedTotalAmount = unlockedItems.reduce(
          (sum, { split }) => sum + split.amount,
          0,
        );
        const lockedAmount = group.items
          .filter(({ split }) => lockedSplitIds.has(split.id))
          .reduce((sum, { split }) => sum + split.amount, 0);
        const unlockedClaimedAmount = unlockedItems
          .filter(({ split }) => split.status === "claimed")
          .reduce((sum, { split }) => sum + split.amount, 0);
        const unlockedUnpaidAmount = unlockedItems
          .filter(({ split }) => split.status === "unpaid")
          .reduce((sum, { split }) => sum + split.amount, 0);

        return (
          <div
            key={groupKey}
            className="glass-card overflow-hidden border border-white/80 bg-linear-to-br from-white/90 to-sky-50/55 shadow-sm shadow-slate-300/20"
          >
            {/* Compact Debtor Card — Tap anywhere to toggle list */}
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
              className="flex cursor-pointer items-center justify-between gap-3 p-3.5 transition-colors select-none hover:bg-white/40 focus:outline-none"
            >
              {/* Left: Name + Expandable Count Badge + Status */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-slate-900">
                    {debtorName} nợ bạn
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

                {isAllLockedInPairwise && activePair ? (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-[#0066D6]">
                    <ArrowLeftRight className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                      {activePair.isTie
                        ? `Đang chốt hòa 0đ với ${debtorName}`
                        : `Đang bù trừ (${formatVND(activePair.netAmount)}) với ${debtorName}`}
                    </span>
                  </p>
                ) : hasPartialLockedInPairwise ? (
                  <PendingSplitStatus
                    settlingCount={lockedCount}
                    settlingAmount={lockedAmount}
                    unpaidCount={unlockedUnpaidCount}
                    unpaidAmount={unlockedUnpaidAmount}
                    claimedCount={unlockedClaimedCount}
                    claimedAmount={unlockedClaimedAmount}
                  />
                ) : unlockedClaimedCount > 0 ? (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-700">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                    <span className="truncate">
                      {unlockedUnpaidCount === 0
                        ? "Đã báo chuyển — chờ xác nhận"
                        : `${unlockedClaimedCount} đã báo chuyển • ${unlockedUnpaidCount} chưa trả`}
                    </span>
                  </p>
                ) : activePair ? (
                  <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-500">
                    <ArrowLeftRight className="h-3 w-3 shrink-0 text-[#0066D6]" />
                    <span className="truncate">
                      Có thể bù trừ 2 chiều với {debtorName}
                    </span>
                  </p>
                ) : (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
                    <span>
                      Chưa thanh toán
                      {unlockedUnpaidCount > 0
                        ? ` • ${unlockedUnpaidCount} khoản`
                        : ""}
                    </span>
                  </p>
                )}
              </div>

              {/* Right: Total + Action Pill */}
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="text-base leading-none font-extrabold text-teal-600 tabular-nums">
                  +{formatVND(group.totalAmount)}
                </span>

                {unlockedClaimedCount > 0 ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={!isOnline || isAnyActionBusy}
                      onClick={() =>
                        void onBatchConfirm(
                          groupKey,
                          group.debtorId,
                          unlockedClaimedIds,
                          null,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white shadow-2xs transition-all hover:bg-emerald-700 active:scale-[0.96] disabled:opacity-50"
                    >
                      {isGroupBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3 stroke-[2.5]" />
                      )}
                      <span>
                        {unlockedUnpaidCount === 0 && lockedCount === 0
                          ? "Đã nhận"
                          : `Duyệt (${unlockedClaimedCount})`}
                      </span>
                    </button>
                  </div>
                ) : (
                  lockedCount > 0 &&
                  activePair &&
                  onOpenPairwise && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenPairwise(activePair)}
                        className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2.5 py-1 text-[11px] font-semibold text-[#0066D6] transition-colors hover:bg-sky-500/20 active:scale-[0.96]"
                      >
                        <span>Xem bù trừ</span>
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Expanded Split List — Tap each row to view ExpenseDetailModal */}
            {isExpanded && (
              <div className="border-t border-slate-200/70 bg-white/55 px-3.5 py-1.5">
                <div className="divide-y divide-slate-200/60">
                  {visibleItems.map(({ expense, split }) => {
                    const isSplitLocked = lockedSplitIds.has(split.id);
                    const isConfirmingRow =
                      busyRowAction?.splitId === split.id &&
                      busyRowAction.type === "confirm";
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
                                {formatPaymentMethod(
                                  split.payment_method ?? "bank",
                                )}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                • Chưa trả
                              </span>
                            )}
                          </div>
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <span className="text-xs font-extrabold text-teal-600 tabular-nums">
                            +{formatVND(split.amount)}
                          </span>

                          {!isSplitLocked && (
                            <>
                              <button
                                type="button"
                                disabled={!isOnline || isAnyActionBusy}
                                onClick={() => void onConfirmSingle(split)}
                                aria-label="Xác nhận khoản này"
                                title="Xác nhận khoản này"
                                className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 transition-all hover:bg-emerald-500/25 active:scale-[0.95] disabled:opacity-50"
                              >
                                {isConfirmingRow ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                                )}
                              </button>

                              {split.status === "claimed" && (
                                <button
                                  type="button"
                                  disabled={!isOnline || isAnyActionBusy}
                                  onClick={() => void onResetClaimed(split)}
                                  aria-label="Hoàn lại khoản này"
                                  title="Hoàn lại khoản này"
                                  className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/12 text-rose-600 transition-all hover:bg-rose-500/20 active:scale-[0.95] disabled:opacity-50"
                                >
                                  {isResettingRow ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </>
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

                {/* Direct Cash Batch Confirm inside Expanded Drawer (only unlocked splits) */}
                {unlockedUnpaidCount > 0 && unlockedItems.length > 1 && (
                  <div className="border-t border-slate-200/60 pt-2 pb-1">
                    {!isPromptingDirect ? (
                      <button
                        type="button"
                        disabled={!isOnline || isAnyActionBusy}
                        onClick={() =>
                          onSetDirectConfirmPrompt({
                            groupKey,
                            debtorId: group.debtorId,
                            debtorName,
                            splitIds: unlockedAllSplitIds,
                            totalAmount: unlockedTotalAmount,
                          })
                        }
                        className="w-full rounded-xl bg-emerald-500/10 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/15 active:scale-[0.99] disabled:opacity-50"
                      >
                        Đã thu trực tiếp tất cả (
                        {formatVND(unlockedTotalAmount)})
                      </button>
                    ) : (
                      <div className="rounded-xl border border-amber-200/80 bg-amber-50/90 p-2.5 text-xs">
                        <p className="font-medium text-amber-950">
                          <strong>{debtorName}</strong> chưa bấm báo chuyển cho{" "}
                          <strong>{unlockedUnpaidCount}</strong> khoản. Xác nhận
                          đã thu trực tiếp{" "}
                          <strong className="tabular-nums">
                            {formatVND(unlockedTotalAmount)}
                          </strong>
                          ?
                        </p>
                        <div className="mt-2 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isGroupBusy}
                            onClick={() => onSetDirectConfirmPrompt(null)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={!isOnline || isGroupBusy}
                            onClick={() =>
                              void onBatchConfirm(
                                groupKey,
                                group.debtorId,
                                unlockedAllSplitIds,
                                "cash",
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            {isGroupBusy && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            <span>Xác nhận thu</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
