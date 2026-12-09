"use client";

import { formatVNShortDateTime } from "@/lib/date";
import { formatMemberName, formatPaymentMethod, formatVND } from "@/lib/format";
import type {
  ExpenseAuditLog,
  ExpenseItem,
  ExpenseSplit,
  RoomMember,
} from "@/types";
import {
  AlertTriangle,
  Check,
  History,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";

interface ExpenseDetailModalProps {
  expense: ExpenseItem | null;
  memberMap: Map<string, RoomMember>;
  currentMemberId: string;
  isRoomAdmin?: boolean;
  auditLogs: ExpenseAuditLog[];
  loadingLogs: boolean;
  actionSplitId: string | null;
  deletingId: string | null;
  deleteError: string | null;
  canDelete?: boolean;
  isOnline?: boolean;
  onClose: () => void;
  onPaySplit: (split: ExpenseSplit, toMember: RoomMember | undefined) => void;
  onSplitAction: (
    split: ExpenseSplit,
    action: "confirm" | "reset",
  ) => Promise<string | null | void> | void;
  onDeleteExpense: (expenseId: string) => Promise<void> | void;
}

type ConfirmPromptState =
  | {
      kind: "reset_confirmed";
      split: ExpenseSplit;
      memberName: string;
    }
  | {
      kind: "confirm_unpaid";
      split: ExpenseSplit;
      memberName: string;
    }
  | {
      kind: "delete_expense";
    };

function formatAuditEntry(
  log: ExpenseAuditLog,
  memberMap: Map<string, RoomMember>,
): { label: string; isReset: boolean } {
  const action = log.action.toLowerCase();
  if (action.includes("create") || action.includes("insert")) {
    return { label: "Tạo khoản chi", isReset: false };
  }
  if (action.includes("delete") || action.includes("soft")) {
    return { label: "Xóa khoản chi", isReset: false };
  }
  if (action.includes("update") || action.includes("edit")) {
    const newData =
      log.new_data && typeof log.new_data === "object"
        ? (log.new_data as Record<string, unknown>)
        : null;
    const oldData =
      log.old_data && typeof log.old_data === "object"
        ? (log.old_data as Record<string, unknown>)
        : null;
    const data = newData ?? oldData;

    const isResetConfirmed =
      data !== null &&
      (data.event === "reset_confirmed" ||
        data.type === "split_reset" ||
        (data.old_status === "confirmed" && data.new_status === "unpaid") ||
        (oldData?.status === "confirmed" && data.status === "unpaid"));

    if (isResetConfirmed && data) {
      const targetId =
        (typeof data.target_member_id === "string" && data.target_member_id) ||
        (typeof data.member_id === "string" && data.member_id) ||
        "";
      const targetName =
        (typeof data.target_name === "string" && data.target_name.trim()) ||
        formatMemberName(memberMap.get(targetId), undefined, {
          fallback: "thành viên",
          includeLeftBadge: false,
        });
      const rawAmount = data.amount ?? oldData?.amount;
      const amount =
        typeof rawAmount === "number" ? rawAmount : Number(rawAmount);

      return {
        label:
          Number.isFinite(amount) && amount > 0
            ? `Hoàn tác ${formatVND(amount)} của ${targetName} về Chưa trả`
            : `Hoàn tác khoản của ${targetName} về Chưa trả`,
        isReset: true,
      };
    }
    return { label: "Cập nhật", isReset: false };
  }
  return { label: log.action, isReset: false };
}

export function ExpenseDetailModal({
  expense,
  memberMap,
  currentMemberId,
  isRoomAdmin = false,
  auditLogs,
  loadingLogs,
  actionSplitId,
  deletingId,
  deleteError,
  canDelete = true,
  isOnline = true,
  onClose,
  onPaySplit,
  onSplitAction,
  onDeleteExpense,
}: ExpenseDetailModalProps) {
  const [confirmState, setConfirmState] = useState<{
    expenseId: string;
    prompt: ConfirmPromptState;
  } | null>(null);
  const [actionError, setActionError] = useState<{
    expenseId: string;
    message: string;
  } | null>(null);

  if (!expense) return null;

  const activePrompt =
    confirmState?.expenseId === expense.id ? confirmState.prompt : null;
  const visibleActionError =
    actionError?.expenseId === expense.id ? actionError.message : null;

  const isPayerOwner = expense.paid_by === currentMemberId;
  const canUserDelete = isPayerOwner || isRoomAdmin;
  const blockingPaidSplits = expense.splits.filter(
    (s) =>
      s.member_id !== expense.paid_by &&
      (s.status === "claimed" || s.status === "confirmed"),
  );
  const blockingNames = blockingPaidSplits.map(
    (s) => memberMap.get(s.member_id)?.display_name ?? "Thành viên",
  );
  const isDeleteBlockedByPayments = blockingPaidSplits.length > 0;
  const isPromptBusy =
    (activePrompt?.kind === "delete_expense" && deletingId === expense.id) ||
    ((activePrompt?.kind === "reset_confirmed" ||
      activePrompt?.kind === "confirm_unpaid") &&
      actionSplitId === activePrompt.split.id);

  async function handleRunSplitAction(
    split: ExpenseSplit,
    action: "confirm" | "reset",
  ) {
    if (!expense) return;
    setActionError(null);
    const err = await onSplitAction(split, action);
    if (typeof err === "string" && err) {
      setActionError({ expenseId: expense.id, message: err });
    }
    setConfirmState(null);
  }

  async function handleConfirmPrompt() {
    if (!expense || !activePrompt) return;
    if (activePrompt.kind === "reset_confirmed") {
      await handleRunSplitAction(activePrompt.split, "reset");
    } else if (activePrompt.kind === "confirm_unpaid") {
      await handleRunSplitAction(activePrompt.split, "confirm");
    } else {
      await onDeleteExpense(expense.id);
      setConfirmState(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md sm:items-center sm:p-4"
      onClick={() => {
        setConfirmState(null);
        onClose();
      }}
    >
      <div
        className="liquid-glass-sheet w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-4xl p-5 sm:rounded-4xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-slate-900">
              {expense.title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {memberMap.get(expense.paid_by)?.display_name ?? "Thành viên"} đã
              ứng •{" "}
              {formatVNShortDateTime(expense.spent_at || expense.created_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmState(null);
              onClose();
            }}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 hover:bg-slate-900/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 rounded-2xl border border-white/80 bg-white/70 p-3.5 text-center">
          <p className="text-xs font-medium text-slate-500">Tổng số tiền</p>
          <p className="mt-0.5 text-2xl font-bold text-sky-600 tabular-nums">
            {formatVND(expense.total_amount)}
          </p>
        </div>

        {/* Split Breakdown with Fixed-Width Aligned Action Column */}
        <div className="mb-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Chi tiết & Trạng thái trả
          </h4>

          {!isOnline && (
            <div className="mb-2.5 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-500/30">
              Đang ngoại tuyến — cần có mạng để thanh toán, xác nhận, hoàn tác
              hoặc xóa khoản chi.
            </div>
          )}

          {visibleActionError && (
            <div className="mb-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {visibleActionError}
            </div>
          )}

          <div className="divide-y divide-slate-100 rounded-2xl border border-white/80 bg-white/75 px-3.5">
            {expense.splits.map((split) => {
              const member = memberMap.get(split.member_id);
              const memberName = member?.display_name ?? "Thành viên";
              const payer = memberMap.get(expense.paid_by);
              const isMe = split.member_id === currentMemberId;
              const isPayerSplit = split.member_id === expense.paid_by;
              const isBusy = actionSplitId === split.id;

              return (
                <div
                  key={split.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-800">
                      <span className={isMe ? "text-sky-600" : undefined}>
                        {memberName}
                        {isMe ? " (Bạn)" : ""}
                      </span>
                      {member?.left_at ? " (Đã rời)" : ""}
                    </p>
                    <p className="text-[11px]">
                      {isPayerSplit ? (
                        <span className="font-medium text-teal-600">
                          Người ứng tiền
                        </span>
                      ) : split.status === "confirmed" ? (
                        <span className="font-medium text-emerald-600">
                          Đã xong
                          {split.payment_method
                            ? ` (${formatPaymentMethod(split.payment_method)})`
                            : ""}
                        </span>
                      ) : split.status === "claimed" ? (
                        split.payment_method ? (
                          <span className="font-medium text-amber-600">
                            Chờ duyệt (
                            {formatPaymentMethod(split.payment_method)})
                          </span>
                        ) : (
                          <span className="font-medium text-[#0066D6]">
                            Đang bù trừ • Chờ xác nhận
                          </span>
                        )
                      ) : (
                        <span className="font-medium text-rose-600">
                          Chưa trả
                        </span>
                      )}
                    </p>
                  </div>

                  {/* Right Column: aligned monetary amount + fixed-width action slot */}
                  <div className="flex shrink-0 items-center justify-end gap-2">
                    <span className="text-right font-bold text-slate-900 tabular-nums">
                      {formatVND(split.amount)}
                    </span>

                    <div className="flex w-17 shrink-0 items-center justify-end gap-1.5">
                      {isPayerSplit ? null : isPayerOwner ? (
                        <>
                          {split.status === "unpaid" && (
                            <button
                              type="button"
                              title="Xác nhận đã thu trực tiếp"
                              aria-label="Xác nhận đã thu trực tiếp"
                              disabled={isBusy || !isOnline}
                              onClick={() =>
                                setConfirmState({
                                  expenseId: expense.id,
                                  prompt: {
                                    kind: "confirm_unpaid",
                                    split,
                                    memberName,
                                  },
                                })
                              }
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/25 transition-all hover:bg-emerald-500 hover:text-white active:scale-90 disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check
                                  className="h-3.5 w-3.5"
                                  strokeWidth={2.5}
                                />
                              )}
                            </button>
                          )}

                          {split.status === "claimed" &&
                            split.payment_method !== null && (
                              <>
                                <button
                                  type="button"
                                  title="Xác nhận đã nhận"
                                  aria-label="Xác nhận đã nhận"
                                  disabled={isBusy || !isOnline}
                                  onClick={() =>
                                    void handleRunSplitAction(split, "confirm")
                                  }
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/25 transition-all hover:bg-emerald-500 hover:text-white active:scale-90 disabled:opacity-50"
                                >
                                  {isBusy ? (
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
                                  title="Chưa nhận được tiền"
                                  aria-label="Chưa nhận được tiền"
                                  disabled={isBusy || !isOnline}
                                  onClick={() =>
                                    void handleRunSplitAction(split, "reset")
                                  }
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 ring-1 ring-rose-500/20 transition-all hover:bg-rose-500 hover:text-white active:scale-90 disabled:opacity-50"
                                >
                                  <RotateCcw
                                    className="h-3.5 w-3.5"
                                    strokeWidth={2.25}
                                  />
                                </button>
                              </>
                            )}

                          {split.status === "confirmed" && (
                            <button
                              type="button"
                              title="Hoàn tác về Chưa trả"
                              aria-label="Hoàn tác về Chưa trả"
                              disabled={isBusy || !isOnline}
                              onClick={() =>
                                setConfirmState({
                                  expenseId: expense.id,
                                  prompt: {
                                    kind: "reset_confirmed",
                                    split,
                                    memberName,
                                  },
                                })
                              }
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 ring-1 ring-slate-200/80 transition-all hover:bg-rose-50 hover:text-rose-600 active:scale-90 disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw
                                  className="h-3.5 w-3.5"
                                  strokeWidth={2.25}
                                />
                              )}
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          {isMe && split.status === "unpaid" && (
                            <button
                              type="button"
                              disabled={!isOnline}
                              onClick={() => onPaySplit(split, payer)}
                              className="whitespace-nowrap rounded-lg bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 px-2 py-1 text-[11px] font-semibold text-white shadow-xs transition-all hover:brightness-105 active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:bg-none disabled:text-slate-400 disabled:shadow-none"
                            >
                              Trả ngay
                            </button>
                          )}

                          {isMe &&
                            split.status === "claimed" &&
                            split.payment_method !== null && (
                              <button
                                type="button"
                                title="Hoàn tác báo nhầm"
                                aria-label="Hoàn tác báo nhầm"
                                disabled={isBusy || !isOnline}
                                onClick={() =>
                                  void handleRunSplitAction(split, "reset")
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 ring-1 ring-slate-200/80 transition-all hover:bg-rose-50 hover:text-rose-600 active:scale-90 disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RotateCcw
                                    className="h-3.5 w-3.5"
                                    strokeWidth={2.25}
                                  />
                                )}
                              </button>
                            )}
                        </>
                      )}
                    </div>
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
                const entry = formatAuditEntry(log, memberMap);
                return (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-2 rounded-xl bg-white/70 px-3 py-2 text-xs"
                  >
                    <span className="flex min-w-0 flex-1 items-start gap-1.5 leading-snug text-slate-700">
                      {entry.isReset && (
                        <span
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500"
                          aria-hidden="true"
                        />
                      )}
                      <span className="min-w-0">
                        <strong className="font-semibold">
                          {actor?.display_name ?? "Thành viên"}
                        </strong>{" "}
                        • {entry.label}
                      </span>
                    </span>
                    <span className="shrink-0 pt-0.5 text-slate-400 tabular-nums">
                      {formatVNShortDateTime(log.created_at)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {deleteError && (
          <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
            {deleteError}
          </div>
        )}

        {/* Role-gated Delete Section */}
        {canUserDelete &&
          (canDelete ? (
            <div className="space-y-2">
              {isDeleteBlockedByPayments && (
                <p className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2 text-xs leading-relaxed text-amber-800">
                  Không thể xóa vì đã có người thanh toán (
                  <strong>{blockingNames.join(", ")}</strong>). Hoàn tác về Chưa
                  trả trước nếu muốn xóa.
                </p>
              )}

              <button
                type="button"
                disabled={
                  !isOnline ||
                  isDeleteBlockedByPayments ||
                  deletingId === expense.id
                }
                onClick={() =>
                  setConfirmState({
                    expenseId: expense.id,
                    prompt: { kind: "delete_expense" },
                  })
                }
                className={`flex w-full items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold transition-all ${
                  !isOnline || isDeleteBlockedByPayments
                    ? "cursor-not-allowed border-slate-200/80 bg-slate-100/90 text-slate-400"
                    : "border-rose-200 bg-rose-50/90 text-rose-600 hover:bg-rose-100 active:scale-[0.97] disabled:opacity-50"
                }`}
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
            </div>
          ) : (
            <p className="rounded-2xl border border-slate-200/80 bg-slate-100/80 px-4 py-2.5 text-center text-xs font-medium text-slate-500">
              Khoản chi thuộc kỳ cũ — chỉ hỗ trợ thanh toán & xác nhận công nợ
            </p>
          ))}
      </div>

      {/* Mandatory Confirmation Dialog for Reset / Direct Confirm / Delete */}
      {activePrompt && (
        <div
          className="fixed inset-0 z-60 flex items-end justify-center bg-slate-900/40 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            e.stopPropagation();
            if (!isPromptBusy) setConfirmState(null);
          }}
        >
          <div
            className="liquid-glass-sheet w-full max-w-md rounded-t-4xl p-5 sm:rounded-4xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2.5 flex items-center gap-2.5">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  activePrompt.kind === "confirm_unpaid"
                    ? "bg-emerald-500/12 text-emerald-600"
                    : "bg-rose-500/12 text-rose-600"
                }`}
              >
                {activePrompt.kind === "confirm_unpaid" ? (
                  <Check className="h-4.5 w-4.5" strokeWidth={2.5} />
                ) : (
                  <AlertTriangle className="h-4.5 w-4.5" />
                )}
              </div>
              <h4 className="text-base font-bold text-slate-900">
                {activePrompt.kind === "reset_confirmed"
                  ? "Xác nhận hoàn tác thanh toán"
                  : activePrompt.kind === "confirm_unpaid"
                    ? "Xác nhận đã nhận tiền"
                    : "Xóa khoản chi này?"}
              </h4>
            </div>

            <p className="mb-4 text-xs leading-relaxed text-slate-600">
              {activePrompt.kind === "reset_confirmed" && (
                <>
                  Hoàn tác khoản{" "}
                  <strong className="text-slate-900 tabular-nums">
                    {formatVND(activePrompt.split.amount)}
                  </strong>{" "}
                  của{" "}
                  <strong className="text-slate-900">
                    {activePrompt.memberName}
                  </strong>{" "}
                  về Chưa trả? Hệ thống sẽ gửi thông báo cho{" "}
                  {activePrompt.memberName} và ghi vào Nhật ký minh bạch.
                </>
              )}
              {activePrompt.kind === "confirm_unpaid" && (
                <>
                  Xác nhận bạn đã nhận trực tiếp{" "}
                  <strong className="text-teal-600 tabular-nums">
                    {formatVND(activePrompt.split.amount)}
                  </strong>{" "}
                  từ{" "}
                  <strong className="text-slate-900">
                    {activePrompt.memberName}
                  </strong>
                  ? Hệ thống sẽ gửi thông báo hoàn tất cho{" "}
                  {activePrompt.memberName}.
                </>
              )}
              {activePrompt.kind === "delete_expense" && (
                <>
                  Bạn chắc chắn muốn xóa khoản{" "}
                  <strong className="text-slate-900">{expense.title}</strong> (
                  <strong className="text-slate-900 tabular-nums">
                    {formatVND(expense.total_amount)}
                  </strong>
                  )? Khoản chi sẽ bị gỡ khỏi sổ phòng và lưu vết trong Nhật ký.
                </>
              )}
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={isPromptBusy}
                onClick={() => setConfirmState(null)}
                className="flex-1 rounded-2xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-600 transition-all active:scale-[0.97] disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isPromptBusy || !isOnline}
                onClick={() => void handleConfirmPrompt()}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-2.5 text-sm font-semibold text-white transition-all active:scale-[0.98] disabled:opacity-60 ${
                  activePrompt.kind === "delete_expense"
                    ? "bg-rose-600 shadow-md shadow-rose-500/25 hover:bg-rose-700"
                    : activePrompt.kind === "confirm_unpaid"
                      ? "bg-linear-to-r from-teal-600 to-emerald-600 shadow-md shadow-teal-600/25 ring-1 ring-inset ring-white/20 hover:from-teal-700 hover:to-emerald-700"
                      : "bg-linear-to-r from-sky-500 to-blue-600 shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/20 hover:from-sky-600 hover:to-blue-700"
                }`}
              >
                {isPromptBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang xử lý...
                  </>
                ) : activePrompt.kind === "reset_confirmed" ? (
                  "Xác nhận hoàn tác"
                ) : activePrompt.kind === "confirm_unpaid" ? (
                  <>
                    <Check className="h-4 w-4 text-white" strokeWidth={2.5} />
                    Xác nhận đã nhận
                  </>
                ) : (
                  "Xác nhận xóa"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
