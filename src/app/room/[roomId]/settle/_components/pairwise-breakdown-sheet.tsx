"use client";

import { formatMemberName, formatPaymentMethod, formatVND } from "@/lib/format";
import type { ExpenseItem, PairwiseNetDebt } from "@/types";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import { useState } from "react";

interface PairwiseBreakdownSheetProps {
  pair: PairwiseNetDebt;
  currentMemberId: string;
  isOnline: boolean;
  busyKey: string | null;
  onClose: () => void;
  onPayPairwise: (pair: PairwiseNetDebt) => void;
  onProposeTie: (pair: PairwiseNetDebt) => Promise<void>;
  onConfirmPairwise: (pair: PairwiseNetDebt) => Promise<void>;
  onRevertPairwise: (pair: PairwiseNetDebt) => Promise<void>;
  onOpenExpenseDetail?: (expense: ExpenseItem) => void;
}

type DirectionTone = "owe" | "receive" | "neutral";

const CATEGORY_LABELS: Record<string, string> = {
  food: "Ăn uống",
  groceries: "Đi chợ",
  utilities: "Điện nước",
  household: "Đồ dùng",
  transport: "Di chuyển",
  entertainment: "Giải trí",
  other: "Khác",
};

function parseCategoryLabel(receiptUrl?: string | null): string | null {
  if (!receiptUrl || !receiptUrl.startsWith("category:")) return null;
  const key = receiptUrl.slice("category:".length).trim();
  return CATEGORY_LABELS[key] ?? null;
}

