"use client";

import { formatMemberName, formatVND } from "@/lib/format";
import type {
  ExpenseItem,
  PairwiseNetDebt,
  RoomMember,
  SettlementTransfer,
} from "@/types";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Clock,
  Loader2,
  RotateCcw,
  X
} from "lucide-react";
import { useState } from "react";
import { PairwiseBreakdownSheet } from "./pairwise-breakdown-sheet";

interface PairwiseNettingCardProps {
  pairs: PairwiseNetDebt[];
  legacyTransfers: SettlementTransfer[];
  memberMap: Map<string, RoomMember>;
  currentMemberId: string;
  isRoomAdmin: boolean;
  isOnline: boolean;
  busyKey: string | null;
  selectedPairKey?: string | null;
  onSelectPairKey?: (key: string | null) => void;
  onPayPairwise: (pair: PairwiseNetDebt) => void;
  onProposeTie: (pair: PairwiseNetDebt) => Promise<void>;
  onConfirmPairwise: (pair: PairwiseNetDebt) => Promise<void>;
  onRevertPairwise: (pair: PairwiseNetDebt) => Promise<void>;
  onConfirmLegacyTransfer: (
    transfer: SettlementTransfer,
    matchingPair?: PairwiseNetDebt,
  ) => Promise<void>;
  onOpenExpenseDetail?: (expense: ExpenseItem) => void;
}

