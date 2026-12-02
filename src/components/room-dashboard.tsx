"use client";

import { ExpenseSheet } from "@/components/expense-sheet";
import { PaymentSheet } from "@/components/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import { RoomSwitcherSheet } from "@/components/room-switcher-sheet";
import { formatShortDateTime, formatVND } from "@/lib/format";
import {
  isIosBrowserNotStandalone,
  isPushOptedOut,
  isPushSupported,
  setPushOptedOut,
  subscribePushNotification,
} from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import type {
  ExpenseAuditLog,
  ExpenseItem,
  ExpenseSplit,
  PaymentMethod,
  RoomMember,
} from "@/lib/types";
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  Clock,
  History,
  Loader2,
  Plus,
  ReceiptText,
  RotateCcw,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

function formatPaymentMethod(method: PaymentMethod | null): string {
  if (method === "bank") return "Ngân hàng";
  if (method === "momo") return "MoMo";
  if (method === "cash") return "Tiền mặt";
  return "Chuyển khoản";
}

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

function formatAuditAction(action: string): string {
  const lower = action.toLowerCase();
  if (lower.includes("create") || lower.includes("insert"))
    return "Tạo khoản chi";
  if (lower.includes("delete") || lower.includes("soft")) return "Đã xóa";
  if (lower.includes("update") || lower.includes("edit")) return "Cập nhật";
  return action;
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
  const [sheetOpen, setSheetOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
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
  const [currentMonthLabel, setCurrentMonthLabel] = useState<string>("");

  useEffect(() => {
    const now = new Date();
    setCurrentMonthLabel(`Tháng ${now.getMonth() + 1}/${now.getFullYear()}`);
    if (
      isPushSupported() &&
      !isIosBrowserNotStandalone() &&
      !isPushOptedOut() &&
      !pushEnabled &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      setShowPushPrompt(true);
    } else {
      setShowPushPrompt(false);
    }
  }, [pushEnabled]);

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

  // Calculate net balance ONLY from unconfirmed splits (status !== 'confirmed')
  const { totalRoomSpend, balancesByMember } = useMemo(() => {
    const netMap = new Map<string, number>();
    let total = 0;

    for (const m of members) {
      netMap.set(m.id, 0);
    }

    for (const exp of expenses) {
      if (exp.deleted_at) continue;
      total += exp.total_amount;

      for (const split of exp.splits) {
        if (split.status === "confirmed") continue;
        if (split.member_id === exp.paid_by) continue;
        netMap.set(exp.paid_by, (netMap.get(exp.paid_by) ?? 0) + split.amount);
        netMap.set(
          split.member_id,
          (netMap.get(split.member_id) ?? 0) - split.amount,
        );
      }
    }

    return { totalRoomSpend: total, balancesByMember: netMap };
  }, [members, expenses]);

  const unsettledExpenses = useMemo(
    () =>
      expenses.filter(
        (exp) =>
          !(
            exp.splits.length > 0 &&
            exp.splits.every((s) => s.status === "confirmed")
          ),
      ),
    [expenses],
  );

  const myBalance = balancesByMember.get(currentMember.id) ?? 0;
  const isPositive = myBalance >= 0;

  async function handleOpenExpense(expense: ExpenseItem) {
    setSelectedExpense(expense);
    setDeleteError(null);
    setAuditLogs([]);
    setLoadingLogs(true);

    try {
      const supabase = createClient();
      const { data } = await supabase
        .from("expense_audit_logs")
        .select("*")
        .eq("expense_id", expense.id)
        .order("created_at", { ascending: false });

      if (data) {
        setAuditLogs(data as ExpenseAuditLog[]);
      }
    } finally {
      setLoadingLogs(false);
    }
  }

  async function handleSoftDelete(expenseId: string) {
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

      {/* 1-Tap Push Prompt (shown only when browser requires gesture, e.g. iOS PWA) */}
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
                  setShowPushPrompt(false);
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
                setShowPushPrompt(false);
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

      {/* Room Switcher Sheet */}
      <RoomSwitcherSheet
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
      />

      {/* 3-Second Expense Bottom Sheet */}
      <ExpenseSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />

      {/* Payment Bottom Sheet */}
      <PaymentSheet
        open={Boolean(payContext)}
        onClose={() => setPayContext(null)}
        split={payContext?.split ?? null}
        expenseTitle={payContext?.expenseTitle ?? ""}
        toMember={payContext?.toMember}
      />

      {/* Expense Detail & Audit Log Modal */}
      {activeSelectedExpense && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md sm:items-center sm:p-4"
          onClick={() => setSelectedExpense(null)}
        >
          <div
            className="liquid-glass-sheet w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-4xl p-5 sm:rounded-4xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {activeSelectedExpense.title}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {memberMap.get(activeSelectedExpense.paid_by)?.display_name ??
                    "Thành viên"}{" "}
                  đã ứng •{" "}
                  {formatShortDateTime(
                    activeSelectedExpense.spent_at ||
                      activeSelectedExpense.created_at,
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedExpense(null)}
                aria-label="Đóng"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 hover:bg-slate-900/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-4 rounded-2xl border border-white/80 bg-white/70 p-3.5 text-center">
              <p className="text-xs font-medium text-slate-500">Tổng số tiền</p>
              <p className="mt-0.5 text-2xl font-bold text-[#007AFF] tabular-nums">
                {formatVND(activeSelectedExpense.total_amount)}
              </p>
            </div>

            {/* Split Breakdown with Per-Item Payment Status */}
            <div className="mb-4">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Chi tiết & Trạng thái trả
              </h4>
              <div className="divide-y divide-slate-100 rounded-2xl border border-white/80 bg-white/75 px-3.5">
                {activeSelectedExpense.splits.map((split) => {
                  const member = memberMap.get(split.member_id);
                  const payer = memberMap.get(activeSelectedExpense.paid_by);
                  const isMe = split.member_id === currentMember.id;
                  const isPayerOwner =
                    activeSelectedExpense.paid_by === currentMember.id;

                  return (
                    <div
                      key={split.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800">
                          {member?.display_name ?? "Thành viên"}
                          {isMe ? " (Bạn)" : ""}
                          {member?.left_at ? " (Đã rời)" : ""}
                        </p>
                        <p className="text-[11px]">
                          {split.status === "confirmed" && (
                            <span className="font-medium text-emerald-600">
                              Đã xong
                              {split.payment_method
                                ? ` (${formatPaymentMethod(split.payment_method)})`
                                : ""}
                            </span>
                          )}
                          {split.status === "claimed" && (
                            <span className="font-medium text-amber-600">
                              Chờ duyệt (
                              {formatPaymentMethod(split.payment_method)})
                            </span>
                          )}
                          {split.status === "unpaid" && (
                            <span className="font-medium text-orange-500">
                              Chưa trả
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatVND(split.amount)}
                        </span>

                        {isMe && split.status === "unpaid" && (
                          <button
                            type="button"
                            onClick={() =>
                              setPayContext({
                                split,
                                expenseTitle: activeSelectedExpense.title,
                                toMember: payer,
                              })
                            }
                            className="rounded-xl bg-[#007AFF] px-2.5 py-1 text-xs font-semibold text-white active:scale-[0.97]"
                          >
                            Trả
                          </button>
                        )}

                        {isPayerOwner && split.status === "claimed" && (
                          <button
                            type="button"
                            disabled={actionSplitId === split.id}
                            onClick={() => handleSplitAction(split, "confirm")}
                            className="rounded-xl bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white active:scale-[0.97]"
                          >
                            Duyệt
                          </button>
                        )}

                        {isPayerOwner &&
                          split.member_id !== activeSelectedExpense.paid_by &&
                          split.status !== "unpaid" && (
                            <button
                              type="button"
                              title="Hoàn tác về chưa trả"
                              disabled={actionSplitId === split.id}
                              onClick={() => handleSplitAction(split, "reset")}
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Audit Log */}
            <div className="mb-5">
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <History className="h-3.5 w-3.5" />
                Nhật ký minh bạch
              </h4>
              {loadingLogs ? (
                <div className="flex items-center gap-2 py-3 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang tải nhật ký...
                </div>
              ) : auditLogs.length === 0 ? (
                <p className="rounded-xl bg-white/60 px-3.5 py-2.5 text-xs text-slate-400">
                  Chưa có bản ghi nhật ký nào.
                </p>
              ) : (
                <div className="space-y-2">
                  {auditLogs.map((log) => {
                    const actor = memberMap.get(log.actor_member_id);
                    return (
                      <div
                        key={log.id}
                        className="flex items-center justify-between rounded-xl bg-white/70 px-3 py-2 text-xs"
                      >
                        <span className="text-slate-700">
                          <strong className="font-semibold">
                            {actor?.display_name ?? "Thành viên"}
                          </strong>{" "}
                          • {formatAuditAction(log.action)}
                        </span>
                        <span className="text-slate-400">
                          {formatShortDateTime(log.created_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {deleteError && (
              <div className="mb-3 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-xs text-orange-700">
                {deleteError}
              </div>
            )}

            <button
              type="button"
              disabled={deletingId === activeSelectedExpense.id}
              onClick={() => handleSoftDelete(activeSelectedExpense.id)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-orange-200 bg-orange-50/90 px-4 py-3 text-sm font-semibold text-orange-600 transition-all hover:bg-orange-100 active:scale-[0.97] disabled:opacity-50"
            >
              {deletingId === activeSelectedExpense.id ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang xóa...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" />
                  Xóa khoản chi
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
