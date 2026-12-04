"use client";

import {
  formatPaymentMethod,
  formatShortDateTime,
  formatVND,
} from "@/lib/format";
import type {
  ExpenseAuditLog,
  ExpenseItem,
  ExpenseSplit,
  RoomMember,
} from "@/types";
import { History, Loader2, RotateCcw, Trash2, X } from "lucide-react";

interface ExpenseDetailModalProps {
  expense: ExpenseItem | null;
  memberMap: Map<string, RoomMember>;
  currentMemberId: string;
  auditLogs: ExpenseAuditLog[];
  loadingLogs: boolean;
  actionSplitId: string | null;
  deletingId: string | null;
  deleteError: string | null;
  canDelete?: boolean;
  onClose: () => void;
  onPaySplit: (split: ExpenseSplit, toMember: RoomMember | undefined) => void;
  onSplitAction: (split: ExpenseSplit, action: "confirm" | "reset") => void;
  onDeleteExpense: (expenseId: string) => void;
}

function formatAuditAction(action: string): string {
  const lower = action.toLowerCase();
  if (lower.includes("create") || lower.includes("insert"))
    return "Tạo khoản chi";
  if (lower.includes("delete") || lower.includes("soft")) return "Đã xóa";
  if (lower.includes("update") || lower.includes("edit")) return "Cập nhật";
  return action;
}

export function ExpenseDetailModal({
  expense,
  memberMap,
  currentMemberId,
  auditLogs,
  loadingLogs,
  actionSplitId,
  deletingId,
  deleteError,
  canDelete = true,
  onClose,
  onPaySplit,
  onSplitAction,
  onDeleteExpense,
}: ExpenseDetailModalProps) {
  if (!expense) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="liquid-glass-sheet w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-4xl p-5 sm:rounded-4xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {expense.title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {memberMap.get(expense.paid_by)?.display_name ?? "Thành viên"} đã
              ứng •{" "}
              {formatShortDateTime(expense.spent_at || expense.created_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 hover:bg-slate-900/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 rounded-2xl border border-white/80 bg-white/70 p-3.5 text-center">
          <p className="text-xs font-medium text-slate-500">Tổng số tiền</p>
          <p className="mt-0.5 text-2xl font-bold text-[#007AFF] tabular-nums">
            {formatVND(expense.total_amount)}
          </p>
        </div>

        {/* Split Breakdown with Per-Item Payment Status */}
        <div className="mb-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Chi tiết & Trạng thái trả
          </h4>
          <div className="divide-y divide-slate-100 rounded-2xl border border-white/80 bg-white/75 px-3.5">
            {expense.splits.map((split) => {
              const member = memberMap.get(split.member_id);
              const payer = memberMap.get(expense.paid_by);
              const isMe = split.member_id === currentMemberId;
              const isPayerOwner = expense.paid_by === currentMemberId;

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
                          Chờ duyệt ({formatPaymentMethod(split.payment_method)})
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
                        onClick={() => onPaySplit(split, payer)}
                        className="rounded-xl bg-[#007AFF] px-2.5 py-1 text-xs font-semibold text-white active:scale-[0.97]"
                      >
                        Trả
                      </button>
                    )}

                    {isPayerOwner && split.status === "claimed" && (
                      <button
                        type="button"
                        disabled={actionSplitId === split.id}
                        onClick={() => onSplitAction(split, "confirm")}
                        className="rounded-xl bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white active:scale-[0.97]"
                      >
                        Duyệt
                      </button>
                    )}

                    {isPayerOwner &&
                      split.member_id !== expense.paid_by &&
                      split.status !== "unpaid" && (
                        <button
                          type="button"
                          title="Hoàn tác về chưa trả"
                          disabled={actionSplitId === split.id}
                          onClick={() => onSplitAction(split, "reset")}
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

        {canDelete ? (
          <button
            type="button"
            disabled={deletingId === expense.id}
            onClick={() => onDeleteExpense(expense.id)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-orange-200 bg-orange-50/90 px-4 py-3 text-sm font-semibold text-orange-600 transition-all hover:bg-orange-100 active:scale-[0.97] disabled:opacity-50"
          >
            {deletingId === expense.id ? (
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
        ) : (
          <p className="rounded-2xl border border-slate-200/80 bg-slate-100/80 px-4 py-2.5 text-center text-xs font-medium text-slate-500">
            Khoản chi thuộc kỳ cũ — chỉ hỗ trợ thanh toán & xác nhận công nợ
          </p>
        )}
      </div>
    </div>
  );
}
