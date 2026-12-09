"use client";

import { ExpenseDetailModal } from "@/components/expense/expense-detail-modal";
import { PaymentSheet } from "@/components/payment/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import { useExpenseDetail } from "@/hooks";
import { formatMonthLabelPadded, parseCycleYearMonth } from "@/lib/date";
import { computePairwiseNetDebts, computeSettleOverview } from "@/lib/finance";
import { formatVND } from "@/lib/format";
import type {
  ExpenseSplit,
  PairwiseNetDebt,
  PaySplitItem,
  RoomMember,
  SettlementTransfer,
} from "@/types";
import { AlertCircle } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useRef, useState } from "react";
import { CollectTab, type DirectConfirmPrompt } from "./collect-tab";
import { DoneTab } from "./done-tab";
import { PairwiseNettingCard } from "./pairwise-netting-card";
import { PayTab } from "./pay-tab";

type SettleTab = "pay" | "receive" | "done";

function parseSettleTab(raw: string | null): SettleTab {
  if (raw === "receive" || raw === "collect") return "receive";
  if (raw === "done") return "done";
  return "pay";
}

function SettleViewContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");

  const {
    members,
    currentMember,
    openCycle,
    selectedCycleId,
    selectedCycleLabel,
    isViewingPastCycle,
    pastCyclesWithMyPending,
    selectCycle,
    expenses,
    transfers,
    isOnline,
    optimisticUpdateSplitStatus,
    optimisticBatchUpdateSplitStatus,
    optimisticSettlePairwiseNet,
    optimisticConfirmLegacyTransfer,
    optimisticDeleteExpense,
  } = useRoomData();

  const [manualTab, setManualTab] = useState<{
    param: string | null;
    tab: SettleTab;
  } | null>(null);
  const [groupVisibleCounts, setGroupVisibleCounts] = useState<
    Record<string, number>
  >({});

  const {
    activeSelectedExpense,
    auditLogs,
    loadingLogs,
    deletingId,
    deleteError,
    busySplitAction: detailBusySplitAction,
    openExpenseDetail,
    closeExpenseDetail,
    handleSoftDelete,
    handleSplitAction: handleDetailSplitAction,
  } = useExpenseDetail({
    expenses,
    optimisticUpdateSplitStatus,
    optimisticDeleteExpense,
  });

  const tab: SettleTab =
    manualTab?.param === tabParam ? manualTab.tab : parseSettleTab(tabParam);

  function handleSelectTab(nextTab: SettleTab) {
    setManualTab({ param: tabParam, tab: nextTab });
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `${pathname}?tab=${nextTab}`);
    }
  }

  const [payContext, setPayContext] = useState<{
    splits: PaySplitItem[];
    toMember: RoomMember | undefined;
    pairwisePair?: PairwiseNetDebt;
  } | null>(null);
  const [selectedPairKey, setSelectedPairKey] = useState<string | null>(null);

  const [deselectedIds, setDeselectedIds] = useState<Record<string, boolean>>(
    {},
  );
  const [busyRowAction, setBusyRowAction] = useState<{
    splitId: string;
    type: "confirm" | "reset";
  } | null>(null);
  const [busyGroupKey, setBusyGroupKey] = useState<string | null>(null);
  const [directConfirmPrompt, setDirectConfirmPrompt] =
    useState<DirectConfirmPrompt | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const actionInFlightRef = useRef(false);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const { toPayItems, toCollectItems, doneItems, totalToPay, totalToCollect } =
    useMemo(
      () => computeSettleOverview(expenses, currentMember.id),
      [expenses, currentMember.id],
    );

  const pairwiseDebts = useMemo(
    () => computePairwiseNetDebts(expenses, members),
    [expenses, members],
  );

  const openCycleLabel = openCycle
    ? formatMonthLabelPadded(
        parseCycleYearMonth(openCycle.name, openCycle.created_at),
      )
    : selectedCycleLabel;

  const isAnyActionBusy = busyRowAction !== null || busyGroupKey !== null;

  function toggleSplitSelection(splitId: string) {
    setDeselectedIds((prev) => ({
      ...prev,
      [splitId]: !prev[splitId],
    }));
  }

  function handleUpdateGroupLimit(groupKey: string, nextLimit: number) {
    setGroupVisibleCounts((prev) => ({
      ...prev,
      [groupKey]: nextLimit,
    }));
  }

  async function handleConfirmSingle(split: ExpenseSplit) {
    if (actionInFlightRef.current || isAnyActionBusy || !isOnline) return;
    actionInFlightRef.current = true;
    setBatchError(null);
    setBusyRowAction({ splitId: split.id, type: "confirm" });
    try {
      const { error } = await optimisticUpdateSplitStatus(
        split.id,
        "confirm",
        split.payment_method ?? "cash",
      );
      if (error) setBatchError(error);
    } finally {
      actionInFlightRef.current = false;
      setBusyRowAction(null);
    }
  }

  async function handleResetClaimed(split: ExpenseSplit) {
    if (actionInFlightRef.current || isAnyActionBusy || !isOnline) return;
    actionInFlightRef.current = true;
    setBatchError(null);
    setBusyRowAction({ splitId: split.id, type: "reset" });
    try {
      const { error } = await optimisticUpdateSplitStatus(
        split.id,
        "reset",
        null,
      );
      if (error) setBatchError(error);
    } finally {
      actionInFlightRef.current = false;
      setBusyRowAction(null);
    }
  }

  async function handleBatchConfirm(
    groupKey: string,
    debtorId: string,
    splitIds: string[],
    fallbackMethod: "cash" | null = null,
  ) {
    if (
      actionInFlightRef.current ||
      isAnyActionBusy ||
      !isOnline ||
      splitIds.length === 0
    ) {
      return;
    }
    actionInFlightRef.current = true;
    setBatchError(null);
    setBusyGroupKey(groupKey);

    try {
      const { error } = await optimisticBatchUpdateSplitStatus({
        splitIds,
        action: "confirm",
        paymentMethod: fallbackMethod,
        counterpartMemberId: debtorId,
      });

      if (error) {
        setBatchError(error);
      }
    } finally {
      actionInFlightRef.current = false;
      setBusyGroupKey(null);
      setDirectConfirmPrompt(null);
    }
  }

  async function handleProposeTie(pair: PairwiseNetDebt) {
    if (actionInFlightRef.current || isAnyActionBusy || !isOnline) return;
    actionInFlightRef.current = true;
    setBatchError(null);
    setBusyGroupKey(`pair:${pair.fromMemberId}:${pair.toMemberId}`);

    try {
      const { error } = await optimisticSettlePairwiseNet({
        pair,
        action: "claim",
        paymentMethod: "cash",
        methodDisplayLabel: "Cấn trừ hòa 0đ",
      });
      if (error) {
        setBatchError(error);
      }
    } finally {
      actionInFlightRef.current = false;
      setBusyGroupKey(null);
    }
  }

  async function handleConfirmPairwiseNet(pair: PairwiseNetDebt) {
    if (actionInFlightRef.current || isAnyActionBusy || !isOnline) return;
    actionInFlightRef.current = true;
    setBatchError(null);
    setBusyGroupKey(`pair:${pair.fromMemberId}:${pair.toMemberId}`);

    try {
      const { error } = await optimisticSettlePairwiseNet({
        pair,
        action: "confirm",
        paymentMethod: "cash",
      });
      if (error) {
        setBatchError(error);
      }
    } finally {
      actionInFlightRef.current = false;
      setBusyGroupKey(null);
    }
  }

  async function handleRevertPairwiseNet(pair: PairwiseNetDebt) {
    if (actionInFlightRef.current || isAnyActionBusy || !isOnline) return;
    actionInFlightRef.current = true;
    setBatchError(null);
    setBusyGroupKey(`pair:${pair.fromMemberId}:${pair.toMemberId}`);

    try {
      const { error } = await optimisticSettlePairwiseNet({
        pair,
        action: "revert",
        paymentMethod: null,
      });
      if (error) {
        setBatchError(error);
      }
    } finally {
      actionInFlightRef.current = false;
      setBusyGroupKey(null);
    }
  }

  async function handleConfirmLegacyTransfer(
    transfer: SettlementTransfer,
    matchingPair?: PairwiseNetDebt,
  ) {
    if (actionInFlightRef.current || isAnyActionBusy || !isOnline) return;
    actionInFlightRef.current = true;
    setBatchError(null);
    setBusyGroupKey(`legacy:${transfer.id}`);

    try {
      const { error } = await optimisticConfirmLegacyTransfer({
        transfer,
        matchingPair,
      });
      if (error) {
        setBatchError(error);
      }
    } finally {
      actionInFlightRef.current = false;
      setBusyGroupKey(null);
    }
  }

  return (
    <div className="space-y-3.5 px-4 pt-2 pb-4">
      {isViewingPastCycle && openCycle && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900">
          <span className="min-w-0 truncate font-medium">
            Đang xử lý công nợ kỳ <strong>{selectedCycleLabel}</strong>
          </span>
          <button
            type="button"
            onClick={() => void selectCycle(openCycle.id)}
            className="shrink-0 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:from-sky-600 hover:to-blue-700 active:scale-[0.97]"
          >
            Về {openCycleLabel}
          </button>
        </div>
      )}

      {!isViewingPastCycle &&
        pastCyclesWithMyPending.length > 0 &&
        (() => {
          const alert = pastCyclesWithMyPending[0];
          const totalOldPending = pastCyclesWithMyPending.reduce(
            (sum, item) => sum + item.myPendingCount,
            0,
          );
          const targetTab: SettleTab = alert.myPayCount > 0 ? "pay" : "receive";

          return (
            <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/85 px-3.5 py-2.5 text-xs text-amber-900 shadow-2xs">
              <div className="flex min-w-0 items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <p className="min-w-0 truncate font-medium">
                  {pastCyclesWithMyPending.length === 1
                    ? `Còn ${alert.myPendingCount} khoản từ ${alert.label} chưa chốt`
                    : `Còn ${totalOldPending} khoản từ ${pastCyclesWithMyPending.length} kỳ trước (${alert.label}) chưa chốt`}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await selectCycle(alert.cycle.id);
                  handleSelectTab(targetTab);
                }}
                className="shrink-0 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:from-sky-600 hover:to-blue-700 active:scale-[0.97]"
              >
                Xem ngay
              </button>
            </div>
          );
        })()}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => handleSelectTab("pay")}
          aria-label={`Xem các khoản cần trả: ${toPayItems.length} khoản, ${formatVND(totalToPay)}`}
          className="glass-card w-full p-3.5 text-left transition-all hover:bg-white/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Bạn cần trả
          </p>
          <p className="mt-1 text-xl font-bold text-rose-600 tabular-nums">
            {formatVND(totalToPay)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {toPayItems.length} khoản
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab("receive")}
          aria-label={`Xem các khoản chờ thu: ${toCollectItems.length} khoản, ${formatVND(totalToCollect)}`}
          className="glass-card w-full p-3.5 text-left transition-all hover:bg-white/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Bạn chờ thu
          </p>
          <p className="mt-1 text-xl font-bold text-teal-600 tabular-nums">
            {formatVND(totalToCollect)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {toCollectItems.length} khoản
          </p>
        </button>
      </div>

      <PairwiseNettingCard
        pairs={pairwiseDebts}
        legacyTransfers={transfers}
        memberMap={memberMap}
        currentMemberId={currentMember.id}
        isRoomAdmin={
          currentMember.role === "admin" || currentMember.role === "owner"
        }
        isOnline={isOnline}
        busyKey={busyGroupKey}
        selectedPairKey={selectedPairKey}
        onSelectPairKey={setSelectedPairKey}
        onPayPairwise={(pair) =>
          setPayContext({
            splits: pair.fromPayItems,
            toMember: pair.toMember,
            pairwisePair: pair,
          })
        }
        onProposeTie={handleProposeTie}
        onConfirmPairwise={handleConfirmPairwiseNet}
        onRevertPairwise={handleRevertPairwiseNet}
        onConfirmLegacyTransfer={handleConfirmLegacyTransfer}
        onOpenExpenseDetail={openExpenseDetail}
      />

      {/* iOS Segmented Control */}
      <div className="liquid-glass-pill grid grid-cols-3 rounded-full p-1">
        <button
          type="button"
          onClick={() => handleSelectTab("pay")}
          className={`rounded-full py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
            tab === "pay"
              ? "bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/25"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Cần trả ({toPayItems.length})
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab("receive")}
          className={`rounded-full py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
            tab === "receive"
              ? "bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/25"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Chờ thu ({toCollectItems.length})
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab("done")}
          className={`rounded-full py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
            tab === "done"
              ? "bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/25"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Đã xong ({doneItems.length})
        </button>
      </div>

      {batchError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {batchError}
        </div>
      )}

      {tab === "pay" && (
        <PayTab
          selectedCycleId={selectedCycleId}
          expenses={expenses}
          pairwiseDebts={pairwiseDebts}
          memberMap={memberMap}
          currentMemberId={currentMember.id}
          deselectedIds={deselectedIds}
          groupVisibleCounts={groupVisibleCounts}
          busyRowAction={busyRowAction}
          isAnyActionBusy={isAnyActionBusy}
          isOnline={isOnline}
          onToggleSplit={toggleSplitSelection}
          onUpdateGroupLimit={handleUpdateGroupLimit}
          onPaySplits={(splits, toMember) =>
            setPayContext({ splits, toMember })
          }
          onResetClaimed={handleResetClaimed}
          onOpenExpenseDetail={openExpenseDetail}
          onOpenPairwise={(pair) =>
            setSelectedPairKey(`${pair.fromMemberId}:${pair.toMemberId}`)
          }
        />
      )}

      {tab === "receive" && (
        <CollectTab
          selectedCycleId={selectedCycleId}
          expenses={expenses}
          pairwiseDebts={pairwiseDebts}
          memberMap={memberMap}
          currentMemberId={currentMember.id}
          groupVisibleCounts={groupVisibleCounts}
          busyRowAction={busyRowAction}
          busyGroupKey={busyGroupKey}
          isAnyActionBusy={isAnyActionBusy}
          isOnline={isOnline}
          directConfirmPrompt={directConfirmPrompt}
          onSetDirectConfirmPrompt={setDirectConfirmPrompt}
          onUpdateGroupLimit={handleUpdateGroupLimit}
          onConfirmSingle={handleConfirmSingle}
          onResetClaimed={handleResetClaimed}
          onBatchConfirm={handleBatchConfirm}
          onOpenExpenseDetail={openExpenseDetail}
          onOpenPairwise={(pair) =>
            setSelectedPairKey(`${pair.fromMemberId}:${pair.toMemberId}`)
          }
        />
      )}

      {tab === "done" && (
        <DoneTab
          selectedCycleId={selectedCycleId}
          doneItems={doneItems}
          currentMemberId={currentMember.id}
          memberMap={memberMap}
          onOpenExpenseDetail={openExpenseDetail}
        />
      )}

      <ExpenseDetailModal
        expense={activeSelectedExpense}
        memberMap={memberMap}
        currentMemberId={currentMember.id}
        isRoomAdmin={
          currentMember.role === "admin" || currentMember.role === "owner"
        }
        auditLogs={auditLogs}
        loadingLogs={loadingLogs}
        actionSplitId={detailBusySplitAction?.splitId ?? null}
        deletingId={deletingId}
        deleteError={deleteError}
        canDelete={!isViewingPastCycle}
        isOnline={isOnline}
        onClose={closeExpenseDetail}
        onPaySplit={(split, payer) => {
          if (!activeSelectedExpense) return;
          const targetExpense = activeSelectedExpense;
          closeExpenseDetail();
          setPayContext({
            splits: [{ split, expense: targetExpense }],
            toMember: payer,
          });
        }}
        onSplitAction={handleDetailSplitAction}
        onDeleteExpense={handleSoftDelete}
      />

      <PaymentSheet
        open={Boolean(payContext)}
        onClose={() => setPayContext(null)}
        splits={payContext?.splits ?? []}
        toMember={payContext?.toMember}
        amountOverride={payContext?.pairwisePair?.netAmount}
        pairwiseSummary={
          payContext?.pairwisePair?.isTwoWayOffset
            ? {
                grossFromOwes: payContext.pairwisePair.grossFromOwes,
                grossToOwes: payContext.pairwisePair.grossToOwes,
              }
            : undefined
        }
        onSubmitClaim={
          payContext?.pairwisePair
            ? async ({ paymentMethod, methodDisplayLabel }) =>
                optimisticSettlePairwiseNet({
                  pair: payContext.pairwisePair!,
                  action: "claim",
                  paymentMethod,
                  methodDisplayLabel,
                })
            : undefined
        }
      />
    </div>
  );
}

export function SettleView() {
  return (
    <Suspense fallback={<div className="min-h-[40dvh]" />}>
      <SettleViewContent />
    </Suspense>
  );
}
