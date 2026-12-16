"use client";

import { ExpenseDetailModal } from "@/components/expense/expense-detail-modal";
import { ExpenseSheet } from "@/components/expense/expense-sheet";
import { PaymentSheet } from "@/components/payment/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import { DailyGroupSection } from "@/components/ui/daily-group-section";
import { LoadMoreButton } from "@/components/ui/load-more-button";
import {
  SearchFilterBar,
  type FilterChipOption,
} from "@/components/ui/search-filter-bar";
import {
  useDailyAccordion,
  useExpenseDetail,
  useIsClient,
  usePagination,
} from "@/hooks";
import { EXPENSE_GROUPS, classifyExpenseGroup } from "@/lib/categories";
import {
  formatMonthLabelPadded,
  getVietnamDateParts,
  groupItemsByVNDay,
  parseCycleYearMonth,
} from "@/lib/date";
import { submitExpenseBatch } from "@/lib/expense-submit";
import { computeRoomBalances, getExpenseActionSummary } from "@/lib/finance";
import {
  formatMemberName,
  formatVND,
  normalizeVietnameseText,
} from "@/lib/format";
import { removeOfflineExpenseDraft, useOfflineDrafts } from "@/lib/offline";
import {
  isIosBrowserNotStandalone,
  isPushOptedOut,
  isPushSupported,
  setPushOptedOut,
  subscribePushNotification,
} from "@/lib/push-client";
import type { ExpenseGroupId, PaySplitItem, RoomMember } from "@/types";
import {
  Bell,
  CloudUpload,
  Loader2,
  Plus,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ExpenseListRow } from "./expense-list-row";

const DASHBOARD_FILTER_LABELS: Record<ExpenseGroupId, string> = {
  food: "Đi chợ",
  supplies: "Siêu thị",
  utilities: "Điện nước",
  other: "Khác",
};