function formatDateTimeShort(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${hours}:${mins} • ${day}/${month}`;
}

export function PairwiseBreakdownSheet({
  pair,
  currentMemberId,
  isOnline,
  busyKey,
  onClose,
  onPayPairwise,
  onProposeTie,
  onConfirmPairwise,
  onRevertPairwise,
  onOpenExpenseDetail,
}: PairwiseBreakdownSheetProps) {
  const [confirming, setConfirming] = useState(false);
  const [expandedDirections, setExpandedDirections] = useState({
    from: false,
    to: false,
  });

  const pairKey = `${pair.fromMemberId}:${pair.toMemberId}`;
  const isFromMe = pair.fromMemberId === currentMemberId;
  const isToMe = pair.toMemberId === currentMemberId;
  const isParticipant = isFromMe || isToMe;

  const fromName = formatMemberName(pair.fromMember, currentMemberId);
  const toName = formatMemberName(pair.toMember, currentMemberId);
  const counterpartName =
    (isFromMe ? pair.toMember?.display_name : pair.fromMember?.display_name) ??
    "đối tác";

  const fromDirectionTone: DirectionTone = isFromMe
    ? "owe"
    : isToMe
      ? "receive"
      : "neutral";
  const toDirectionTone: DirectionTone = isToMe
    ? "owe"
    : isFromMe
      ? "receive"
      : "neutral";

  const myOutgoingItems = isFromMe ? pair.fromPayItems : pair.toPayItems;
  const counterpartOutgoingItems = isFromMe
    ? pair.toPayItems
    : pair.fromPayItems;

  const myHasClaimed = myOutgoingItems.some(
    (item) =>
      item.split.status === "claimed" && item.split.payment_method !== null,
  );
  const counterpartHasClaimed = counterpartOutgoingItems.some(
    (item) =>
      item.split.status === "claimed" && item.split.payment_method !== null,
  );
  const hasAnyClaimed = myHasClaimed || counterpartHasClaimed;
  const hasUnpaidOutgoing = pair.fromPayItems.some(
    (item) => item.split.status === "unpaid",
  );

  // Extract claimed payment metadata if available
  const latestClaimedSplit = [...pair.fromPayItems, ...pair.toPayItems]
    .map((item) => item.split)
    .find((s) => s.status === "claimed" && s.payment_method !== null);

  const claimedTimeStr = formatDateTimeShort(latestClaimedSplit?.paid_at);
  const claimedMethodLabel = latestClaimedSplit?.payment_method
    ? formatPaymentMethod(latestClaimedSplit.payment_method)
    : null;

  const isBusyThis = busyKey === `pair:${pairKey}`;
  const isAnyBusy = busyKey !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="liquid-glass-sheet flex max-h-[88dvh] w-full max-w-md flex-col rounded-t-4xl pt-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Grabber & Header */}
        <div className="shrink-0 px-5 pb-2.5">
          <div className="mb-2 flex items-center justify-between">
            <div className="w-8" />
            <div className="h-1.5 w-10 rounded-full bg-slate-400/40" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 transition-all hover:bg-slate-900/10 active:scale-[0.97]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <h2 className="text-center text-base font-bold text-slate-900">
            Chi tiết bù trừ
          </h2>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 pb-5">
          {/* Enriched Summary Card */}
          <div className="rounded-2xl border border-white/90 bg-white/90 p-4 shadow-2xs">
            {/* Status Pill */}
            <div className="flex justify-center">
              {pair.isTie ? (
                <span className="rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#0066D6]">
                  {hasAnyClaimed
                    ? "Đã đề nghị chốt hòa • Chờ xác nhận"
                    : "Cấn trừ bằng nhau 0đ"}
                </span>
              ) : hasAnyClaimed ? (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  Đã báo chuyển khoản • Chờ duyệt
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  Chưa thanh toán
                </span>
              )}
            </div>

            {/* Direction & Net Amount */}
            <div className="mt-2.5 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700">
                <span className="truncate">{fromName}</span>
                <span className="text-slate-400">{pair.isTie ? "↔" : "→"}</span>
                <span className="truncate">{toName}</span>
              </div>

              {pair.isTie ? (
                <p className="mt-1 text-2xl font-extrabold tracking-tight text-[#0066D6] tabular-nums">
                  Hòa nhau 0đ
                </p>
              ) : (
                <p
                  className={`mt-1 text-2xl font-extrabold tracking-tight tabular-nums ${
                    isFromMe
                      ? "text-rose-600"
                      : isToMe
                        ? "text-emerald-600"
                        : "text-slate-900"
                  }`}
                >
                  {formatVND(pair.netAmount)}
                </p>
              )}

              <p className="mt-1 text-[11px] font-medium text-slate-500">
                {pair.isTie
                  ? "Hai bên đã ứng cho nhau đúng bằng nhau"
                  : isFromMe
                    ? `Số tiền ròng bạn cần chuyển cho ${pair.toMember?.display_name ?? "đối tác"}`
                    : isToMe
                      ? `Số tiền ròng ${pair.fromMember?.display_name ?? "đối tác"} cần chuyển cho bạn`
                      : "Số tiền thực chuyển sau khi bù trừ"}
              </p>
            </div>

            {/* Metadata Footer inside Summary */}
            <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
              <div className="flex items-center justify-between">
                <span>Tổng khoản sẽ gạch nợ</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {pair.splitIdsToSettle.length} khoản
                </span>
              </div>
              {claimedMethodLabel && (
                <div className="flex items-center justify-between">
                  <span>Hình thức báo chuyển</span>
                  <span className="font-semibold text-amber-800">
                    {claimedMethodLabel}
                    {claimedTimeStr ? ` (${claimedTimeStr})` : ""}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Direction 1 */}
          {pair.fromPayItems.length > 0 && (
            <DirectionBreakdownSection
              debtorName={fromName}
              creditorName={toName}
              totalAmount={pair.grossFromOwes}
              items={pair.fromPayItems}
              tone={fromDirectionTone}
              expanded={expandedDirections.from}
              onToggle={() =>
                setExpandedDirections((current) => ({
                  ...current,
                  from: !current.from,
                }))
              }
              onOpenExpenseDetail={onOpenExpenseDetail}
            />
          )}

          {/* Direction 2 */}
          {pair.toPayItems.length > 0 && (
            <DirectionBreakdownSection
              debtorName={toName}
              creditorName={fromName}
              totalAmount={pair.grossToOwes}
              items={pair.toPayItems}
              tone={toDirectionTone}
              expanded={expandedDirections.to}
              onToggle={() =>
                setExpandedDirections((current) => ({
                  ...current,
                  to: !current.to,
                }))
              }
              onOpenExpenseDetail={onOpenExpenseDetail}
            />
          )}
        </div>

        {/* Bottom Action Footer */}
        {isParticipant && (
          <div className="shrink-0 border-t border-slate-200/70 bg-white/90 px-5 pt-3 pb-7 backdrop-blur-md">
            {/* Case 1: Tie (0đ) */}
            {pair.isTie &&
              (!hasAnyClaimed ? (
                <button
                  type="button"
                  disabled={!isOnline || isAnyBusy}
                  onClick={() => void onProposeTie(pair)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-sky-500 to-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isBusyThis && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Gửi đề nghị chốt hòa 0đ</span>
                </button>
              ) : counterpartHasClaimed ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!isOnline || isAnyBusy}
                    onClick={() => void onRevertPairwise(pair)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-3 text-xs font-semibold text-slate-700 transition-all hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50"
                  >
                    {isBusyThis ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                    <span>Hoàn lại</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isOnline || isAnyBusy}
                    onClick={() => void onConfirmPairwise(pair)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-emerald-600 to-teal-600 px-3 py-3 text-xs font-semibold text-white shadow-md shadow-emerald-600/20 ring-1 ring-inset ring-white/20 transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
                  >
                    {isBusyThis ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>Xác nhận hòa 0đ</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-amber-500/12 px-3.5 py-2.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-400/30">
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                    <Clock className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      Chờ {counterpartName} xác nhận
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={!isOnline || isAnyBusy}
                    onClick={() => void onRevertPairwise(pair)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 shadow-2xs ring-1 ring-slate-200/80 transition-all hover:bg-slate-50 active:scale-[0.97] disabled:opacity-50"
                  >
                    {isBusyThis ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3 w-3" />
                    )}
                    <span>Hoàn lại</span>
                  </button>
                </div>
              ))}

            {/* Case 2: Payer (isFromMe) */}
            {!pair.isTie &&
              isFromMe &&
              (hasUnpaidOutgoing ? (
                <button
                  type="button"
                  disabled={!isOnline || isAnyBusy}
                  onClick={() => onPayPairwise(pair)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-sky-500 to-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Chuyển bù trừ {formatVND(pair.netAmount)}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-amber-500/12 px-3.5 py-2.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-400/30">
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                    <Clock className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      Chờ {pair.toMember?.display_name ?? "đối tác"} duyệt
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={!isOnline || isAnyBusy}
                    onClick={() => void onRevertPairwise(pair)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 shadow-2xs ring-1 ring-slate-200/80 transition-all hover:bg-slate-50 active:scale-[0.97] disabled:opacity-50"
                  >
                    {isBusyThis ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3 w-3" />
                    )}
                    <span>Hoàn lại</span>
                  </button>
                </div>
              ))}

            {/* Case 3: Receiver (isToMe) */}
            {!pair.isTie &&
              isToMe &&
              (!confirming ? (
                <div
                  className={`grid gap-2.5 ${
                    counterpartHasClaimed ? "grid-cols-2" : "grid-cols-1"
                  }`}
                >
                  {counterpartHasClaimed && (
                    <button
                      type="button"
                      disabled={!isOnline || isAnyBusy}
                      onClick={() => void onRevertPairwise(pair)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-rose-200/90 bg-rose-50/75 px-3 py-3 text-xs font-semibold text-rose-600 transition-all hover:bg-rose-100/70 active:scale-[0.98] disabled:opacity-50"
                    >
                      {isBusyThis ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>Chưa nhận • Hoàn lại</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!isOnline || isAnyBusy}
                    onClick={() => setConfirming(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-emerald-600 to-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-600/20 ring-1 ring-inset ring-white/20 transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    <span>
                      {counterpartHasClaimed
                        ? "Đã nhận tiền"
                        : `Chốt đã nhận ${formatVND(pair.netAmount)}`}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-center text-xs font-medium text-slate-700">
                    Xác nhận đã nhận đủ{" "}
                    <strong className="text-emerald-600 tabular-nums">
                      {formatVND(pair.netAmount)}
                    </strong>{" "}
                    và đóng <strong>{pair.splitIdsToSettle.length}</strong>{" "}
                    khoản?
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isBusyThis}
                      onClick={() => setConfirming(false)}
                      className="rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Quay lại
                    </button>
                    <button
                      type="button"
                      disabled={!isOnline || isBusyThis}
                      onClick={() => void onConfirmPairwise(pair)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-linear-to-r from-emerald-600 to-teal-600 py-2.5 text-xs font-semibold text-white shadow-sm disabled:opacity-50"
                    >
                      {isBusyThis && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      <span>Xác nhận chốt</span>
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DirectionBreakdownSection({
  debtorName,
  creditorName,
  totalAmount,
  items,
  tone,
  expanded,
  onToggle,
  onOpenExpenseDetail,
}: {
  debtorName: string;
  creditorName: string;
  totalAmount: number;
  items: PairwiseNetDebt["fromPayItems"];
  tone: DirectionTone;
  expanded: boolean;
  onToggle: () => void;
  onOpenExpenseDetail?: (expense: ExpenseItem) => void;
}) {
  const dotClass =
    tone === "owe"
      ? "bg-rose-500"
      : tone === "receive"
        ? "bg-emerald-500"
        : "bg-slate-400";
  const amountClass =
    tone === "owe"
      ? "text-rose-600"
      : tone === "receive"
        ? "text-emerald-600"
        : "text-slate-800";

  return (
    <div className="rounded-2xl border border-white/90 bg-white/90 p-3.5 shadow-2xs">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
          <span className="truncate text-xs font-bold text-slate-800">
            {debtorName} nợ {creditorName}
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
            {items.length} khoản
            <ChevronDown
              className={`h-3 w-3 text-slate-500 transition-transform duration-200 ${
                expanded ? "rotate-180" : ""
              }`}
            />
          </span>
        </div>
        <span
          className={`shrink-0 text-xs font-extrabold tabular-nums ${amountClass}`}
        >
          {formatVND(totalAmount)}
        </span>
      </button>

      {expanded && (
        <div className="mt-2 divide-y divide-slate-100">
          {items.map(({ expense, split }) => {
            const dateTimeStr = formatDateTimeShort(expense.spent_at);
            const categoryLabel = parseCategoryLabel(expense.receipt_url);
            const paidTimeStr = formatDateTimeShort(split.paid_at);

            return (
              <div
                key={split.id}
                role={onOpenExpenseDetail ? "button" : undefined}
                tabIndex={onOpenExpenseDetail ? 0 : undefined}
                onClick={
                  onOpenExpenseDetail
                    ? () => onOpenExpenseDetail(expense)
                    : undefined
                }
                onKeyDown={
                  onOpenExpenseDetail
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onOpenExpenseDetail(expense);
                        }
                      }
                    : undefined
                }
                className={`flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0 ${
                  onOpenExpenseDetail
                    ? "cursor-pointer rounded-lg transition-colors hover:bg-slate-50/80 active:scale-[0.99]"
                    : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {expense.title}
                    </p>
                    {categoryLabel && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-medium text-slate-500">
                        {categoryLabel}
                      </span>
                    )}
                  </div>

                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-400">
                    {dateTimeStr && <span>{dateTimeStr}</span>}
                    {expense.total_amount > split.amount && (
                      <span>• Tổng bill {formatVND(expense.total_amount)}</span>
                    )}
                  </div>

                  {split.status === "claimed" && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        Đã báo chuyển
                        {split.payment_method
                          ? ` (${formatPaymentMethod(split.payment_method)})`
                          : ""}
                      </span>
                      {paidTimeStr && (
                        <span className="text-[10px] text-slate-400">
                          lúc {paidTimeStr}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <span className="text-xs font-bold text-slate-800 tabular-nums">
                    {formatVND(split.amount)}
                  </span>
                  {onOpenExpenseDetail && (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
