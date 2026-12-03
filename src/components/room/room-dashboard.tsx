"use client";

import { ExpenseDetailModal } from "@/components/expense/expense-detail-modal";
import { ExpenseSheet } from "@/components/expense/expense-sheet";
import { PaymentSheet } from "@/components/payment/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import { useIsClient } from "@/hooks";
import { RoomSwitcherSheet } from "@/components/room-switcher-sheet";
import {
  formatPaymentMethod,
  formatShortDateTime,
  formatVND,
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
import type {
  ExpenseAuditLog,
  ExpenseItem,
  ExpenseSplit,
  RoomMember,
} from "@/types";
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  Plus,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";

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
  const {
    room,
    myRooms,
    members,
    currentMember,
    expenses,
    pushEnabled,
    setPushEnabled,
    optimisticUpdateSplitStatus,
    optimisticDeleteExpense,
  } = useRoomData();

  const isClient = useIsClient();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState<ExpenseItem | null>(
    null,
  );
  const [payContext, setPayContext] = useState<{
    split: ExpenseSplit;
    expenseTitle: string;
    toMember: RoomMember | undefined;
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<ExpenseAuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionSplitId, setActionSplitId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const auditRequestIdRef = useRef(0);

  const currentMonthLabel = useMemo(() => {
    if (!isClient) return "";
    const now = new Date();
    return `Tháng ${now.getMonth() + 1}/${now.getFullYear()}`;
  }, [isClient]);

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

  const myBalance = balancesByMember.get(currentMember.id) ?? 0;
  const isPositive = myBalance >= 0;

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
    if (actionSplitId) return;
    setActionSplitId(split.id);
    await optimisticUpdateSplitStatus(
      split.id,
      action,
      split.payment_method ?? "cash",
    );
    setActionSplitId(null);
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
              <span className="shrink-0 rounded-full bg-[#007AFF]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#007AFF] tabular-nums">
                {myRooms.length}
              </span>
            )}
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:text-[#007AFF]" />
          </button>
          <p className="text-xs text-slate-500">
            {members.filter((m) => !m.left_at).length} thành viên • Sổ chợ trực
            tuyến
          </p>
        </div>
        {currentMonthLabel && (
          <Link
            href={`/room/${room.id}/stats`}
            className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-[#007AFF] transition-all duration-200 hover:bg-white active:scale-[0.97]"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>{currentMonthLabel}</span>
          </Link>
        )}
      </header>

      {/* 1-Tap Push Prompt */}
      {showPushPrompt && (
        <div className="glass-card mb-4 flex items-center justify-between gap-3 border-sky-200/80 bg-sky-50/75 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/15 text-[#007AFF]">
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
              className="rounded-xl bg-[#007AFF] px-3 py-1.5 text-xs font-semibold text-white shadow-xs active:scale-[0.97] disabled:opacity-60"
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

      {/* iOS Liquid Glass Balance Banner */}
      <section
        className={`glass-card mb-5 p-5 ${
          isPositive ? "bg-emerald-500/10" : "bg-orange-500/10"
        }`}
      >
        <div className="flex items-start justify-between">
          <div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isPositive
                  ? "bg-emerald-500/15 text-emerald-700"
                  : "bg-orange-500/15 text-orange-600"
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
                isPositive ? "text-emerald-600" : "text-orange-500"
              }`}
            >
              {isPositive && myBalance > 0 ? "+" : ""}
              {formatVND(myBalance)}
            </p>
          </div>

          <div className="rounded-2xl border border-white/80 bg-white/60 px-3 py-2 text-right backdrop-blur-md">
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
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-white/60 pt-3">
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
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/70 bg-white/75 px-2.5 py-1 text-xs"
                  >
                    <span className="font-medium text-slate-600">
                      {m.display_name}
                      {m.left_at ? " (Đã rời)" : ""}:
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        bal >= 0 ? "text-emerald-600" : "text-orange-500"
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
        </div>

        {unsettledExpenses.length === 0 ? (
          <div className="glass-card flex flex-col items-center justify-center px-5 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 text-[#007AFF]">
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
        ) : (
          <div className="space-y-3">
            {unsettledExpenses.map((expense) => {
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
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {expense.title}
                        </p>
                        {allSettled ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Đã xong
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-slate-900/5 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                            Đã trả {confirmedCount}/{totalSplitsCount}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span>
                          <strong
                            className={
                              isMyExpense
                                ? "font-semibold text-[#007AFF]"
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
                        <span className="rounded-lg bg-white/70 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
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

                  {/* Quick 1-Tap Pay / Confirm Actions right on the card */}
                  {!isMyExpense && mySplit?.status === "unpaid" && (
                    <div
                      className="mt-3 border-t border-white/60 pt-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setPayContext({
                            split: mySplit,
                            expenseTitle: expense.title,
                            toMember: payer,
                          })
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-linear-to-b from-[#0A84FF] to-[#0066D6] px-3 py-2 text-xs font-semibold text-white shadow-md shadow-blue-500/20 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
                      >
                        Trả {formatVND(mySplit.amount)}
                      </button>
                    </div>
                  )}

                  {!isMyExpense && mySplit?.status === "claimed" && (
                    <div className="mt-2.5 border-t border-white/60 pt-2 text-xs font-medium text-amber-600">
                      Đang chờ {payer?.display_name ?? "người ứng"} xác nhận (
                      {formatPaymentMethod(mySplit.payment_method)})
                    </div>
                  )}

                  {claimedSplits.length > 0 && (
                    <div
                      className="mt-3 space-y-1.5 border-t border-white/60 pt-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {claimedSplits.map((cs) => {
                        const sender = memberMap.get(cs.member_id);
                        return (
                          <button
                            key={cs.id}
                            type="button"
                            disabled={actionSplitId === cs.id}
                            onClick={() => handleSplitAction(cs, "confirm")}
                            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-white shadow-sm shadow-emerald-500/20 transition-all duration-200 hover:bg-emerald-600 active:scale-[0.97] disabled:opacity-60"
                          >
                            {actionSplitId === cs.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            <span>
                              Xác nhận đã nhận từ{" "}
                              {sender?.display_name ?? "bạn"} (
                              {formatPaymentMethod(cs.payment_method)})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Floating Action Button (FAB) */}
      <div className="pointer-events-none fixed bottom-24 left-1/2 z-40 flex w-full max-w-md -translate-x-1/2 justify-end px-4">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-linear-to-b from-[#0A84FF] to-[#0066D6] px-4 py-3 text-sm font-semibold text-white shadow-xl shadow-blue-500/30 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
          <span>Thêm chi tiêu</span>
        </button>
      </div>

      <RoomSwitcherSheet
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
      />

      <ExpenseSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />

      <PaymentSheet
        open={Boolean(payContext)}
        onClose={() => setPayContext(null)}
        split={payContext?.split ?? null}
        expenseTitle={payContext?.expenseTitle ?? ""}
        toMember={payContext?.toMember}
      />

      <ExpenseDetailModal
        expense={activeSelectedExpense}
        memberMap={memberMap}
        currentMemberId={currentMember.id}
        auditLogs={auditLogs}
        loadingLogs={loadingLogs}
        actionSplitId={actionSplitId}
        deletingId={deletingId}
        deleteError={deleteError}
        onClose={() => setSelectedExpense(null)}
        onPaySplit={(split, payer) => {
          if (!activeSelectedExpense) return;
          setPayContext({
            split,
            expenseTitle: activeSelectedExpense.title,
            toMember: payer,
          });
        }}
        onSplitAction={handleSplitAction}
        onDeleteExpense={handleSoftDelete}
      />
    </div>
  );
}