/**
 * Sổ chợ (Room Dashboard) — Personal-First Daily Accordion Ledger.
 */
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
    isOnline,
    pushEnabled,
    setPushEnabled,
    selectCycle,
    refreshRoomData,
    notifyRoomUpdated,
    optimisticUpdateSplitStatus,
    optimisticDeleteExpense,
  } = useRoomData();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetSpentDate, setSheetSpentDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ExpenseGroupId>(
    "all",
  );
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);
  const [syncingDrafts, setSyncingDrafts] = useState(false);
  const [draftSyncError, setDraftSyncError] = useState<string | null>(null);
  const draftSyncInFlightRef = useRef(false);
  const offlineDrafts = useOfflineDrafts(room.id);
  const totalDraftItemCount = useMemo(
    () => offlineDrafts.reduce((sum, d) => sum + d.items.length, 0),
    [offlineDrafts],
  );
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

  function openExpenseSheet() {
    const today = getVietnamDateParts();
    setSheetSpentDate(
      `${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}`,
    );
    setSheetOpen(true);
  }

  const showPushPrompt =
    isClient &&
    !promptDismissed &&
    isPushSupported() &&
    !isIosBrowserNotStandalone() &&
    !isPushOptedOut() &&
    !pushEnabled &&
    "Notification" in window &&
    Notification.permission === "default";

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members],
  );

  const { totalRoomSpend, balancesByMember } = useMemo(
    () => computeRoomBalances(members, expenses),
    [members, expenses],
  );

  const activeCycleExpenses = useMemo(
    () => expenses.filter((e) => !e.deleted_at),
    [expenses],
  );

  const { myTotalUnpaid, myUnpaidCount, myPendingApproveCount } = useMemo(
    () => getExpenseActionSummary(activeCycleExpenses, currentMember.id),
    [activeCycleExpenses, currentMember.id],
  );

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
  const {
    visibleCount,
    remainingCount: remainingExpenseCount,
    loadMore,
  } = usePagination(filteredExpenses.length, paginationResetKey, 15);

  const { isDayCollapsed, toggleDay } = useDailyAccordion(selectedCycleId, 0);

  const visibleExpenses = useMemo(
    () => filteredExpenses.slice(0, visibleCount),
    [filteredExpenses, visibleCount],
  );

  const dailyGroups = useMemo(() => {
    const grouped = groupItemsByVNDay(
      visibleExpenses,
      (exp) => exp.spent_at || exp.created_at,
      todayVnParts,
    );
    return grouped.map((group) => ({
      ...group,
      dayTotal: group.items.reduce((sum, exp) => sum + exp.total_amount, 0),
    }));
  }, [visibleExpenses, todayVnParts]);

  const filterChips: FilterChipOption[] = [
    {
      id: "all",
      label: "Tất cả",
      active: categoryFilter === "all",
      onClick: () => setCategoryFilter("all"),
    },
    ...EXPENSE_GROUPS.map((group) => ({
      id: group.id,
      label: DASHBOARD_FILTER_LABELS[group.id],
      active: categoryFilter === group.id,
      onClick: () => setCategoryFilter(group.id),
    })),
  ];

  const showFeedControls =
    activeCycleExpenses.length >= 6 ||
    normalizedQuery.length > 0 ||
    categoryFilter !== "all";

  const myBalance = balancesByMember.get(currentMember.id) ?? 0;
  const isPositive = myBalance >= 0;

  async function handleSendOfflineDrafts() {
    if (
      draftSyncInFlightRef.current ||
      !isOnline ||
      offlineDrafts.length === 0
    ) {
      return;
    }
    draftSyncInFlightRef.current = true;
    setDraftSyncError(null);
    setSyncingDrafts(true);

    try {
      let anySucceeded = false;
      let firstErr: string | null = null;

      for (const draft of offlineDrafts) {
        const payerName =
          memberMap.get(draft.paidBy)?.display_name ??
          currentMember.display_name;

        const res = await submitExpenseBatch({
          roomId: room.id,
          paidBy: draft.paidBy,
          currentMemberId: currentMember.id,
          currentMemberName: currentMember.display_name,
          payerName,
          items: draft.items,
          spentAt: draft.spentAt,
          selectedIds: draft.selectedIds,
          splitMode: draft.splitMode,
          customAmounts: draft.customAmounts,
        });

        if (res.succeededCount > 0 && res.failedCount === 0) {
          removeOfflineExpenseDraft(room.id, draft.id);
          anySucceeded = true;
        } else {
          if (res.succeededCount > 0) {
            anySucceeded = true;
          }
          if (!firstErr && res.error) {
            firstErr = res.error;
          }
          if (res.timedOut) {
            break;
          }
        }
      }

      if (anySucceeded) {
        if (isViewingPastCycle && openCycle) {
          await selectCycle(openCycle.id);
        }
        await refreshRoomData();
        notifyRoomUpdated("expense_created");
      } else if (firstErr) {
        await refreshRoomData();
      }

      if (firstErr) {
        setDraftSyncError(firstErr);
      }
    } catch {
      setDraftSyncError("Không thể gửi bản nháp lúc này. Vui lòng thử lại.");
    } finally {
      draftSyncInFlightRef.current = false;
      setSyncingDrafts(false);
    }
  }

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
            className="shrink-0 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:from-sky-600 hover:to-blue-700 active:scale-[0.97]"
          >
            Về {openCycleLabel}
          </button>
        </div>
      )}

      {/* Offline Draft Queue Reminder */}
      {totalDraftItemCount > 0 && (
        <div className="mb-3 space-y-2 rounded-2xl border border-sky-200/80 bg-sky-50/90 px-3.5 py-2.5 text-xs text-slate-800 shadow-2xs">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <CloudUpload className="h-4 w-4 shrink-0 text-[#0066D6]" />
              <p className="min-w-0 truncate font-medium">
                Bạn có <strong>{totalDraftItemCount}</strong> khoản nháp chưa
                gửi
              </p>
            </div>
            <button
              type="button"
              disabled={!isOnline || syncingDrafts}
              onClick={() => void handleSendOfflineDrafts()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:brightness-105 active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:bg-none disabled:text-slate-500 disabled:shadow-none"
            >
              {syncingDrafts ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>Đang gửi...</span>
                </>
              ) : (
                <span>Gửi ngay</span>
              )}
            </button>
          </div>
          {draftSyncError && (
            <p className="rounded-xl bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
              {draftSyncError}
            </p>
          )}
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
              className="rounded-xl bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/20 active:scale-[0.97] disabled:opacity-60"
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
                      {formatMemberName(m)}:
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
            className="shrink-0 rounded-full bg-linear-to-r from-sky-500 to-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-sky-600 hover:to-blue-700 active:scale-95"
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
          <div className="mb-3">
            <SearchFilterBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              searchPlaceholder="Tìm tên món hoặc người trả..."
              chips={filterChips}
            />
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
              className="mt-2.5 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-sky-600 hover:to-blue-700 active:scale-[0.97]"
            >
              Xóa bộ lọc
            </button>
          </div>
        ) : (
          <div>
            {dailyGroups.map((group, dayIndex) => {
              const forceExpand = Boolean(normalizedQuery);
              const allExpensesSettled = group.items.every(
                (expense) =>
                  expense.splits.length > 0 &&
                  expense.splits.every((split) => split.status === "confirmed"),
              );
              const collapsed = isDayCollapsed(
                group.dayKey,
                dayIndex,
                forceExpand,
                allExpensesSettled,
              );

              return (
                <DailyGroupSection
                  key={group.dayKey}
                  dayLabel={group.dayLabel}
                  countLabel={`${group.items.length} khoản`}
                  rightSummary={
                    <span className="text-slate-600">
                      Tổng {formatVND(group.dayTotal)}
                    </span>
                  }
                  collapsed={collapsed}
                  onToggle={() =>
                    toggleDay(
                      group.dayKey,
                      dayIndex,
                      forceExpand,
                      allExpensesSettled,
                    )
                  }
                >
                  {group.items.map((expense) => (
                    <ExpenseListRow
                      key={expense.id}
                      expense={expense}
                      memberMap={memberMap}
                      totalMembers={members.length}
                      currentMemberId={currentMember.id}
                      onSelect={openExpenseDetail}
                    />
                  ))}
                </DailyGroupSection>
              );
            })}

            <LoadMoreButton
              remainingCount={remainingExpenseCount}
              unitLabel="khoản"
              onClick={loadMore}
            />
          </div>
        )}
      </section>

      {/* Floating Action Button (FAB) */}
      <div className="pointer-events-none fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5rem)] left-1/2 z-40 flex w-full max-w-md -translate-x-1/2 justify-end px-4">
        <button
          type="button"
          onClick={openExpenseSheet}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/30 ring-1 ring-inset ring-white/25 transition-all duration-200 hover:brightness-105 active:scale-[0.98]"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
          <span>Thêm chi tiêu</span>
        </button>
      </div>

      <ExpenseSheet
        open={sheetOpen}
        initialSpentDate={sheetSpentDate}
        onClose={() => setSheetOpen(false)}
      />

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
