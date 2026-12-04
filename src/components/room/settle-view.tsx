"use client";

import { ExpenseDetailModal } from "@/components/expense/expense-detail-modal";
import { PaymentSheet } from "@/components/payment/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import { useExpenseDetail, useIsClient } from "@/hooks";
import { EXPENSE_GROUPS, classifyExpenseGroup } from "@/lib/categories";
import {
  formatCompactVND,
  formatPaymentMethod,
  formatShortDateTime,
  formatVND,
  normalizeVietnameseText,
} from "@/lib/format";
import {
  computeSettleOverview,
  groupReceivablesByDebtor,
  groupUnpaidSplitsByReceiver,
} from "@/lib/settlement";
import {
  formatMonthLabelPadded,
  formatVietnamDayHeader,
  formatVietnamTimeHHmm,
  getVietnamDateKey,
  getVietnamDateParts,
  parseCycleYearMonth,
} from "@/lib/vietnam-time";
import type {
  ExpenseGroupId,
  ExpenseItem,
  ExpenseSplit,
  PaySplitItem,
  RoomMember,
} from "@/types";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Layers,
  Loader2,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";

type SettleTab = "pay" | "receive" | "done";
type DoneDirectionFilter = "all" | "in" | "out";

const GROUP_PREVIEW_LIMIT = 5;
const GROUP_EXPAND_STEP = 15;
const DONE_PAGE_SIZE = 15;

const DONE_GROUP_LABELS: Record<ExpenseGroupId, string> = {
  food: "Đi chợ",
  supplies: "Siêu thị",
  utilities: "Điện nước",
  other: "Khác",
};

const DONE_GROUP_CHIPS = EXPENSE_GROUPS.map((group) => ({
  id: group.id,
  label: DONE_GROUP_LABELS[group.id],
}));

function getDoneItemTimestampIso(
  split: ExpenseSplit,
  expense: ExpenseItem,
): string {
  return (
    split.confirmed_at ||
    split.paid_at ||
    expense.spent_at ||
    expense.created_at
  );
}

function GroupOverflowFooter({
  totalCount,
  visibleCount,
  onShowMore,
  onCollapse,
}: {
  totalCount: number;
  visibleCount: number;
  onShowMore: () => void;
  onCollapse: () => void;
}) {
  if (totalCount <= GROUP_PREVIEW_LIMIT) return null;
  const remaining = Math.max(totalCount - visibleCount, 0);
  const isExpanded = visibleCount > GROUP_PREVIEW_LIMIT;

  return (
    <div className="mt-1 flex items-center justify-center gap-4 pt-2">
      {remaining > 0 && (
        <button
          type="button"
          onClick={onShowMore}
          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 transition-colors hover:text-sky-700"
        >
          <span>Xem thêm {remaining} khoản nữa</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      )}
      {isExpanded && (
        <button
          type="button"
          onClick={onCollapse}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-800"
        >
          <span>Thu gọn</span>
          <ChevronDown className="h-3.5 w-3.5 rotate-180" />
        </button>
      )}
    </div>
  );
}

interface DirectConfirmPrompt {
  debtorId: string;
  debtorName: string;
  splitIds: string[];
  totalAmount: number;
  label: string;
}

function parseSettleTab(raw: string | null): SettleTab {
  if (raw === "receive" || raw === "collect") return "receive";
  if (raw === "done") return "done";
  return "pay";
}

