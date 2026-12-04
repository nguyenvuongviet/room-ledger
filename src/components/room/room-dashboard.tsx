"use client";

import { ExpenseDetailModal } from "@/components/expense/expense-detail-modal";
import { ExpenseSheet } from "@/components/expense/expense-sheet";
import { PaymentSheet } from "@/components/payment/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import { useExpenseDetail, useIsClient } from "@/hooks";
import { classifyExpenseGroup } from "@/lib/categories";
import { formatVND, normalizeVietnameseText } from "@/lib/format";
import {
  isIosBrowserNotStandalone,
  isPushOptedOut,
  isPushSupported,
  setPushOptedOut,
  subscribePushNotification,
} from "@/lib/push-client";
import { computeRoomBalances } from "@/lib/settlement";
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
  PaySplitItem,
  RoomMember,
} from "@/types";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Clock,
  Plus,
  ReceiptText,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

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
    members,
    currentMember,
    openCycle,
    selectedCycleId,
    selectedCycleLabel,
    isViewingPastCycle,
    expenses,
    pushEnabled,
    setPushEnabled,
    selectCycle,
    optimisticUpdateSplitStatus,
    optimisticDeleteExpense,
  } = useRoomData();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ExpenseGroupId>(
    "all",
  );
  const [paginationState, setPaginationState] = useState<{
    resetKey: string;
    count: number;
  }>({ resetKey: "", count: PAGE_SIZE });
  const [collapsedDays, setCollapsedDays] = useState<Record<string, boolean>>(
    {},
  );
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);
  const [payContext, setPayContext] = useState<{
    splits: PaySplitItem[];
    toMember: RoomMember | undefined;
  } | null>(null);

  const {
    activeSelectedExpense,
    auditLogs,
    loadingLogs,
    deletingId,
    deleteError,
    busySplitAction,
    openExpenseDetail,
    closeExpenseDetail,
    handleSoftDelete,
    handleSplitAction,
  } = useExpenseDetail({
    expenses,
    optimisticUpdateSplitStatus,
    optimisticDeleteExpense,
  });

  const todayVnParts = useMemo(
    () => (isClient ? getVietnamDateParts() : null),
    [isClient],
  );

  const openCycleLabel = openCycle
    ? formatMonthLabelPadded(
        parseCycleYearMonth(openCycle.name, openCycle.created_at),
      )
    : selectedCycleLabel;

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

  const { totalRoomSpend, balancesByMember } = useMemo(
    () => computeRoomBalances(members, expenses),
    [members, expenses],
  );

  const activeCycleExpenses = useMemo(
    () => expenses.filter((e) => !e.deleted_at),
    [expenses],
  );

  // Single top action shortcut summary for current cycle
  const { myTotalUnpaid, myUnpaidCount, myPendingApproveCount } =
    useMemo(() => {
      let unpaidSum = 0;
      let unpaidCnt = 0;
      let approveCnt = 0;

      for (const exp of activeCycleExpenses) {
        for (const s of exp.splits) {
          if (s.member_id === exp.paid_by) continue;
          if (
            exp.paid_by !== currentMember.id &&
            s.member_id === currentMember.id &&
            s.status === "unpaid"
          ) {
            unpaidSum += s.amount;
            unpaidCnt += 1;
          } else if (
            exp.paid_by === currentMember.id &&
            s.status === "claimed"
          ) {
            approveCnt += 1;
          }
        }
      }

      return {
        myTotalUnpaid: unpaidSum,
        myUnpaidCount: unpaidCnt,
        myPendingApproveCount: approveCnt,
      };
    }, [activeCycleExpenses, currentMember.id]);

  const normalizedQuery = useMemo(
    () => normalizeVietnameseText(searchQuery),
    [searchQuery],
  );

  const filteredExpenses = useMemo(() => {
    return activeCycleExpenses.filter((exp) => {
      if (
        categoryFilter !== "all" &&
        classifyExpenseGroup(exp) !== categoryFilter
      ) {
        return false;
      }
      if (!normalizedQuery) return true;
      const payerName = memberMap.get(exp.paid_by)?.display_name ?? "";
      return (
        normalizeVietnameseText(exp.title).includes(normalizedQuery) ||
        normalizeVietnameseText(payerName).includes(normalizedQuery)
      );
    });
  }, [activeCycleExpenses, categoryFilter, normalizedQuery, memberMap]);

  const paginationResetKey = `${selectedCycleId}|${categoryFilter}|${normalizedQuery}`;
  const visibleCount =
    paginationState.resetKey === paginationResetKey
      ? paginationState.count
      : PAGE_SIZE;

  const visibleExpenses = useMemo(
    () => filteredExpenses.slice(0, visibleCount),
    [filteredExpenses, visibleCount],
  );

  const dailyGroups = useMemo(() => {
    const groups: Array<{
      dateKey: string;
      dayLabel: string;
      dayTotal: number;
      items: ExpenseItem[];
    }> = [];
    const groupMap = new Map<string, (typeof groups)[number]>();

    for (const exp of visibleExpenses) {
      const dateKey = getVietnamDateKey(exp.spent_at || exp.created_at);
      let group = groupMap.get(dateKey);
      if (!group) {
        group = {
          dateKey,
          dayLabel: formatVietnamDayHeader(dateKey, todayVnParts),
          dayTotal: 0,
          items: [],
        };
        groupMap.set(dateKey, group);
        groups.push(group);
      }
      group.items.push(exp);
      group.dayTotal += exp.total_amount;
    }

    return groups;
  }, [visibleExpenses, todayVnParts]);

  const remainingExpenseCount =
    filteredExpenses.length - visibleExpenses.length;
  const showFeedControls =
    activeCycleExpenses.length >= 6 ||
    normalizedQuery.length > 0 ||
    categoryFilter !== "all";

  const myBalance = balancesByMember.get(currentMember.id) ?? 0;
  const isPositive = myBalance >= 0;

  return (
    <div className="px-4 pt-2 pb-4">
      {isViewingPastCycle && openCycle && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900">
          <span className="min-w-0 truncate font-medium">
            Đang xem lại kỳ <strong>{selectedCycleLabel}</strong>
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
        className={`glass-card mb-4 p-5 ${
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

      {/* Single Top Action Shortcut Strip (Max 1 strip) */}
      {myTotalUnpaid > 0 ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-white/85 px-3.5 py-2.5 shadow-[0_4px_20px_rgba(37,99,235,0.06)] ring-1 ring-blue-500/15 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" />
            <p className="truncate text-xs font-medium text-slate-600 tabular-nums">
              Bạn đang nợ{" "}
              <strong className="font-bold text-rose-600">
                {formatVND(myTotalUnpaid)}
              </strong>{" "}
              <span className="text-slate-500">({myUnpaidCount} khoản)</span>
            </p>
          </div>
          <Link
            href={`/room/${room.id}/settle?tab=pay`}
            className="shrink-0 rounded-full bg-linear-to-r from-blue-600 to-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-blue-700 hover:to-indigo-700 active:scale-95"
          >
            Trả gộp ngay →
          </Link>
        </div>
      ) : myPendingApproveCount > 0 ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-white/85 px-3.5 py-2.5 shadow-[0_4px_20px_rgba(37,99,235,0.06)] ring-1 ring-blue-500/15 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
            <p className="truncate text-xs font-medium text-slate-600 tabular-nums">
              Có{" "}
              <strong className="font-bold text-slate-900">
                {myPendingApproveCount}
              </strong>{" "}
              <span className="text-slate-500">khoản chờ bạn xác nhận</span>
            </p>
          </div>
          <Link
            href={`/room/${room.id}/settle?tab=collect`}
            className="shrink-0 rounded-full bg-linear-to-r from-teal-600 to-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-teal-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-teal-700 hover:to-emerald-700 active:scale-95"
          >
            Duyệt ngay →
          </Link>
        </div>
      ) : null}

      {/* Activity Feed */}
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-800">
            Chi tiêu gần đây ({activeCycleExpenses.length})
          </h2>
          {(normalizedQuery || categoryFilter !== "all") && (
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {filteredExpenses.length} kết quả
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

            <div className="no-scrollbar -mx-1 -my-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1.5">
              {DASHBOARD_FILTER_CHIPS.map((chip) => {
                const active = categoryFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setCategoryFilter(chip.id)}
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

        {activeCycleExpenses.length === 0 ? (
          <div className="glass-card flex flex-col items-center justify-center px-5 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-600">
              <ReceiptText className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">
              Chưa có khoản chi nào trong kỳ
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Bấm nút &ldquo;+ Thêm chi tiêu&rdquo; bên dưới để ghi món đầu tiên
              trong 3 giây.
            </p>
          </div>
        ) : filteredExpenses.length === 0 ? (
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
              className="mt-2.5 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-blue-700 hover:to-indigo-700 active:scale-[0.97]"
            >
              Xóa bộ lọc
            </button>
          </div>
        ) : (
          <div>
            {dailyGroups.map((group, dayIndex) => {
              const hasManualToggle = group.dateKey in collapsedDays;
              const isCollapsed = normalizedQuery
                ? false
                : hasManualToggle
                  ? Boolean(collapsedDays[group.dateKey])
                  : dayIndex >= 3;

              return (
                <div key={group.dateKey} className="mt-4 first:mt-1">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() =>
                      setCollapsedDays((prev) => ({
                        ...prev,
                        [group.dateKey]: !isCollapsed,
                      }))
                    }
                    className="mb-2 flex w-full cursor-pointer items-center justify-between px-1.5 py-1.5 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-800"
                  >
                    <span className="flex items-center gap-1.5">
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${
                          isCollapsed ? "-rotate-90" : ""
                        }`}
                      />
                      <span>{group.dayLabel}</span>
                      <span className="rounded-full bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-600 tabular-nums">
                        {group.items.length} khoản
                      </span>
                    </span>
                    <span className="text-slate-600 tabular-nums">
                      Tổng {formatVND(group.dayTotal)}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="glass-card divide-y divide-slate-200/85 overflow-hidden rounded-3xl">
                      {group.items.map((expense) => {
                        const payer = memberMap.get(expense.paid_by);
                        const splitTag = getSplitTag(
                          expense,
                          memberMap,
                          members.length,
                        );
                        const isPayer = expense.paid_by === currentMember.id;

                        const totalSplitsCount = expense.splits.length;
                        const paidCount = expense.splits.filter(
                          (s) => s.status === "confirmed",
                        ).length;
                        const isAllSettled =
                          totalSplitsCount > 0 &&
                          paidCount === totalSplitsCount;

                        const mySplit = expense.splits.find(
                          (s) => s.member_id === currentMember.id,
                        );
                        const remainingToCollect = isPayer
                          ? expense.splits.reduce(
                              (sum, s) =>
                                s.member_id !== currentMember.id &&
                                s.status !== "confirmed"
                                  ? sum + s.amount
                                  : sum,
                              0,
                            )
                          : 0;
                        const claimedCount = isPayer
                          ? expense.splits.filter(
                              (s) =>
                                s.member_id !== currentMember.id &&
                                s.status === "claimed",
                            ).length
                          : 0;

                        const isMyUnpaid =
                          !isPayer && mySplit?.status === "unpaid";
                        const isMyClaimed =
                          !isPayer && mySplit?.status === "claimed";
                        const timeHHmm = formatVietnamTimeHHmm(
                          expense.spent_at || expense.created_at,
                        );

                        const rowAccentClass = isMyUnpaid
                          ? "bg-rose-500/[0.02]"
                          : isPayer && claimedCount > 0
                            ? "bg-amber-500/[0.02]"
                            : isAllSettled
                              ? "bg-slate-50/45"
                              : "";

                        return (
                          <div
                            key={expense.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => openExpenseDetail(expense)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                openExpenseDetail(expense);
                              }
                            }}
                            className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-900/2.5 active:bg-slate-900/4 ${rowAccentClass}`}
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              {/* Row 1: Title + progress pill + payer pending approve pill */}
                              <div className="flex min-w-0 items-center gap-1.5">
                                <p
                                  className={`truncate text-[15px] font-semibold ${
                                    isAllSettled
                                      ? "text-slate-600"
                                      : "text-slate-900"
                                  }`}
                                >
                                  {expense.title}
                                </p>
                                {isAllSettled ? (
                                  <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-500/20">
                                    ✓ Đã xong
                                  </span>
                                ) : (
                                  <span className="shrink-0 rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 ring-1 ring-sky-500/20 tabular-nums">
                                    Đã trả {paidCount}/{totalSplitsCount}
                                  </span>
                                )}
                                {isPayer && claimedCount > 0 && (
                                  <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-500/20 tabular-nums">
                                    {claimedCount} chờ duyệt
                                  </span>
                                )}
                              </div>

                              {/* Row 2: Payer • split tag pill */}
                              <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs text-slate-500">
                                <span className="shrink-0">
                                  <strong
                                    className={
                                      isPayer
                                        ? "font-semibold text-sky-600"
                                        : "font-medium text-slate-700"
                                    }
                                  >
                                    {payer?.display_name ?? "Thành viên"}
                                    {isPayer ? " (Bạn)" : ""}
                                    {payer?.left_at ? " (Đã rời)" : ""}
                                  </strong>{" "}
                                  trả
                                </span>
                                <span className="shrink-0">•</span>
                                <span className="min-w-0 truncate rounded-lg bg-slate-100/90 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/80">
                                  {splitTag}
                                </span>
                              </div>

                              {/* Row 3: Short time HH:mm (no repeated date) */}
                              {timeHHmm && (
                                <div className="flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                                  <Clock className="h-3 w-3 shrink-0" />
                                  <span>{timeHHmm}</span>
                                </div>
                              )}
                            </div>

                            {/* Right Column: Personal-First 2-line impact + ChevronRight */}
                            <div className="flex shrink-0 items-center gap-2.5 text-right">
                              {isMyUnpaid && mySplit ? (
                                <div>
                                  <p className="text-[15px] font-bold text-rose-600 tabular-nums">
                                    -{formatVND(mySplit.amount)}
                                  </p>
                                  <p className="text-[11px] font-medium text-slate-400 tabular-nums">
                                    Tổng {formatVND(expense.total_amount)}
                                  </p>
                                </div>
                              ) : isMyClaimed && mySplit ? (
                                <div>
                                  <p className="text-[15px] font-bold text-amber-600 tabular-nums">
                                    -{formatVND(mySplit.amount)}
                                  </p>
                                  <p className="text-[11px] font-medium text-amber-600/80 tabular-nums">
                                    Chờ duyệt •{" "}
                                    {formatVND(expense.total_amount)}
                                  </p>
                                </div>
                              ) : isPayer && remainingToCollect > 0 ? (
                                <div>
                                  <p className="text-[15px] font-bold text-teal-600 tabular-nums">
                                    +{formatVND(remainingToCollect)}
                                  </p>
                                  <p className="text-[11px] font-medium text-slate-400 tabular-nums">
                                    Ứng {formatVND(expense.total_amount)}
                                  </p>
                                </div>
                              ) : (
                                <div>
                                  <p className="text-[15px] font-semibold text-slate-400 tabular-nums">
                                    {formatVND(expense.total_amount)}
                                  </p>
                                  {!isPayer &&
                                  mySplit?.status === "confirmed" ? (
                                    <p className="text-[11px] font-medium text-emerald-600/80 tabular-nums">
                                      Đã trả {formatVND(mySplit.amount)}
                                    </p>
                                  ) : isPayer ? (
                                    <p className="text-[11px] font-medium text-emerald-600/80">
                                      Đã thu đủ
                                    </p>
                                  ) : (
                                    <p className="text-[11px] text-slate-400">
                                      Không chia bạn
                                    </p>
                                  )}
                                </div>
                              )}

                              <ChevronRight className="h-4 w-4 text-slate-300" />
                            </div>
                          </div>
                        );
                      })}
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
                className="mt-3 flex w-full items-center justify-center rounded-2xl border border-white/80 bg-white/75 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:bg-white active:scale-[0.98]"
              >
                Xem thêm (còn {remainingExpenseCount} khoản)
              </button>
            )}
          </div>
        )}
      </section>

      {/* Floating Action Button (FAB) */}
      <div className="pointer-events-none fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5rem)] left-1/2 z-40 flex w-full max-w-md -translate-x-1/2 justify-end px-4">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 ring-1 ring-inset ring-white/25 transition-all duration-200 hover:brightness-105 active:scale-[0.98]"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
          <span>Thêm chi tiêu</span>
        </button>
      </div>

      <ExpenseSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />

      <ExpenseDetailModal
        expense={activeSelectedExpense}
        memberMap={memberMap}
        currentMemberId={currentMember.id}
        isRoomAdmin={
          currentMember.role === "admin" || currentMember.role === "owner"
        }
        auditLogs={auditLogs}
        loadingLogs={loadingLogs}
        actionSplitId={busySplitAction?.splitId ?? null}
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
        onSplitAction={handleSplitAction}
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
