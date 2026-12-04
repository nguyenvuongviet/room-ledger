"use client";

import { PaymentSheet } from "@/components/payment/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import {
  formatPaymentMethod,
  formatShortDateTime,
  formatVND,
} from "@/lib/format";
import {
  computeSettleOverview,
  groupClaimedSplitsByPayer,
  groupUnpaidSplitsByReceiver,
} from "@/lib/settlement";
import type { ExpenseSplit, PaySplitItem, RoomMember } from "@/types";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";

type SettleTab = "pay" | "receive" | "done";

function parseSettleTab(raw: string | null): SettleTab {
  if (raw === "receive") return "receive";
  if (raw === "done") return "done";
  return "pay";
}

function SettleViewContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");

  const {
    members,
    currentMember,
    expenses,
    optimisticUpdateSplitStatus,
    optimisticBatchUpdateSplitStatus,
  } = useRoomData();

  const [manualTab, setManualTab] = useState<{
    param: string | null;
    tab: SettleTab;
  } | null>(null);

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
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmingGroupId, setConfirmingGroupId] = useState<string | null>(
    null,
  );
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

  const claimedGroups = useMemo(
    () => groupClaimedSplitsByPayer(expenses, members, currentMember.id),
    [expenses, members, currentMember.id],
  );

  const unpaidToCollectItems = useMemo(
    () => toCollectItems.filter(({ split }) => split.status === "unpaid"),
    [toCollectItems],
  );

  function toggleSplitSelection(splitId: string) {
    setDeselectedIds((prev) => ({
      ...prev,
      [splitId]: !prev[splitId],
    }));
  }

  async function handleConfirmReceived(split: ExpenseSplit) {
    if (confirmingId || confirmingGroupId) return;
    setBatchError(null);
    setConfirmingId(split.id);
    const { error } = await optimisticUpdateSplitStatus(
      split.id,
      "confirm",
      split.payment_method ?? "cash",
    );
    if (error) setBatchError(error);
    setConfirmingId(null);
  }

  async function handleResetClaimed(split: ExpenseSplit) {
    if (confirmingId || confirmingGroupId) return;
    setBatchError(null);
    setConfirmingId(split.id);
    const { error } = await optimisticUpdateSplitStatus(split.id, "reset", null);
    if (error) setBatchError(error);
    setConfirmingId(null);
  }

  async function handleConfirmGroup(
    payerId: string,
    items: PaySplitItem[],
  ) {
    if (confirmingGroupId || confirmingId || items.length === 0) return;
    setBatchError(null);
    setConfirmingGroupId(payerId);

    const { error } = await optimisticBatchUpdateSplitStatus({
      splitIds: items.map((i) => i.split.id),
      action: "confirm",
      paymentMethod: items[0].split.payment_method ?? "cash",
      counterpartMemberId: payerId,
    });

    if (error) {
      setBatchError(error);
    }
    setConfirmingGroupId(null);
  }

  return (
    <div className="space-y-4 px-4 pt-5 pb-4">
      <header>
        <h1 className="text-lg font-bold tracking-tight text-slate-900">
          Chốt sổ & Thanh toán
        </h1>
        <p className="text-xs text-slate-500">
          Thanh toán lẻ hoặc trả gộp nhiều khoản qua Ngân hàng, MoMo, ZaloPay
          hoặc Tiền mặt
        </p>
      </header>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-card p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Bạn cần trả
          </p>
          <p className="mt-1 text-xl font-bold text-orange-500 tabular-nums">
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
          <p className="mt-1 text-xl font-bold text-emerald-600 tabular-nums">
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
              ? "bg-linear-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-sm shadow-blue-500/25"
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
              ? "bg-linear-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-sm shadow-blue-500/25"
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
              ? "bg-linear-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-sm shadow-blue-500/25"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Đã xong ({doneItems.length})
        </button>
      </div>

      {batchError && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50/90 px-3.5 py-2.5 text-xs font-medium text-orange-700">
          {batchError}
        </div>
      )}

      {/* TAB 1: CẦN TRẢ */}
      {tab === "pay" && (
        <div className="space-y-3">
          {toPayItems.length === 0 ? (
            <div className="glass-card flex flex-col items-center px-5 py-10 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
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
                    <div key={group.receiverId} className="glass-card p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {singleItem.expense.title}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                            <span>Trả cho</span>
                            <ArrowRight className="h-3 w-3 text-[#007AFF]" />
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

                        <p className="shrink-0 text-base font-bold text-orange-500 tabular-nums">
                          {formatVND(singleItem.split.amount)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setPayContext({
                            splits: [singleItem],
                            toMember: group.receiver,
                          })
                        }
                        className="mt-3 flex w-full items-center justify-center rounded-2xl bg-linear-to-b from-[#0A84FF] to-[#0066D6] px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-blue-500/20 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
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
                    {/* Receiver Group Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-slate-900">
                            Trả cho {receiverName}
                            {group.receiver?.left_at ? " (Đã rời)" : ""}
                          </p>
                          <span className="shrink-0 rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-bold text-[#0066D6] tabular-nums">
                            {group.items.length} khoản
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Tổng đang nợ {receiverName}
                        </p>
                      </div>

                      <p className="shrink-0 text-lg font-bold text-orange-500 tabular-nums">
                        {formatVND(group.totalAmount)}
                      </p>
                    </div>

                    {/* Batch Pay Primary Button */}
                    <button
                      type="button"
                      disabled={selectedItems.length === 0}
                      onClick={() =>
                        setPayContext({
                          splits: selectedItems,
                          toMember: group.receiver,
                        })
                      }
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-linear-to-b from-[#0A84FF] to-[#0066D6] px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-blue-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:bg-none disabled:text-slate-400 disabled:shadow-none"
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

                    {/* Selectable Split Rows + Individual "Trả lẻ" */}
                    <div className="mt-3 divide-y divide-slate-200/60 border-t border-white/60 pt-2">
                      {group.items.map((item) => {
                        const checked = !deselectedIds[item.split.id];
                        return (
                          <div
                            key={item.split.id}
                            className="flex items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0"
                          >
                            <button
                              type="button"
                              onClick={() => toggleSplitSelection(item.split.id)}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <span
                                className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                  checked
                                    ? "border-[#007AFF] bg-[#007AFF] text-white"
                                    : "border-slate-300 bg-white/80"
                                }`}
                              >
                                {checked && (
                                  <Check className="h-3 w-3 stroke-3" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-800">
                                  {item.expense.title}
                                </p>
                                <p className="text-[11px] text-slate-400">
                                  {formatShortDateTime(
                                    item.expense.spent_at ||
                                      item.expense.created_at,
                                  )}
                                </p>
                              </div>
                            </button>

                            <div className="flex shrink-0 items-center gap-2">
                              <span className="text-xs font-bold text-slate-900 tabular-nums">
                                {formatVND(item.split.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPayContext({
                                    splits: [item],
                                    toMember: group.receiver,
                                  })
                                }
                                className="rounded-lg border border-sky-200/80 bg-sky-50/90 px-2 py-1 text-[11px] font-semibold text-[#0066D6] hover:bg-sky-100 active:scale-[0.96]"
                              >
                                Trả lẻ
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Claimed Items Waiting for Confirmation */}
              {claimedToPayItems.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <p className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Đang chờ người nhận duyệt ({claimedToPayItems.length})
                  </p>
                  {claimedToPayItems.map((item) => {
                    const payer = memberMap.get(item.expense.paid_by);
                    return (
                      <div key={item.split.id} className="glass-card p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">
                              {item.expense.title}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                              <span>Trả cho</span>
                              <ArrowRight className="h-3 w-3 text-[#007AFF]" />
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

                        <div className="mt-3 flex items-center justify-between rounded-2xl bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700">
                          <span className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" />
                            Đã báo trả (
                            {formatPaymentMethod(item.split.payment_method)}) —
                            chờ duyệt
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPayContext({
                                splits: [item],
                                toMember: payer,
                              })
                            }
                            className="font-semibold text-[#007AFF]"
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

      {/* TAB 2: CHỜ THU */}
      {tab === "receive" && (
        <div className="space-y-3">
          {toCollectItems.length === 0 ? (
            <div className="glass-card flex flex-col items-center px-5 py-10 text-center">
              <CheckCircle2 className="mb-2 h-7 w-7 text-emerald-500" />
              <p className="text-sm font-semibold text-slate-800">
                Không có khoản nào đang chờ thu
              </p>
            </div>
          ) : (
            <>
              {/* Claimed Groups (Prioritized for 1-Tap Batch Confirm) */}
              {claimedGroups.map((group) => {
                const payerName = group.payer?.display_name ?? "Thành viên";
                const isMulti = group.items.length >= 2;
                const isGroupConfirming = confirmingGroupId === group.payerId;

                if (!isMulti) {
                  const singleItem = group.items[0];
                  return (
                    <div key={group.payerId} className="glass-card p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {payerName}
                            {group.payer?.left_at ? " (Đã rời)" : ""} nợ bạn
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            Món: {singleItem.expense.title}
                          </p>
                          <div className="mt-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                              <Clock className="h-3 w-3" />
                              Đã báo trả qua{" "}
                              {formatPaymentMethod(
                                singleItem.split.payment_method,
                              )}
                            </span>
                          </div>
                        </div>

                        <p className="shrink-0 text-base font-bold text-emerald-600 tabular-nums">
                          +{formatVND(singleItem.split.amount)}
                        </p>
                      </div>

                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          disabled={confirmingId === singleItem.split.id}
                          onClick={() => handleConfirmReceived(singleItem.split)}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-emerald-500/20 transition-all duration-200 hover:bg-emerald-600 active:scale-[0.97] disabled:opacity-60"
                        >
                          {confirmingId === singleItem.split.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>Xác nhận đã nhận</span>
                        </button>
                        <button
                          type="button"
                          title="Chưa nhận / Hoàn tác về chưa trả"
                          disabled={confirmingId === singleItem.split.id}
                          onClick={() => handleResetClaimed(singleItem.split)}
                          className="flex items-center justify-center gap-1 rounded-2xl border border-slate-200/80 bg-white/80 px-3 py-2.5 text-xs font-semibold text-slate-600 transition-all hover:bg-white active:scale-[0.97] disabled:opacity-60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Chưa nhận</span>
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={group.payerId} className="glass-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {payerName}
                            {group.payer?.left_at ? " (Đã rời)" : ""} đã báo
                            chuyển
                          </p>
                          <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 tabular-nums">
                            {group.items.length} khoản
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Tổng số tiền chờ bạn xác nhận
                        </p>
                      </div>

                      <p className="shrink-0 text-lg font-bold text-emerald-600 tabular-nums">
                        +{formatVND(group.totalAmount)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isGroupConfirming || confirmingId !== null}
                      onClick={() =>
                        handleConfirmGroup(group.payerId, group.items)
                      }
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-emerald-500/25 transition-all duration-200 hover:bg-emerald-600 active:scale-[0.97] disabled:opacity-60"
                    >
                      {isGroupConfirming ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        Xác nhận tất cả ({group.items.length} khoản •{" "}
                        {formatVND(group.totalAmount)})
                      </span>
                    </button>

                    <div className="mt-3 divide-y divide-slate-200/60 border-t border-white/60 pt-2">
                      {group.items.map(({ split, expense }) => (
                        <div
                          key={split.id}
                          className="flex items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-800">
                              {expense.title}
                            </p>
                            <p className="text-[11px] text-amber-700">
                              {formatPaymentMethod(split.payment_method)} •{" "}
                              <span className="font-bold text-emerald-600 tabular-nums">
                                +{formatVND(split.amount)}
                              </span>
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={
                                isGroupConfirming || confirmingId === split.id
                              }
                              onClick={() => handleConfirmReceived(split)}
                              className="rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/25 active:scale-[0.96] disabled:opacity-50"
                            >
                              Duyệt
                            </button>
                            <button
                              type="button"
                              title="Chưa nhận / Từ chối"
                              disabled={
                                isGroupConfirming || confirmingId === split.id
                              }
                              onClick={() => handleResetClaimed(split)}
                              className="rounded-lg bg-slate-100 p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-700 active:scale-[0.96] disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* Unpaid Items Still Pending Payment */}
              {unpaidToCollectItems.map(({ split, expense }) => {
                const debtor = memberMap.get(split.member_id);
                return (
                  <div key={split.id} className="glass-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {debtor?.display_name ?? "Thành viên"}
                          {debtor?.left_at ? " (Đã rời)" : ""} nợ bạn
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          Món: {expense.title}
                        </p>
                        <div className="mt-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/5 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                            Chưa thanh toán
                          </span>
                        </div>
                      </div>

                      <p className="shrink-0 text-base font-bold text-emerald-600 tabular-nums">
                        +{formatVND(split.amount)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={confirmingId === split.id}
                      onClick={() => handleConfirmReceived(split)}
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/80 bg-white/75 px-4 py-2.5 text-xs font-semibold text-slate-700 transition-all duration-200 hover:bg-white active:scale-[0.97] disabled:opacity-60"
                    >
                      {confirmingId === split.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>Xác nhận đã nhận</span>
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}

      {/* TAB 3: ĐÃ XONG */}
      {tab === "done" && (
        <div className="space-y-2.5">
          {doneItems.length === 0 ? (
            <div className="glass-card flex flex-col items-center px-5 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Chưa có giao dịch nào hoàn tất
              </p>
            </div>
          ) : (
            doneItems.map(({ split, expense }) => {
              const payer = memberMap.get(expense.paid_by);
              const debtor = memberMap.get(split.member_id);
              const isIncoming = expense.paid_by === currentMember.id;

              return (
                <div
                  key={split.id}
                  className="glass-card flex items-center justify-between gap-3 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {expense.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {isIncoming
                        ? `Nhận từ ${debtor?.display_name ?? "bạn"}${debtor?.left_at ? " (Đã rời)" : ""}`
                        : `Đã trả ${payer?.display_name ?? "bạn"}${payer?.left_at ? " (Đã rời)" : ""}`}{" "}
                      • {formatPaymentMethod(split.payment_method)}
                    </p>
                    {split.confirmed_at && (
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {formatShortDateTime(split.confirmed_at)}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0 text-right">
                    <p
                      className={`text-sm font-bold tabular-nums ${
                        isIncoming ? "text-emerald-600" : "text-slate-700"
                      }`}
                    >
                      {isIncoming ? "+" : "-"}
                      {formatVND(split.amount)}
                    </p>
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600">
                      <CheckCircle2 className="h-3 w-3" />
                      Đã xong
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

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