function SettleViewContent() {
  const isClient = useIsClient();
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
    optimisticUpdateSplitStatus,
    optimisticBatchUpdateSplitStatus,
    optimisticDeleteExpense,
  } = useRoomData();

  const [manualTab, setManualTab] = useState<{
    param: string | null;
    tab: SettleTab;
  } | null>(null);
  const [groupVisibleCounts, setGroupVisibleCounts] = useState<
    Record<string, number>
  >({});
  const [doneSearch, setDoneSearch] = useState("");
  const [doneDirectionFilter, setDoneDirectionFilter] =
    useState<DoneDirectionFilter>("all");
  const [doneGroupFilter, setDoneGroupFilter] = useState<
    "all" | ExpenseGroupId
  >("all");
  const [doneCollapsedDays, setDoneCollapsedDays] = useState<
    Record<string, boolean>
  >({});
  const [donePagination, setDonePagination] = useState<{
    resetKey: string;
    count: number;
  }>({ resetKey: "", count: DONE_PAGE_SIZE });

  const todayVnParts = useMemo(
    () => (isClient ? getVietnamDateParts() : null),
    [isClient],
  );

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
  } | null>(null);

  // Track deselected unpaid split IDs so all splits default to checked without effect sync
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

  const memberMap = useMemo(() => {
    const map = new Map<string, RoomMember>();
    for (const m of members) {
      map.set(m.id, m);
    }
    return map;
  }, [members]);

  const { toPayItems, toCollectItems, doneItems, totalToPay, totalToCollect } =
    useMemo(
      () => computeSettleOverview(expenses, currentMember.id),
      [expenses, currentMember.id],
    );

  const unpaidGroups = useMemo(
    () => groupUnpaidSplitsByReceiver(expenses, members, currentMember.id),
    [expenses, members, currentMember.id],
  );

  const claimedToPayItems = useMemo(
    () => toPayItems.filter(({ split }) => split.status === "claimed"),
    [toPayItems],
  );

  const receivableGroups = useMemo(
    () => groupReceivablesByDebtor(expenses, members, currentMember.id),
    [expenses, members, currentMember.id],
  );

  const openCycleLabel = openCycle
    ? formatMonthLabelPadded(
        parseCycleYearMonth(openCycle.name, openCycle.created_at),
      )
    : selectedCycleLabel;

  const normalizedDoneSearch = useMemo(
    () => normalizeVietnameseText(doneSearch),
    [doneSearch],
  );

  const filteredDoneItems = useMemo(() => {
    const filtered = doneItems.filter(({ split, expense }) => {
      const isIncoming = expense.paid_by === currentMember.id;
      if (doneDirectionFilter === "in" && !isIncoming) return false;
      if (doneDirectionFilter === "out" && isIncoming) return false;
      if (
        doneGroupFilter !== "all" &&
        classifyExpenseGroup(expense) !== doneGroupFilter
      ) {
        return false;
      }
      if (!normalizedDoneSearch) return true;
      const payerName = memberMap.get(expense.paid_by)?.display_name ?? "";
      const debtorName = memberMap.get(split.member_id)?.display_name ?? "";
      return (
        normalizeVietnameseText(expense.title).includes(normalizedDoneSearch) ||
        normalizeVietnameseText(payerName).includes(normalizedDoneSearch) ||
        normalizeVietnameseText(debtorName).includes(normalizedDoneSearch)
      );
    });

    return filtered.sort((a, b) => {
      const msA = Date.parse(getDoneItemTimestampIso(a.split, a.expense));
      const msB = Date.parse(getDoneItemTimestampIso(b.split, b.expense));
      return (Number.isNaN(msB) ? 0 : msB) - (Number.isNaN(msA) ? 0 : msA);
    });
  }, [
    doneItems,
    currentMember.id,
    doneDirectionFilter,
    doneGroupFilter,
    normalizedDoneSearch,
    memberMap,
  ]);

  const doneResetKey = `${selectedCycleId}|${doneDirectionFilter}|${doneGroupFilter}|${normalizedDoneSearch}`;
  const doneVisibleCount =
    donePagination.resetKey === doneResetKey
      ? donePagination.count
      : DONE_PAGE_SIZE;
  const visibleDoneItems = useMemo(
    () => filteredDoneItems.slice(0, doneVisibleCount),
    [filteredDoneItems, doneVisibleCount],
  );
  const remainingDoneCount = filteredDoneItems.length - visibleDoneItems.length;

  const doneDailyGroups = useMemo(() => {
    const groups: Array<{
      dateKey: string;
      dayLabel: string;
      inTotal: number;
      outTotal: number;
      items: typeof visibleDoneItems;
    }> = [];
    const groupMap = new Map<string, (typeof groups)[number]>();

    for (const item of visibleDoneItems) {
      const timestampIso = getDoneItemTimestampIso(item.split, item.expense);
      const dateKey = getVietnamDateKey(timestampIso);
      let group = groupMap.get(dateKey);
      if (!group) {
        group = {
          dateKey,
          dayLabel: formatVietnamDayHeader(dateKey, todayVnParts),
          inTotal: 0,
          outTotal: 0,
          items: [],
        };
        groupMap.set(dateKey, group);
        groups.push(group);
      }
      group.items.push(item);
      if (item.expense.paid_by === currentMember.id) {
        group.inTotal += item.split.amount;
      } else {
        group.outTotal += item.split.amount;
      }
    }

    return groups;
  }, [visibleDoneItems, todayVnParts, currentMember.id]);

  const isAnyActionBusy = busyRowAction !== null || busyGroupKey !== null;

  function toggleSplitSelection(splitId: string) {
    setDeselectedIds((prev) => ({
      ...prev,
      [splitId]: !prev[splitId],
    }));
  }

  async function handleConfirmSingle(split: ExpenseSplit) {
    if (isAnyActionBusy) return;
    setBatchError(null);
    setBusyRowAction({ splitId: split.id, type: "confirm" });
    const { error } = await optimisticUpdateSplitStatus(
      split.id,
      "confirm",
      split.payment_method ?? "cash",
    );
    if (error) setBatchError(error);
    setBusyRowAction(null);
  }

  async function handleResetClaimed(split: ExpenseSplit) {
    if (isAnyActionBusy) return;
    setBatchError(null);
    setBusyRowAction({ splitId: split.id, type: "reset" });
    const { error } = await optimisticUpdateSplitStatus(split.id, "reset", null);
    if (error) setBatchError(error);
    setBusyRowAction(null);
  }

  async function handleBatchConfirm(
    groupKey: string,
    debtorId: string,
    splitIds: string[],
    fallbackMethod: "cash" | null = null,
  ) {
    if (isAnyActionBusy || splitIds.length === 0) return;
    setBatchError(null);
    setBusyGroupKey(groupKey);

    const { error } = await optimisticBatchUpdateSplitStatus({
      splitIds,
      action: "confirm",
      paymentMethod: fallbackMethod,
      counterpartMemberId: debtorId,
    });

    if (error) {
      setBatchError(error);
    }
    setBusyGroupKey(null);
    setDirectConfirmPrompt(null);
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
            className="shrink-0 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:from-blue-700 hover:to-indigo-700 active:scale-[0.97]"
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
          const targetTab: SettleTab =
            alert.myPayCount > 0 ? "pay" : "receive";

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
                className="shrink-0 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:from-blue-700 hover:to-indigo-700 active:scale-[0.97]"
              >
                Xem ngay
              </button>
            </div>
          );
        })()}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-card p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Bạn cần trả
          </p>
          <p className="mt-1 text-xl font-bold text-rose-600 tabular-nums">
            {formatVND(totalToPay)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {toPayItems.length} khoản
          </p>
        </div>

        <div className="glass-card p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Bạn chờ thu
          </p>
          <p className="mt-1 text-xl font-bold text-teal-600 tabular-nums">
            {formatVND(totalToCollect)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {toCollectItems.length} khoản
          </p>
        </div>
      </div>

      {/* iOS Segmented Control */}
      <div className="liquid-glass-pill grid grid-cols-3 rounded-full p-1">
        <button
          type="button"
          onClick={() => handleSelectTab("pay")}
          className={`rounded-full py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
            tab === "pay"
              ? "bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25 ring-1 ring-inset ring-white/25"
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
              ? "bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25 ring-1 ring-inset ring-white/25"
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
              ? "bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25 ring-1 ring-inset ring-white/25"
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

      {/* TAB 1: CẦN TRẢ */}
      {tab === "pay" && (
        <div className="space-y-3">
          {toPayItems.length === 0 ? (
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
          ) : (
            <>
              {unpaidGroups.map((group) => {
                const receiverName =
                  group.receiver?.display_name ?? "Thành viên";
                const isMulti = group.items.length >= 2;

                if (!isMulti) {
                  const singleItem = group.items[0];
                  return (
                    <div
                      key={group.receiverId}
                      role="button"
                      tabIndex={0}
                      onClick={() => openExpenseDetail(singleItem.expense)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          openExpenseDetail(singleItem.expense);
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
                              {receiverName}
                              {group.receiver?.left_at ? " (Đã rời)" : ""}
                            </strong>
                          </p>
                          <p className="mt-1 text-[11px] text-slate-400">
                            {formatShortDateTime(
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
                        onClick={(e) => {
                          e.stopPropagation();
                          setPayContext({
                            splits: [singleItem],
                            toMember: group.receiver,
                          });
                        }}
                        className="mt-3 flex w-full items-center justify-center rounded-2xl bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 ring-1 ring-inset ring-white/25 transition-all hover:brightness-105 active:scale-[0.98]"
                      >
                        Trả ngay {formatVND(singleItem.split.amount)}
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
                const allSelected =
                  selectedItems.length === group.items.length;

                return (
                  <div key={group.receiverId} className="glass-card p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-slate-900">
                            Trả cho {receiverName}
                            {group.receiver?.left_at ? " (Đã rời)" : ""}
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
                      disabled={selectedItems.length === 0}
                      onClick={() =>
                        setPayContext({
                          splits: selectedItems,
                          toMember: group.receiver,
                        })
                      }
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 ring-1 ring-inset ring-white/25 transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:bg-none disabled:text-slate-400 disabled:shadow-none disabled:ring-0"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>
                        {selectedItems.length === 0
                          ? "Chọn ít nhất 1 khoản"
                          : allSelected
                            ? `Thanh toán gộp (${group.items.length} khoản • ${formatVND(selectedTotal)})`
                            : `Thanh toán gộp (${selectedItems.length}/${group.items.length} khoản • ${formatVND(selectedTotal)})`}
                      </span>
                    </button>

                    <div className="mt-3 divide-y divide-slate-200/60 border-t border-slate-200/60 pt-2">
                      {(() => {
                        const payGroupKey = `${selectedCycleId}:pay:${group.receiverId}`;
                        const visibleLimit =
                          groupVisibleCounts[payGroupKey] ??
                          GROUP_PREVIEW_LIMIT;
                        const visiblePayItems = group.items.slice(
                          0,
                          visibleLimit,
                        );

                        return (
                          <>
                            {visiblePayItems.map((item) => {
                              const checked = !deselectedIds[item.split.id];
                              return (
                                <div
                                  key={item.split.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() =>
                                    openExpenseDetail(item.expense)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      openExpenseDetail(item.expense);
                                    }
                                  }}
                                  className="-mx-1.5 flex cursor-pointer items-center justify-between gap-2 rounded-xl px-1.5 py-2.5 transition-colors first:pt-1.5 last:pb-0 hover:bg-slate-900/[0.02]"
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                    <button
                                      type="button"
                                      aria-label={`Chọn ${item.expense.title}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleSplitSelection(item.split.id);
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
                                        {checked && (
                                          <Check className="h-3 w-3 stroke-3" />
                                        )}
                                      </span>
                                    </button>
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-xs font-semibold text-slate-900">
                                        {item.expense.title}
                                      </p>
                                      <p className="text-[11px] text-slate-400">
                                        {formatShortDateTime(
                                          item.expense.spent_at ||
                                            item.expense.created_at,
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
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPayContext({
                                          splits: [item],
                                          toMember: group.receiver,
                                        });
                                      }}
                                      className="rounded-lg bg-slate-100/90 px-2 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200/80 hover:bg-slate-200/70 active:scale-[0.96]"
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
                                setGroupVisibleCounts((prev) => ({
                                  ...prev,
                                  [payGroupKey]:
                                    (prev[payGroupKey] ?? GROUP_PREVIEW_LIMIT) +
                                    GROUP_EXPAND_STEP,
                                }))
                              }
                              onCollapse={() =>
                                setGroupVisibleCounts((prev) => ({
                                  ...prev,
                                  [payGroupKey]: GROUP_PREVIEW_LIMIT,
                                }))
                              }
                            />
                          </>
                        );
                      })()}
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
                        onClick={() => openExpenseDetail(item.expense)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            openExpenseDetail(item.expense);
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
                                {payer?.display_name ?? "Thành viên"}
                                {payer?.left_at ? " (Đã rời)" : ""}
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
                              {formatPaymentMethod(item.split.payment_method)})
                              — chờ duyệt
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPayContext({
                                splits: [item],
                                toMember: payer,
                              });
                            }}
                            className="font-semibold text-sky-600"
                          >
                            Trả lại
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: CHỜ THU (Gom theo từng thành viên nợ B, C...) */}
      {tab === "receive" && (
        <div className="space-y-3">
          {receivableGroups.length === 0 ? (
            <div className="glass-card flex flex-col items-center px-5 py-10 text-center">
              <CheckCircle2 className="mb-2 h-7 w-7 text-teal-500" />
              <p className="text-sm font-semibold text-slate-800">
                Không có khoản nào đang chờ thu
              </p>
            </div>
          ) : (
            receivableGroups.map((group) => {
              const debtorName = group.debtor?.display_name ?? "Thành viên";
              const claimedGroupKey = `claimed:${group.debtorId}`;
              const unpaidGroupKey = `unpaid:${group.debtorId}`;
              const isClaimedBusy = busyGroupKey === claimedGroupKey;
              const isUnpaidBusy = busyGroupKey === unpaidGroupKey;

              return (
                <div key={group.debtorId} className="glass-card p-4">
                  {/* Debtor Card Header */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {debtorName}
                          {group.debtor?.left_at ? " (Đã rời)" : ""} nợ bạn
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

                  {/* Quick Approve Header Actions */}
                  <div className="mt-3 space-y-2">
                    {group.claimedSplits.length > 0 && (
                      <button
                        type="button"
                        disabled={isAnyActionBusy}
                        onClick={() =>
                          handleBatchConfirm(
                            claimedGroupKey,
                            group.debtorId,
                            group.claimedSplits.map((i) => i.split.id),
                            null,
                          )
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-teal-600 to-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-teal-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-teal-700 hover:to-emerald-700 active:scale-[0.98] disabled:opacity-60"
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
                        disabled={isAnyActionBusy}
                        onClick={() =>
                          setDirectConfirmPrompt({
                            debtorId: group.debtorId,
                            debtorName,
                            splitIds: group.unpaidSplits.map((i) => i.split.id),
                            totalAmount: group.unpaidTotal,
                            label: `${group.unpaidSplits.length} khoản chưa báo trả`,
                          })
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-teal-500/12 px-4 py-2.5 text-xs font-semibold text-teal-700 ring-1 ring-teal-500/25 transition-all hover:bg-teal-500/20 active:scale-[0.98] disabled:opacity-60"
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

                  {/* Individual Expense Rows with Compact Icon Buttons */}
                  <div className="mt-3 divide-y divide-slate-200/60 border-t border-slate-200/60 pt-1">
                    {(() => {
                      const receiveGroupKey = `${selectedCycleId}:receive:${group.debtorId}`;
                      const visibleLimit =
                        groupVisibleCounts[receiveGroupKey] ??
                        GROUP_PREVIEW_LIMIT;
                      const visiblePendingSplits =
                        group.allPendingSplits.slice(0, visibleLimit);

                      return (
                        <>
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
                                onClick={() => openExpenseDetail(expense)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    openExpenseDetail(expense);
                                  }
                                }}
                                className="-mx-1.5 flex cursor-pointer items-center justify-between gap-3 rounded-xl px-1.5 py-3 transition-colors last:pb-0 hover:bg-slate-900/[0.02]"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold text-slate-900">
                                    {expense.title}
                                  </p>

                                  <div className="mt-1 flex items-center gap-1.5">
                                    {isClaimed ? (
                                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-500/20">
                                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                        {formatPaymentMethod(
                                          split.payment_method,
                                        )}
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
                                      disabled={isAnyActionBusy}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (isClaimed) {
                                          void handleConfirmSingle(split);
                                        } else {
                                          setDirectConfirmPrompt({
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
                                        <Check
                                          className="h-4 w-4"
                                          strokeWidth={2.5}
                                        />
                                      )}
                                    </button>

                                    {isClaimed && (
                                      <button
                                        type="button"
                                        aria-label="Báo chưa nhận được tiền"
                                        title="Chưa nhận"
                                        disabled={isAnyActionBusy}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleResetClaimed(split);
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
                              setGroupVisibleCounts((prev) => ({
                                ...prev,
                                [receiveGroupKey]:
                                  (prev[receiveGroupKey] ??
                                    GROUP_PREVIEW_LIMIT) + GROUP_EXPAND_STEP,
                              }))
                            }
                            onCollapse={() =>
                              setGroupVisibleCounts((prev) => ({
                                ...prev,
                                [receiveGroupKey]: GROUP_PREVIEW_LIMIT,
                              }))
                            }
                          />
                        </>
                      );
                    })()}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: ĐÃ XONG */}
      {tab === "done" && (
        <div className="space-y-3">
          {doneItems.length > 0 && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={doneSearch}
                  onChange={(e) => setDoneSearch(e.target.value)}
                  placeholder="Tìm giao dịch đã xong..."
                  className="glass-input w-full rounded-xl py-2 pl-8.5 pr-8 text-xs placeholder:text-slate-400"
                />
                {doneSearch && (
                  <button
                    type="button"
                    onClick={() => setDoneSearch("")}
                    aria-label="Xóa tìm kiếm"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="no-scrollbar -mx-1 -my-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDoneDirectionFilter("all");
                    setDoneGroupFilter("all");
                  }}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-all active:scale-[0.97] ${
                    doneDirectionFilter === "all" && doneGroupFilter === "all"
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25 ring-1 ring-inset ring-blue-600"
                      : "bg-white/85 text-slate-600 ring-1 ring-inset ring-slate-200/80 hover:bg-white hover:text-blue-600"
                  }`}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDoneDirectionFilter((prev) =>
                      prev === "in" ? "all" : "in",
                    )
                  }
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-all active:scale-[0.97] ${
                    doneDirectionFilter === "in"
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25 ring-1 ring-inset ring-blue-600"
                      : "bg-white/85 text-slate-600 ring-1 ring-inset ring-slate-200/80 hover:bg-white hover:text-blue-600"
                  }`}
                >
                  Đã thu (+)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDoneDirectionFilter((prev) =>
                      prev === "out" ? "all" : "out",
                    )
                  }
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-all active:scale-[0.97] ${
                    doneDirectionFilter === "out"
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25 ring-1 ring-inset ring-blue-600"
                      : "bg-white/85 text-slate-600 ring-1 ring-inset ring-slate-200/80 hover:bg-white hover:text-blue-600"
                  }`}
                >
                  Đã trả (-)
                </button>

                <span
                  className="mx-0.5 h-3.5 w-px shrink-0 bg-slate-300/80"
                  aria-hidden="true"
                />

                {DONE_GROUP_CHIPS.map((chip) => {
                  const active = doneGroupFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() =>
                        setDoneGroupFilter((prev) =>
                          prev === chip.id ? "all" : chip.id,
                        )
                      }
                      className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-all active:scale-[0.97] ${
                        active
                          ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25 ring-1 ring-inset ring-blue-600"
                          : "bg-white/85 text-slate-600 ring-1 ring-inset ring-slate-200/80 hover:bg-white hover:text-blue-600"
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {doneItems.length === 0 ? (
            <div className="glass-card flex flex-col items-center px-5 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Chưa có giao dịch nào hoàn tất
              </p>
            </div>
          ) : filteredDoneItems.length === 0 ? (
            <div className="glass-card flex flex-col items-center px-5 py-8 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Không tìm thấy giao dịch phù hợp
              </p>
              <button
                type="button"
                onClick={() => {
                  setDoneSearch("");
                  setDoneDirectionFilter("all");
                  setDoneGroupFilter("all");
                }}
                className="mt-2.5 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-blue-700 hover:to-indigo-700 active:scale-[0.97]"
              >
                Xóa bộ lọc
              </button>
            </div>
          ) : (
            <div>
              {doneDailyGroups.map((group, dayIndex) => {
                const collapseKey = `${selectedCycleId}:${group.dateKey}`;
                const hasManualToggle = collapseKey in doneCollapsedDays;
                const isCollapsed = normalizedDoneSearch
                  ? false
                  : hasManualToggle
                    ? Boolean(doneCollapsedDays[collapseKey])
                    : dayIndex >= 3;

                return (
                  <div key={group.dateKey} className="mt-4 first:mt-1">
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      onClick={() =>
                        setDoneCollapsedDays((prev) => ({
                          ...prev,
                          [collapseKey]: !isCollapsed,
                        }))
                      }
                      className="mb-2 flex w-full cursor-pointer items-center justify-between gap-2 px-1.5 py-1.5 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-800"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                            isCollapsed ? "-rotate-90" : ""
                          }`}
                        />
                        <span className="truncate">{group.dayLabel}</span>
                        <span className="shrink-0 rounded-full bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-600 tabular-nums">
                          {group.items.length} giao dịch
                        </span>
                      </span>

                      <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                        {group.inTotal > 0 && group.outTotal > 0 ? (
                          <>
                            <span className="text-teal-600">
                              Thu +{formatCompactVND(group.inTotal)}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="text-slate-600">
                              Trả -{formatCompactVND(group.outTotal)}
                            </span>
                          </>
                        ) : group.inTotal > 0 ? (
                          <span className="text-teal-600">
                            Tổng thu +{formatVND(group.inTotal)}
                          </span>
                        ) : (
                          <span className="text-slate-600">
                            Tổng trả -{formatVND(group.outTotal)}
                          </span>
                        )}
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className="glass-card divide-y divide-slate-200/85 overflow-hidden rounded-3xl">
                        {group.items.map(({ split, expense }) => {
                          const payer = memberMap.get(expense.paid_by);
                          const debtor = memberMap.get(split.member_id);
                          const isIncoming =
                            expense.paid_by === currentMember.id;
                          const timestampIso = getDoneItemTimestampIso(
                            split,
                            expense,
                          );
                          const shortTime =
                            formatVietnamTimeHHmm(timestampIso);

                          return (
                            <div
                              key={split.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => openExpenseDetail(expense)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  openExpenseDetail(expense);
                                }
                              }}
                              className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-900/[0.025] active:bg-slate-900/[0.04]"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex min-w-0 items-center gap-2">
                                  <p className="truncate text-[15px] font-semibold text-slate-900">
                                    {expense.title}
                                  </p>
                                  <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-500/20">
                                    ✓ Đã xong
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                                  <span className="text-slate-600">
                                    {isIncoming
                                      ? `Nhận từ ${debtor?.display_name ?? "bạn"}${debtor?.left_at ? " (Đã rời)" : ""}`
                                      : `Đã trả ${payer?.display_name ?? "bạn"}${payer?.left_at ? " (Đã rời)" : ""}`}
                                  </span>
                                  <span className="text-slate-300">•</span>
                                  <span className="text-slate-500">
                                    {formatPaymentMethod(split.payment_method)}
                                  </span>
                                  {shortTime && (
                                    <>
                                      <span className="text-slate-300">•</span>
                                      <span className="text-slate-400 tabular-nums">
                                        {shortTime}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                <span
                                  className={`text-[15px] font-bold tabular-nums ${
                                    isIncoming
                                      ? "text-teal-600"
                                      : "text-slate-700"
                                  }`}
                                >
                                  {isIncoming ? "+" : "-"}
                                  {formatVND(split.amount)}
                                </span>
                                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {remainingDoneCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setDonePagination({
                      resetKey: doneResetKey,
                      count: doneVisibleCount + DONE_PAGE_SIZE,
                    })
                  }
                  className="mt-3 flex w-full items-center justify-center rounded-2xl border border-white/80 bg-white/75 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:bg-white active:scale-[0.98]"
                >
                  Xem thêm (còn {remainingDoneCount} giao dịch)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Lightweight Confirmation Modal for Direct Unpaid Collection */}
      {directConfirmPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md sm:items-center sm:p-4"
          onClick={() => !isAnyActionBusy && setDirectConfirmPrompt(null)}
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
                disabled={isAnyActionBusy}
                onClick={() => setDirectConfirmPrompt(null)}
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
                disabled={isAnyActionBusy}
                onClick={() => setDirectConfirmPrompt(null)}
                className="flex-1 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-600 transition-all active:scale-[0.97] disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isAnyActionBusy}
                onClick={() =>
                  void handleBatchConfirm(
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
