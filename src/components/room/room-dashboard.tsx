"use client";

import { ExpenseDetailModal } from "@/components/expense/expense-detail-modal";
import { ExpenseSheet } from "@/components/expense/expense-sheet";
import { PaymentSheet } from "@/components/payment/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import { CycleSwitcherSheet } from "@/components/room/cycle-switcher-sheet";
import { RoomSwitcherSheet } from "@/components/room-switcher-sheet";
import { useIsClient } from "@/hooks";
import { classifyExpenseGroup } from "@/lib/categories";
import {
  formatPaymentMethod,
  formatShortDateTime,
  formatVND,
  normalizeVietnameseText,
} from "@/lib/format";
import {
  isIosBrowserNotStandalone,
  isPushOptedOut,
  isPushSupported,
  setPushOptedOut,
  subscribePushNotification,
} from "@/lib/push-client";
import { computeRoomBalances } from "@/lib/settlement";
import { createClient } from "@/lib/supabase/client";
import { fetchExpenseAuditLogs } from "@/lib/supabase/room-service";
import {
  formatMonthLabelPadded,
  parseCycleYearMonth,
} from "@/lib/vietnam-time";
import type {
  ExpenseAuditLog,
  ExpenseGroupId,
  ExpenseItem,
  ExpenseSplit,
  PaySplitItem,
  RoomMember,
} from "@/types";
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

const PAGE_SIZE = 15;

const DASHBOARD_FILTER_CHIPS: Array<{
  id: "all" | ExpenseGroupId;
  label: string;
}> = [
  { id: "all", label: "Tất cả" },
  { id: "food", label: "Đi chợ" },
  { id: "supplies", label: "Siêu thị" },
  { id: "utilities", label: "Điện nước" },
  { id: "other", label: "Khác" },
];

function getSplitTag(
  expense: ExpenseItem,
  memberMap: Map<string, RoomMember>,
  totalMembers: number,
): string {
  const splits = expense.splits;
  if (splits.length === 0) return "Chưa chia";

  const firstAmount = splits[0]?.amount ?? 0;
  const isEqual = splits.every((s) => Math.abs(s.amount - firstAmount) <= 1);

  if (isEqual && splits.length >= 3 && splits.length === totalMembers) {
    return `Chia đều ${splits.length} người`;
  }

  const names = splits
    .map((s) => memberMap.get(s.member_id)?.display_name ?? "Thành viên")
    .slice(0, 3);

  if (splits.length > 3) {
    return `${names.slice(0, 2).join(", ")} +${splits.length - 2}`;
  }

  return names.join(", ");
}