export function PairwiseNettingCard({
  pairs,
  legacyTransfers,
  memberMap,
  currentMemberId,
  isRoomAdmin,
  isOnline,
  busyKey,
  selectedPairKey: controlledSelectedKey,
  onSelectPairKey,
  onPayPairwise,
  onProposeTie,
  onConfirmPairwise,
  onRevertPairwise,
  onConfirmLegacyTransfer,
  onOpenExpenseDetail,
}: PairwiseNettingCardProps) {
  const [internalSelectedKey, setInternalSelectedKey] = useState<string | null>(
    null,
  );
  const [confirmingPairKey, setConfirmingPairKey] = useState<string | null>(
    null,
  );
  const [showOtherPairs, setShowOtherPairs] = useState(false);

  const activeSelectedKey =
    controlledSelectedKey !== undefined
      ? controlledSelectedKey
      : internalSelectedKey;

  const setActiveSelectedKey = (key: string | null) => {
    setInternalSelectedKey(key);
    onSelectPairKey?.(key);
  };

  const pendingLegacyTransfers = legacyTransfers.filter(
    (t) => t.status !== "confirmed",
  );

  const twoWayPairs = pairs.filter((p) => p.isTwoWayOffset);
  const myPairs = twoWayPairs.filter(
    (p) =>
      p.fromMemberId === currentMemberId || p.toMemberId === currentMemberId,
  );
  const otherPairs = twoWayPairs.filter(
    (p) =>
      p.fromMemberId !== currentMemberId && p.toMemberId !== currentMemberId,
  );

  if (myPairs.length === 0 && pendingLegacyTransfers.length === 0) {
    return null;
  }

  const displayedPairs = showOtherPairs ? twoWayPairs : myPairs;

  const selectedPair = activeSelectedKey
    ? (twoWayPairs.find(
        (p) => `${p.fromMemberId}:${p.toMemberId}` === activeSelectedKey,
      ) ?? null)
    : null;

  return (
    <>
      <section className="glass-card overflow-hidden p-2.5">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-[#0066D6]">
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </div>
            <h2 className="truncate text-sm font-bold text-slate-900">
              Bù trừ
            </h2>
          </div>
          {myPairs.length > 0 && (
            <span className="shrink-0 rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-bold text-[#0066D6] tabular-nums">
              {myPairs.length} cặp
            </span>
          )}
        </div>

        {/* Pair Cards */}
        {displayedPairs.length > 0 && (
          <div className="mt-2 space-y-2">
            {displayedPairs.map((pair) => {
              const pairKey = `${pair.fromMemberId}:${pair.toMemberId}`;
              const isFromMe = pair.fromMemberId === currentMemberId;
              const isToMe = pair.toMemberId === currentMemberId;
              const isParticipant = isFromMe || isToMe;

              const fromName = formatMemberName(
                pair.fromMember,
                currentMemberId,
              );
              const toName = formatMemberName(pair.toMember, currentMemberId);
              const counterpartName =
                (isFromMe
                  ? pair.toMember?.display_name
                  : pair.fromMember?.display_name) ?? "đối tác";

              const myOutgoingItems = isFromMe
                ? pair.fromPayItems
                : pair.toPayItems;
              const counterpartOutgoingItems = isFromMe
                ? pair.toPayItems
                : pair.fromPayItems;

              const myHasClaimed = myOutgoingItems.some(
                (item) =>
                  item.split.status === "claimed" &&
                  item.split.payment_method !== null,
              );
              const counterpartHasClaimed = counterpartOutgoingItems.some(
                (item) =>
                  item.split.status === "claimed" &&
                  item.split.payment_method !== null,
              );
              const hasAnyClaimed = myHasClaimed || counterpartHasClaimed;
              const hasUnpaidOutgoing = pair.fromPayItems.some(
                (item) => item.split.status === "unpaid",
              );

              const isConfirmingThis = confirmingPairKey === pairKey;
              const isBusyThis = busyKey === `pair:${pairKey}`;
              const isAnyBusy = busyKey !== null;

              return (
                <div
                  key={pairKey}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveSelectedKey(pairKey)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveSelectedKey(pairKey);
                    }
                  }}
                  className="cursor-pointer rounded-2xl border border-white/85 bg-white/85 p-3.5 shadow-2xs transition-all duration-150 select-none hover:bg-white focus:outline-none active:scale-[0.99]"
                >
                  {/* Row 1: Direction + Detail Cue */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-slate-800">
                      <span className="truncate">{fromName}</span>
                      <span className="text-slate-400">
                        {pair.isTie ? "↔" : "→"}
                      </span>
                      <span className="truncate">{toName}</span>
                    </div>
                  </div>

                  {/* Row 2: Amount + Icon-Only Actions */}
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {pair.isTie ? (
                        <div className="text-base leading-none font-extrabold tracking-tight text-[#0066D6] tabular-nums">
                          Hòa 0đ
                        </div>
                      ) : (
                        <div
                          className={`text-lg leading-none font-extrabold tracking-tight tabular-nums ${
                            isFromMe
                              ? "text-rose-600"
                              : isToMe
                                ? "text-emerald-600"
                                : "text-slate-900"
                          }`}
                        >
                          {formatVND(pair.netAmount)}
                        </div>
                      )}

                      <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-slate-500 tabular-nums">
                        <span>
                          {formatVND(pair.grossFromOwes)} −{" "}
                          {formatVND(pair.grossToOwes)}
                        </span>
                        {counterpartHasClaimed && !pair.isTie && (
                          <span className="font-semibold text-amber-700">
                            • Đã báo chuyển
                          </span>
                        )}
                      </p>
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {pair.isTie &&
                        isParticipant &&
                        (!hasAnyClaimed ? (
                          <button
                            type="button"
                            disabled={!isOnline || isAnyBusy}
                            onClick={() => void onProposeTie(pair)}
                            className="inline-flex items-center gap-1 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-all hover:brightness-105 active:scale-[0.97] disabled:opacity-50"
                          >
                            {isBusyThis && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            <span>Chốt hòa</span>
                          </button>
                        ) : counterpartHasClaimed ? (
                          <>
                            <button
                              type="button"
                              disabled={!isOnline || isAnyBusy}
                              onClick={() => void onRevertPairwise(pair)}
                              aria-label="Hoàn lại"
                              title="Hoàn lại"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500/12 text-rose-600 ring-1 ring-inset ring-rose-500/20 transition-all hover:bg-rose-500/20 active:scale-[0.95] disabled:opacity-50"
                            >
                              {isBusyThis ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <RotateCcw className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={!isOnline || isAnyBusy}
                              onClick={() => void onConfirmPairwise(pair)}
                              aria-label="Xác nhận hòa 0đ"
                              title="Xác nhận hòa 0đ"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 ring-1 ring-inset ring-emerald-500/25 transition-all hover:bg-emerald-500/25 active:scale-[0.95] disabled:opacity-50"
                            >
                              {isBusyThis ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Check className="h-4 w-4 stroke-[2.5]" />
                              )}
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>Chờ {counterpartName}</span>
                            </span>
                            <button
                              type="button"
                              disabled={!isOnline || isAnyBusy}
                              onClick={() => void onRevertPairwise(pair)}
                              aria-label="Hoàn lại"
                              title="Hoàn lại"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500/12 text-rose-600 ring-1 ring-inset ring-rose-500/20 transition-all hover:bg-rose-500/20 active:scale-[0.95] disabled:opacity-50"
                            >
                              {isBusyThis ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <RotateCcw className="h-4 w-4" />
                              )}
                            </button>
                          </>
                        ))}

                      {!pair.isTie &&
                        isFromMe &&
                        (hasUnpaidOutgoing ? (
                          <button
                            type="button"
                            disabled={!isOnline || isAnyBusy}
                            onClick={() => onPayPairwise(pair)}
                            className="inline-flex items-center gap-1 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-all hover:brightness-105 active:scale-[0.97] disabled:opacity-50"
                          >
                            <span>Trả bù trừ</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>Chờ duyệt</span>
                            </span>
                            <button
                              type="button"
                              disabled={!isOnline || isAnyBusy}
                              onClick={() => void onRevertPairwise(pair)}
                              aria-label="Hoàn lại"
                              title="Hoàn lại"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500/12 text-rose-600 ring-1 ring-inset ring-rose-500/20 transition-all hover:bg-rose-500/20 active:scale-[0.95] disabled:opacity-50"
                            >
                              {isBusyThis ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <RotateCcw className="h-4 w-4" />
                              )}
                            </button>
                          </>
                        ))}

                      {!pair.isTie &&
                        isToMe &&
                        (!isConfirmingThis ? (
                          <>
                            {counterpartHasClaimed && (
                              <button
                                type="button"
                                disabled={!isOnline || isAnyBusy}
                                onClick={() => void onRevertPairwise(pair)}
                                aria-label="Chưa nhận được tiền — Hoàn lại"
                                title="Chưa nhận được tiền — Hoàn lại"
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500/12 text-rose-600 ring-1 ring-inset ring-rose-500/20 transition-all hover:bg-rose-500/20 active:scale-[0.95] disabled:opacity-50"
                              >
                                {isBusyThis ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-4 w-4" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!isOnline || isAnyBusy}
                              onClick={() => setConfirmingPairKey(pairKey)}
                              aria-label="Xác nhận đã nhận"
                              title="Xác nhận đã nhận"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 ring-1 ring-inset ring-emerald-500/25 transition-all hover:bg-emerald-500/25 active:scale-[0.95] disabled:opacity-50"
                            >
                              <Check className="h-4 w-4 stroke-[2.5]" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusyThis}
                              onClick={() => setConfirmingPairKey(null)}
                              aria-label="Hủy xác nhận"
                              title="Hủy xác nhận"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-all hover:bg-slate-200 active:scale-[0.95]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={!isOnline || isBusyThis}
                              onClick={async () => {
                                await onConfirmPairwise(pair);
                                setConfirmingPairKey(null);
                              }}
                              aria-label="Chốt đã nhận"
                              title="Chốt đã nhận"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm shadow-emerald-600/25 transition-all hover:bg-emerald-700 active:scale-[0.95] disabled:opacity-50"
                            >
                              {isBusyThis ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Check className="h-4 w-4 stroke-[2.5]" />
                              )}
                            </button>
                          </>
                        ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {myPairs.length > 0 && otherPairs.length > 0 && (
          <button
            type="button"
            onClick={() => setShowOtherPairs((prev) => !prev)}
            className="mt-2 w-full rounded-xl bg-slate-900/4 py-1.5 text-[11px] font-semibold text-slate-500 transition-colors hover:bg-slate-900/8"
          >
            {showOtherPairs
              ? "Thu gọn"
              : `Xem thêm ${otherPairs.length} cặp khác trong phòng`}
          </button>
        )}

        {pendingLegacyTransfers.length > 0 && (
          <div className="mt-2.5 border-t border-slate-200/70 pt-2.5">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Lệnh chuyển khoản cũ
            </p>
            <div className="space-y-1.5">
              {pendingLegacyTransfers.map((transfer) => {
                const fromMember = memberMap.get(transfer.from_member_id);
                const toMember = memberMap.get(transfer.to_member_id);
                const fromName = formatMemberName(fromMember, currentMemberId);
                const toName = formatMemberName(toMember, currentMemberId);
                const canConfirm =
                  transfer.to_member_id === currentMemberId || isRoomAdmin;
                const isBusyThis = busyKey === `legacy:${transfer.id}`;
                const matchingPair = twoWayPairs.find(
                  (p) =>
                    (p.fromMemberId === transfer.from_member_id &&
                      p.toMemberId === transfer.to_member_id) ||
                    (p.fromMemberId === transfer.to_member_id &&
                      p.toMemberId === transfer.from_member_id),
                );

                return (
                  <div
                    key={transfer.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/75 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800">
                        {fromName} → {toName}{" "}
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatVND(transfer.amount)}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Mã {transfer.transfer_code} •{" "}
                        {transfer.status === "claimed"
                          ? "Đã báo chuyển"
                          : "Đang chờ"}
                      </p>
                    </div>
                    {canConfirm && (
                      <button
                        type="button"
                        disabled={!isOnline || busyKey !== null}
                        onClick={() =>
                          void onConfirmLegacyTransfer(transfer, matchingPair)
                        }
                        aria-label="Hoàn tất"
                        title="Hoàn tất"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 ring-1 ring-inset ring-emerald-500/25 disabled:opacity-50"
                      >
                        {isBusyThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {selectedPair && (
        <PairwiseBreakdownSheet
          pair={selectedPair}
          currentMemberId={currentMemberId}
          isOnline={isOnline}
          busyKey={busyKey}
          onClose={() => setActiveSelectedKey(null)}
          onPayPairwise={(pair) => {
            setActiveSelectedKey(null);
            onPayPairwise(pair);
          }}
          onProposeTie={onProposeTie}
          onConfirmPairwise={async (pair) => {
            await onConfirmPairwise(pair);
            setActiveSelectedKey(null);
          }}
          onRevertPairwise={async (pair) => {
            await onRevertPairwise(pair);
            setActiveSelectedKey(null);
          }}
          onOpenExpenseDetail={
            onOpenExpenseDetail
              ? (expense) => onOpenExpenseDetail(expense)
              : undefined
          }
        />
      )}
    </>
  );
}
