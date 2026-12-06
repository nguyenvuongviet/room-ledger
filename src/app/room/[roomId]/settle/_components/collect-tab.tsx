"use client";

import { formatMemberName, formatPaymentMethod, formatVND } from "@/lib/format";
import type {
  ExpenseItem,
  ExpenseSplit,
  ReceivableGroupByDebtor,
} from "@/types";
import { Check, CheckCircle2, Loader2, RotateCcw, X } from "lucide-react";
import {
  GROUP_EXPAND_STEP,
  GROUP_PREVIEW_LIMIT,
  GroupOverflowFooter,
} from "./group-overflow-footer";

export interface DirectConfirmPrompt {
  debtorId: string;
  debtorName: string;
  splitIds: string[];
  totalAmount: number;
  label: string;
}

interface CollectTabProps {
  selectedCycleId: string;
  receivableGroups: ReceivableGroupByDebtor[];
  groupVisibleCounts: Record<string, number>;
  busyRowAction: { splitId: string; type: "confirm" | "reset" } | null;
  busyGroupKey: string | null;
  isAnyActionBusy: boolean;
  isOnline?: boolean;
  directConfirmPrompt: DirectConfirmPrompt | null;
  onSetDirectConfirmPrompt: (prompt: DirectConfirmPrompt | null) => void;
  onUpdateGroupLimit: (groupKey: string, nextLimit: number) => void;
  onConfirmSingle: (split: ExpenseSplit) => Promise<void>;
  onResetClaimed: (split: ExpenseSplit) => Promise<void>;
  onBatchConfirm: (
    groupKey: string,
    debtorId: string,
    splitIds: string[],
    fallbackMethod: "cash" | null,
  ) => Promise<void>;
  onOpenExpenseDetail: (expense: ExpenseItem) => void;
}

/**
 * Tab "Chờ thu" — grouped receivables by debtor with 1-tap claimed batch approval,
 * direct cash/external confirmation modal, and per-row confirm/reset actions.
 */