export function RoomDashboard() {
  const isClient = useIsClient();
  const {
    room,
    myRooms,
    members,
    currentMember,
    openCycle,
    selectedCycleId,
    selectedCycleLabel,
    isViewingPastCycle,
    cyclePendingSummaries,
    loadingCycle,
    expenses,
    pushEnabled,
    setPushEnabled,
    selectCycle,
    optimisticUpdateSplitStatus,
    optimisticBatchUpdateSplitStatus,
    optimisticDeleteExpense,
  } = useRoomData();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [cycleSwitcherOpen, setCycleSwitcherOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ExpenseGroupId>(
    "all",
  );
  const [paginationState, setPaginationState] = useState<{
    resetKey: string;
    count: number;
  }>({ resetKey: "", count: PAGE_SIZE });
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState<ExpenseItem | null>(
    null,
  );
  const [payContext, setPayContext] = useState<{
    splits: PaySplitItem[];
    toMember: RoomMember | undefined;
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<ExpenseAuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busySplitAction, setBusySplitAction] = useState<{
    splitId: string;
    type: "confirm" | "reset";
  } | null>(null);
  const [busyBatchExpenseId, setBusyBatchExpenseId] = useState<string | null>(
    null,
  );
  const [expandedApproveIds, setExpandedApproveIds] = useState<
    Record<string, boolean>
  >({});
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const auditRequestIdRef = useRef(0);

  const openCycleLabel = openCycle
    ? formatMonthLabelPadded(
        parseCycleYearMonth(openCycle.name, openCycle.created_at),
      )
    : selectedCycleLabel;

  const hasPastPendingDot = useMemo(
    () =>
      Object.entries(cyclePendingSummaries).some(
        ([cycleId, summary]) =>
          (!openCycle || cycleId !== openCycle.id) &&
          summary.roomPendingCount > 0,
      ),
    [cyclePendingSummaries, openCycle],
  );

  const showPushPrompt =
    isClient &&
    !promptDismissed &&
    isPushSupported() &&
    !isIosBrowserNotStandalone() &&
    !isPushOptedOut() &&
    !pushEnabled &&
    "Notification" in window &&
    Notification.permission === "default";

  const memberMap = useMemo(() => {
    const map = new Map<string, RoomMember>();
    for (const m of members) {
      map.set(m.id, m);
    }
    return map;
  }, [members]);

  // Keep selectedExpense synced when props refresh via Realtime
  const activeSelectedExpense = useMemo(() => {
    if (!selectedExpense) return null;
    return expenses.find((e) => e.id === selectedExpense.id) ?? null;
  }, [expenses, selectedExpense]);

  const { totalRoomSpend, balancesByMember, unsettledExpenses } = useMemo(
    () => computeRoomBalances(members, expenses),
    [members, expenses],
  );

  const normalizedQuery = useMemo(
    () => normalizeVietnameseText(searchQuery),
    [searchQuery],
  );

  const filteredUnsettledExpenses = useMemo(() => {
    return unsettledExpenses.filter((exp) => {
      if (categoryFilter !== "all" && classifyExpenseGroup(exp) !== categoryFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      const payerName = memberMap.get(exp.paid_by)?.display_name ?? "";
      return (
        normalizeVietnameseText(exp.title).includes(normalizedQuery) ||
        normalizeVietnameseText(payerName).includes(normalizedQuery)
      );
    });
  }, [unsettledExpenses, categoryFilter, normalizedQuery, memberMap]);

  const paginationResetKey = `${selectedCycleId}|${categoryFilter}|${normalizedQuery}`;
  const visibleCount =
    paginationState.resetKey === paginationResetKey
      ? paginationState.count
      : PAGE_SIZE;
  const visibleExpenses = useMemo(
    () => filteredUnsettledExpenses.slice(0, visibleCount),
    [filteredUnsettledExpenses, visibleCount],
  );
  const remainingExpenseCount =
    filteredUnsettledExpenses.length - visibleExpenses.length;
  const showFeedControls =
    unsettledExpenses.length >= 6 ||
    normalizedQuery.length > 0 ||
    categoryFilter !== "all";

  const myBalance = balancesByMember.get(currentMember.id) ?? 0;
  const isPositive = myBalance >= 0;
  const isAnySplitActionBusy =
    busySplitAction !== null || busyBatchExpenseId !== null;

  async function handleOpenExpense(expense: ExpenseItem) {
    const reqId = ++auditRequestIdRef.current;
    setSelectedExpense(expense);
    setDeleteError(null);
    setAuditLogs([]);
    setLoadingLogs(true);

    try {
      const supabase = createClient();
      const logs = await fetchExpenseAuditLogs(supabase, expense.id);
      if (auditRequestIdRef.current === reqId) {
        setAuditLogs(logs);
      }
    } finally {
      if (auditRequestIdRef.current === reqId) {
        setLoadingLogs(false);
      }
    }
  }

  async function handleSoftDelete(expenseId: string) {
    if (deletingId) return;
    setDeleteError(null);
    setDeletingId(expenseId);

    const { error } = await optimisticDeleteExpense(expenseId);
    setDeletingId(null);

    if (error) {
      setDeleteError(error);
      return;
    }

    setSelectedExpense(null);
  }

  async function handleSplitAction(
    split: ExpenseSplit,
    action: "confirm" | "reset",
  ) {
    if (isAnySplitActionBusy) return;
    setBusySplitAction({ splitId: split.id, type: action });
    await optimisticUpdateSplitStatus(
      split.id,
      action,
      action === "reset" ? null : (split.payment_method ?? "cash"),
    );
    setBusySplitAction(null);
  }

  async function handleBatchConfirmExpense(
    expenseId: string,
    claimedSplits: ExpenseSplit[],
  ) {
    if (isAnySplitActionBusy || claimedSplits.length === 0) return;
    setBusyBatchExpenseId(expenseId);
    await optimisticBatchUpdateSplitStatus({
      splitIds: claimedSplits.map((s) => s.id),
      action: "confirm",
      paymentMethod: null,
    });
    setBusyBatchExpenseId(null);
  }

  function toggleExpenseApproveExpand(expenseId: string) {
    setExpandedApproveIds((prev) => ({
      ...prev,
      [expenseId]: !prev[expenseId],
    }));
  }

  return (
    <div className="px-4 pt-5 pb-4">
      {/* Header */}
      <header className="mb-4 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setSwitcherOpen(true)}
            className="group inline-flex max-w-full items-center gap-1.5 rounded-xl py-0.5 text-left transition-all duration-150 active:scale-[0.97]"
          >
            <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
              {room.name}
            </h1>
            {myRooms.length > 1 && (
              <span className="shrink-0 rounded-full bg-slate-900/6 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-900/10 tabular-nums">
                {myRooms.length}
              </span>
            )}
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:text-sky-600" />
          </button>
          <p className="text-xs text-slate-500">
            {members.filter((m) => !m.left_at).length} thành viên • Sổ chợ trực
            tuyến
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCycleSwitcherOpen(true)}
          className={`liquid-glass-pill inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 hover:bg-white active:scale-[0.97] ${
            isViewingPastCycle
              ? "bg-amber-50/90 text-amber-800 ring-1 ring-amber-200/80"
              : "text-sky-600"
          }`}
        >
          {loadingCycle ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Calendar className="h-3.5 w-3.5" />
          )}
          <span className="tabular-nums">{selectedCycleLabel}</span>
          {hasPastPendingDot && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-amber-500"
              title="Có kỳ cũ chưa chốt hết"
            />
          )}
          <ChevronDown className="h-3.5 w-3.5 opacity-70" />
        </button>
      </header>

      {isViewingPastCycle && openCycle && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900">
          <span className="min-w-0 truncate font-medium">
            Đang xem lại kỳ <strong>{selectedCycleLabel}</strong>
          </span>
          <button
            type="button"
            onClick={() => void selectCycle(openCycle.id)}
            className="shrink-0 rounded-xl bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition-all hover:bg-slate-800 active:scale-[0.97]"
          >
            Về {openCycleLabel}
          </button>
        </div>
      )}

      {/* 1-Tap Push Prompt */}
      {showPushPrompt && (
        <div className="glass-card mb-4 flex items-center justify-between gap-3 border-sky-200/80 bg-sky-50/75 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600">
              <Bell className="h-4 w-4" />
            </div>
            <p className="text-xs font-medium text-slate-700">
              Bật thông báo để nhận báo ngay khi có khoản chi mới
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={enablingPush}
              onClick={async () => {
                setEnablingPush(true);
                setPushOptedOut(false);
                const res = await subscribePushNotification(
                  currentMember.user_id,
                );
                setEnablingPush(false);
                if (res.ok) {
                  setPushEnabled(true);
                  setPromptDismissed(true);
                }
              }}
              className="rounded-xl bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 active:scale-[0.97] disabled:opacity-60"
            >
              {enablingPush ? "..." : "Bật ngay"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPushOptedOut(true);
                setPromptDismissed(true);
              }}
              aria-label="Đóng"
              className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Fintech Liquid Glass Balance Banner */}
      <section
        className={`glass-card mb-5 p-5 ${
          isPositive ? "bg-teal-500/8" : "bg-rose-500/8"
        }`}
      >
        <div className="flex items-start justify-between">
          <div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                isPositive
                  ? "bg-teal-500/12 text-teal-700 ring-teal-500/20"
                  : "bg-rose-500/12 text-rose-700 ring-rose-500/20"
              }`}
            >
              {isPositive ? (
                <TrendingUp className="h-3.5 w-3.5" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5" />
              )}
              <span>{isPositive ? "Đang chi hộ" : "Đang nợ phòng"}</span>
            </span>
            <p
              className={`mt-1.5 text-3xl font-bold tracking-tight tabular-nums ${
                isPositive ? "text-teal-600" : "text-rose-600"
              }`}
            >
              {isPositive && myBalance > 0 ? "+" : ""}
              {formatVND(myBalance)}
            </p>
          </div>

          <div className="rounded-2xl border border-white/80 bg-white/65 px-3 py-2 text-right backdrop-blur-md">
            <p className="text-[11px] font-medium text-slate-500">
              Tổng chi kỳ này
            </p>
            <p className="text-sm font-bold text-slate-900 tabular-nums">
              {formatVND(totalRoomSpend)}
            </p>
          </div>
        </div>

        {/* Compact Roommate Balances */}
        {members.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-200/60 pt-3">
            {members
              .filter((m) => {
                if (m.id === currentMember.id) return false;
                const bal = balancesByMember.get(m.id) ?? 0;
                return !m.left_at || bal !== 0;
              })
              .map((m) => {
                const bal = balancesByMember.get(m.id) ?? 0;
                return (
                  <div
                    key={m.id}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/80 bg-white/75 px-2.5 py-1 text-xs shadow-2xs"
                  >
                    <span className="font-medium text-slate-600">
                      {m.display_name}
                      {m.left_at ? " (Đã rời)" : ""}:
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        bal >= 0 ? "text-teal-600" : "text-rose-600"
                      }`}
                    >
                      {bal > 0 ? "+" : ""}
                      {formatVND(bal)}
                    </span>
                  </div>
                );
              })}
          </div>
        )}
      </section>

      {/* Activity Feed */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-800">
            Chi tiêu gần đây ({unsettledExpenses.length})
          </h2>
          {(normalizedQuery || categoryFilter !== "all") && (
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {filteredUnsettledExpenses.length} kết quả
            </span>
          )}
        </div>

        {showFeedControls && (
          <div className="mb-3 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên món hoặc người trả..."
                className="glass-input w-full rounded-xl py-2 pl-8.5 pr-8 text-xs placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa tìm kiếm"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {DASHBOARD_FILTER_CHIPS.map((chip) => {
                const active = categoryFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setCategoryFilter(chip.id)}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-all active:scale-[0.97] ${
                      active
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-white/75 text-slate-600 ring-1 ring-slate-200/80 hover:bg-white"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {unsettledExpenses.length === 0 ? (
          <div className="glass-card flex flex-col items-center justify-center px-5 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-600">
              <ReceiptText className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">
              {expenses.length > 0
                ? "Tất cả khoản chi đã trả xong!"
                : "Chưa có khoản chi nào trong kỳ"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {expenses.length > 0
                ? "Các khoản đã hoàn tất được lưu tại Chốt sổ → Đã xong và Thống kê."
                : 'Bấm nút "+ Thêm chi tiêu" bên dưới để ghi món đầu tiên trong 3 giây.'}
            </p>
          </div>
        ) : filteredUnsettledExpenses.length === 0 ? (
          <div className="glass-card flex flex-col items-center justify-center px-5 py-8 text-center">
            <p className="text-sm font-semibold text-slate-700">
              Không tìm thấy khoản chi phù hợp
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setCategoryFilter("all");
              }}
              className="mt-2.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white active:scale-[0.97]"
            >
              Xóa bộ lọc
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleExpenses.map((expense) => {
              const payer = memberMap.get(expense.paid_by);
              const splitTag = getSplitTag(expense, memberMap, members.length);
              const isMyExpense = expense.paid_by === currentMember.id;

              const totalSplitsCount = expense.splits.length;
              const confirmedCount = expense.splits.filter(
                (s) => s.status === "confirmed",
              ).length;
              const allSettled =
                totalSplitsCount > 0 && confirmedCount === totalSplitsCount;

              const mySplit = expense.splits.find(
                (s) => s.member_id === currentMember.id,
              );
              const claimedSplits = isMyExpense
                ? expense.splits.filter((s) => s.status === "claimed")
                : [];
              const isExpanded = Boolean(expandedApproveIds[expense.id]);
              const isBatchBusy = busyBatchExpenseId === expense.id;
              const hasBottomAction =
                (!isMyExpense &&
                  (mySplit?.status === "unpaid" ||
                    mySplit?.status === "claimed")) ||
                claimedSplits.length > 0;

              return (
                <div
                  key={expense.id}
                  onClick={() => handleOpenExpense(expense)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      handleOpenExpense(expense);
                    }
                  }}
                  className="glass-card cursor-pointer p-4 transition-all duration-200 hover:bg-white/95 active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {expense.title}
                        </p>
                        {allSettled ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-500/20">
                            <CheckCircle2 className="h-3 w-3" />
                            Đã xong
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 ring-1 ring-sky-500/20 tabular-nums">
                            Đã trả {confirmedCount}/{totalSplitsCount}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span>
                          <strong
                            className={
                              isMyExpense
                                ? "font-semibold text-sky-600"
                                : "font-medium text-slate-700"
                            }
                          >
                            {payer?.display_name ?? "Thành viên"}
                            {isMyExpense ? " (Bạn)" : ""}
                            {payer?.left_at ? " (Đã rời)" : ""}
                          </strong>{" "}
                          trả
                        </span>
                        <span>•</span>
                        <span className="rounded-lg bg-slate-100/90 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/80">
                          {splitTag}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-400">
                        <Clock className="h-3 w-3" />
                        <span>
                          {formatShortDateTime(
                            expense.spent_at || expense.created_at,
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="text-base font-bold text-slate-900 tabular-nums">
                        {formatVND(expense.total_amount)}
                      </p>
                    </div>
                  </div>

                  {/* Single Compact Action Strip */}
                  {hasBottomAction && (
                    <div
                      className="mt-3 border-t border-slate-200/60 pt-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isMyExpense && mySplit?.status === "unpaid" && (
                        <button
                          type="button"
                          onClick={() =>
                            setPayContext({
                              splits: [{ split: mySplit, expense }],
                              toMember: payer,
                            })
                          }
                          className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 ring-1 ring-inset ring-white/25 transition-all hover:brightness-105 active:scale-[0.98]"
                        >
                          Trả {formatVND(mySplit.amount)}
                        </button>
                      )}

                      {!isMyExpense && mySplit?.status === "claimed" && (
                        <div className="flex items-center gap-2 rounded-2xl bg-amber-500/12 px-3 py-2 text-xs font-medium text-amber-700 ring-1 ring-amber-500/20">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                          <span className="truncate">
                            Đang chờ {payer?.display_name ?? "người ứng"} xác
                            nhận ({formatPaymentMethod(mySplit.payment_method)})
                          </span>
                        </div>
                      )}

                      {/* Claimed splits count === 1 -> 1 compact row with 2 round icon buttons */}
                      {claimedSplits.length === 1 &&
                        (() => {
                          const cs = claimedSplits[0];
                          const sender = memberMap.get(cs.member_id);
                          const isConfirmBusy =
                            busySplitAction?.splitId === cs.id &&
                            busySplitAction.type === "confirm";
                          const isResetBusy =
                            busySplitAction?.splitId === cs.id &&
                            busySplitAction.type === "reset";

                          return (
                            <div className="flex items-center justify-between gap-2 rounded-2xl bg-amber-500/[0.07] px-3 py-2 ring-1 ring-amber-500/15">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                                <p className="truncate text-xs font-medium text-slate-800">
                                  <strong>
                                    {sender?.display_name ?? "Thành viên"}
                                  </strong>{" "}
                                  đã báo chuyển
                                </p>
                                <span className="shrink-0 rounded-full bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-500/15">
                                  {formatPaymentMethod(cs.payment_method)}
                                </span>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="Xác nhận đã nhận"
                                  title="Đã nhận"
                                  disabled={isAnySplitActionBusy}
                                  onClick={() => handleSplitAction(cs, "confirm")}
                                  className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/25 transition-all hover:bg-emerald-500 hover:text-white active:scale-90 disabled:opacity-50"
                                >
                                  {isConfirmBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Check
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2.5}
                                    />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  aria-label="Báo chưa nhận được tiền"
                                  title="Chưa nhận"
                                  disabled={isAnySplitActionBusy}
                                  onClick={() => handleSplitAction(cs, "reset")}
                                  className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 ring-1 ring-rose-500/20 transition-all hover:bg-rose-500 hover:text-white active:scale-90 disabled:opacity-50"
                                >
                                  {isResetBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <RotateCcw
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2.25}
                                    />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })()}

                      {/* Claimed splits count >= 2 -> single summary strip + optional expandable list */}
                      {claimedSplits.length >= 2 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50/75 px-3 py-2 ring-1 ring-amber-200/70">
                            <button
                              type="button"
                              onClick={() =>
                                toggleExpenseApproveExpand(expense.id)
                              }
                              className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-slate-900">
                                  {claimedSplits.length} người chờ duyệt
                                </p>
                                <p className="truncate text-[11px] text-slate-500">
                                  {claimedSplits
                                    .map(
                                      (cs) =>
                                        memberMap.get(cs.member_id)
                                          ?.display_name ?? "Bạn",
                                    )
                                    .join(", ")}
                                </p>
                              </div>
                              <ChevronDown
                                className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200 ${
                                  isExpanded ? "rotate-180" : ""
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              disabled={isAnySplitActionBusy}
                              onClick={() =>
                                void handleBatchConfirmExpense(
                                  expense.id,
                                  claimedSplits,
                                )
                              }
                              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-md shadow-slate-900/15 ring-1 ring-inset ring-white/15 transition-all hover:bg-slate-800 active:scale-[0.98] disabled:opacity-60"
                            >
                              {isBatchBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
                              ) : (
                                <Check
                                  className="h-3 w-3 text-emerald-400"
                                  strokeWidth={2.5}
                                />
                              )}
                              <span>Duyệt tất cả</span>
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="divide-y divide-slate-200/60 rounded-2xl border border-white/80 bg-white/70 px-3">
                              {claimedSplits.map((cs) => {
                                const sender = memberMap.get(cs.member_id);
                                const isConfirmBusy =
                                  busySplitAction?.splitId === cs.id &&
                                  busySplitAction.type === "confirm";
                                const isResetBusy =
                                  busySplitAction?.splitId === cs.id &&
                                  busySplitAction.type === "reset";

                                return (
                                  <div
                                    key={cs.id}
                                    className="flex items-center justify-between gap-2 py-2"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate text-xs font-semibold text-slate-800">
                                        {sender?.display_name ?? "Thành viên"} •{" "}
                                        <span className="font-bold text-teal-600 tabular-nums">
                                          +{formatVND(cs.amount)}
                                        </span>
                                      </p>
                                      <p className="text-[10px] font-medium text-amber-700">
                                        {formatPaymentMethod(cs.payment_method)}
                                      </p>
                                    </div>

                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <button
                                        type="button"
                                        aria-label="Xác nhận đã nhận"
                                        title="Đã nhận"
                                        disabled={isAnySplitActionBusy}
                                        onClick={() =>
                                          handleSplitAction(cs, "confirm")
                                        }
                                        className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/25 transition-all hover:bg-emerald-500 hover:text-white active:scale-90 disabled:opacity-50"
                                      >
                                        {isConfirmBusy ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <Check
                                            className="h-3.5 w-3.5"
                                            strokeWidth={2.5}
                                          />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        aria-label="Báo chưa nhận được tiền"
                                        title="Chưa nhận"
                                        disabled={isAnySplitActionBusy}
                                        onClick={() =>
                                          handleSplitAction(cs, "reset")
                                        }
                                        className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 ring-1 ring-rose-500/20 transition-all hover:bg-rose-500 hover:text-white active:scale-90 disabled:opacity-50"
                                      >
                                        {isResetBusy ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <RotateCcw
                                            className="h-3.5 w-3.5"
                                            strokeWidth={2.25}
                                          />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {remainingExpenseCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setPaginationState({
                    resetKey: paginationResetKey,
                    count: visibleCount + PAGE_SIZE,
                  })
                }
                className="flex w-full items-center justify-center rounded-2xl border border-white/80 bg-white/75 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:bg-white active:scale-[0.98]"
              >
                Xem thêm (còn {remainingExpenseCount} khoản)
              </button>
            )}
          </div>
        )}
      </section>

      {/* Floating Action Button (FAB) */}
      <div className="pointer-events-none fixed bottom-24 left-1/2 z-40 flex w-full max-w-md -translate-x-1/2 justify-end px-4">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 ring-1 ring-inset ring-white/25 transition-all duration-200 hover:brightness-105 active:scale-[0.98]"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
          <span>Thêm chi tiêu</span>
        </button>
      </div>

      <RoomSwitcherSheet
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
      />

      <CycleSwitcherSheet
        open={cycleSwitcherOpen}
        onClose={() => setCycleSwitcherOpen(false)}
      />

      <ExpenseSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />

      <PaymentSheet
        open={Boolean(payContext)}
        onClose={() => setPayContext(null)}
        splits={payContext?.splits ?? []}
        toMember={payContext?.toMember}
      />

      <ExpenseDetailModal
        expense={activeSelectedExpense}
        memberMap={memberMap}
        currentMemberId={currentMember.id}
        auditLogs={auditLogs}
        loadingLogs={loadingLogs}
        actionSplitId={busySplitAction?.splitId ?? null}
        deletingId={deletingId}
        deleteError={deleteError}
        canDelete={!isViewingPastCycle}
        onClose={() => setSelectedExpense(null)}
        onPaySplit={(split, payer) => {
          if (!activeSelectedExpense) return;
          setPayContext({
            splits: [{ split, expense: activeSelectedExpense }],
            toMember: payer,
          });
        }}
        onSplitAction={handleSplitAction}
        onDeleteExpense={handleSoftDelete}
      />
    </div>
  );
}