export function CollectTab({
  selectedCycleId,
  receivableGroups,
  groupVisibleCounts,
  busyRowAction,
  busyGroupKey,
  isAnyActionBusy,
  isOnline = true,
  directConfirmPrompt,
  onSetDirectConfirmPrompt,
  onUpdateGroupLimit,
  onConfirmSingle,
  onResetClaimed,
  onBatchConfirm,
  onOpenExpenseDetail,
}: CollectTabProps) {
  return (
    <>
      <div className="space-y-3">
        {!isOnline && receivableGroups.length > 0 && (
          <div className="rounded-2xl bg-amber-500/15 px-3.5 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-500/30">
            Đang ngoại tuyến — cần có mạng để xác nhận đã nhận hoặc hoàn tác.
          </div>
        )}
        {receivableGroups.length === 0 ? (
          <div className="glass-card flex flex-col items-center px-5 py-10 text-center">
            <CheckCircle2 className="mb-2 h-7 w-7 text-teal-500" />
            <p className="text-sm font-semibold text-slate-800">
              Không có khoản nào đang chờ thu
            </p>
          </div>
        ) : (
          receivableGroups.map((group) => {
            const debtorName = formatMemberName(group.debtor, undefined, {
              includeLeftBadge: false,
            });
            const debtorFullName = formatMemberName(group.debtor);
            const claimedGroupKey = `claimed:${group.debtorId}`;
            const unpaidGroupKey = `unpaid:${group.debtorId}`;
            const isClaimedBusy = busyGroupKey === claimedGroupKey;
            const isUnpaidBusy = busyGroupKey === unpaidGroupKey;

            const receiveGroupKey = `${selectedCycleId}:receive:${group.debtorId}`;
            const visibleLimit =
              groupVisibleCounts[receiveGroupKey] ?? GROUP_PREVIEW_LIMIT;
            const visiblePendingSplits = group.allPendingSplits.slice(
              0,
              visibleLimit,
            );

            return (
              <div key={group.debtorId} className="glass-card p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {debtorFullName} nợ bạn
                      </p>
                      <span className="rounded-full bg-slate-900/6 px-2 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-900/10 tabular-nums">
                        {group.allPendingSplits.length} khoản
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {group.claimedSplits.length > 0 &&
                      group.unpaidSplits.length > 0
                        ? `${group.claimedSplits.length} khoản đã báo chuyển • ${group.unpaidSplits.length} chưa báo`
                        : group.claimedSplits.length > 0
                          ? "Đã báo chuyển — chờ bạn xác nhận"
                          : "Chưa bấm báo trả trên app"}
                    </p>
                  </div>

                  <p className="shrink-0 text-lg font-bold text-teal-600 tabular-nums">
                    +{formatVND(group.pendingTotal)}
                  </p>
                </div>

                <div className="mt-3 space-y-2">
                  {group.claimedSplits.length > 0 && (
                    <button
                      type="button"
                      disabled={isAnyActionBusy || !isOnline}
                      onClick={() =>
                        void onBatchConfirm(
                          claimedGroupKey,
                          group.debtorId,
                          group.claimedSplits.map((i) => i.split.id),
                          null,
                        )
                      }
                      className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-teal-600 to-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-teal-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-teal-700 hover:to-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isClaimedBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-white" />
                      )}
                      <span>
                        Xác nhận đã nhận ({group.claimedSplits.length} khoản •{" "}
                        {formatVND(group.claimedTotal)})
                      </span>
                    </button>
                  )}

                  {group.unpaidSplits.length > 0 && (
                    <button
                      type="button"
                      disabled={isAnyActionBusy || !isOnline}
                      onClick={() =>
                        onSetDirectConfirmPrompt({
                          debtorId: group.debtorId,
                          debtorName,
                          splitIds: group.unpaidSplits.map((i) => i.split.id),
                          totalAmount: group.unpaidTotal,
                          label: `${group.unpaidSplits.length} khoản chưa báo trả`,
                        })
                      }
                      className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-teal-500/12 px-4 py-2.5 text-xs font-semibold text-teal-700 ring-1 ring-teal-500/25 transition-all hover:bg-teal-500/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isUnpaidBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        Duyệt đã thu hết ({group.unpaidSplits.length} khoản •{" "}
                        {formatVND(group.unpaidTotal)})
                      </span>
                    </button>
                  )}
                </div>

                <div className="mt-3 divide-y divide-slate-200/60 border-t border-slate-200/60 pt-1">
                  {visiblePendingSplits.map(({ split, expense }) => {
                    const isClaimed = split.status === "claimed";
                    const isConfirmSpinning =
                      busyRowAction?.splitId === split.id &&
                      busyRowAction.type === "confirm";
                    const isResetSpinning =
                      busyRowAction?.splitId === split.id &&
                      busyRowAction.type === "reset";

                    return (
                      <div
                        key={split.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenExpenseDetail(expense)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            onOpenExpenseDetail(expense);
                          }
                        }}
                        className="-mx-1.5 flex cursor-pointer items-center justify-between gap-3 rounded-xl px-1.5 py-3 transition-colors last:pb-0 hover:bg-slate-900/2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {expense.title}
                          </p>

                          <div className="mt-1 flex items-center gap-1.5">
                            {isClaimed ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-500/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                {formatPaymentMethod(split.payment_method)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-slate-500/10 px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-400/20">
                                Chưa báo trả
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="text-sm font-bold text-teal-600 tabular-nums">
                            +{formatVND(split.amount)}
                          </span>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label="Xác nhận đã nhận"
                              title="Đã nhận"
                              disabled={isAnyActionBusy || !isOnline}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isClaimed) {
                                  void onConfirmSingle(split);
                                } else {
                                  onSetDirectConfirmPrompt({
                                    debtorId: group.debtorId,
                                    debtorName,
                                    splitIds: [split.id],
                                    totalAmount: split.amount,
                                    label: expense.title,
                                  });
                                }
                              }}
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/25 transition-all hover:bg-emerald-500 hover:text-white active:scale-90 disabled:opacity-50"
                            >
                              {isConfirmSpinning ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Check className="h-4 w-4" strokeWidth={2.5} />
                              )}
                            </button>

                            {isClaimed && (
                              <button
                                type="button"
                                aria-label="Báo chưa nhận được tiền"
                                title="Chưa nhận"
                                disabled={isAnyActionBusy || !isOnline}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onResetClaimed(split);
                                }}
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 ring-1 ring-rose-500/20 transition-all hover:bg-rose-500 hover:text-white active:scale-90 disabled:opacity-50"
                              >
                                {isResetSpinning ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <RotateCcw
                                    className="h-4 w-4"
                                    strokeWidth={2.25}
                                  />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <GroupOverflowFooter
                    totalCount={group.allPendingSplits.length}
                    visibleCount={visibleLimit}
                    onShowMore={() =>
                      onUpdateGroupLimit(
                        receiveGroupKey,
                        visibleLimit + GROUP_EXPAND_STEP,
                      )
                    }
                    onCollapse={() =>
                      onUpdateGroupLimit(receiveGroupKey, GROUP_PREVIEW_LIMIT)
                    }
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Confirmation Modal for Direct Unpaid Collection */}
      {directConfirmPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md sm:items-center sm:p-4"
          onClick={() => !isAnyActionBusy && onSetDirectConfirmPrompt(null)}
        >
          <div
            className="liquid-glass-sheet w-full max-w-md rounded-t-4xl p-5 sm:rounded-4xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Xác nhận đã nhận{" "}
                <span className="text-teal-600 tabular-nums">
                  {formatVND(directConfirmPrompt.totalAmount)}
                </span>{" "}
                từ {directConfirmPrompt.debtorName}?
              </h3>
              <button
                type="button"
                disabled={isAnyActionBusy || !isOnline}
                onClick={() => onSetDirectConfirmPrompt(null)}
                aria-label="Đóng"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 hover:bg-slate-900/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mb-4 text-xs leading-relaxed text-slate-600">
              {directConfirmPrompt.label} — người trả chưa bấm báo chuyển trên
              app. Xác nhận sẽ gạch nợ trực tiếp (tiền mặt / đã nhận ngoài app)
              và gửi thông báo hoàn tất cho{" "}
              <strong>{directConfirmPrompt.debtorName}</strong>.
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={isAnyActionBusy || !isOnline}
                onClick={() => onSetDirectConfirmPrompt(null)}
                className="flex-1 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-600 transition-all active:scale-[0.97] disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isAnyActionBusy || !isOnline}
                onClick={() =>
                  void onBatchConfirm(
                    `unpaid:${directConfirmPrompt.debtorId}`,
                    directConfirmPrompt.debtorId,
                    directConfirmPrompt.splitIds,
                    "cash",
                  )
                }
                className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-teal-600 to-emerald-600 py-3 text-sm font-semibold text-white shadow-md shadow-teal-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-teal-700 hover:to-emerald-700 active:scale-[0.98] disabled:opacity-60"
              >
                {isAnyActionBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    Đang duyệt...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-white" />
                    Xác nhận đã nhận
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
