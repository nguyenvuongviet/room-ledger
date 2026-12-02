"use client";

import { PaymentSheet } from "@/components/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import { formatShortDateTime, formatVND } from "@/lib/format";
import type {
  ExpenseItem,
  ExpenseSplit,
  PaymentMethod,
  RoomMember,
} from "@/lib/types";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Loader2,
} from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";

type SettleTab = "pay" | "receive" | "done";

function parseSettleTab(raw: string | null): SettleTab {
  if (raw === "receive") return "receive";
  if (raw === "done") return "done";
  return "pay";
}

interface SplitItemView {
  split: ExpenseSplit;
  expense: ExpenseItem;
}

function formatMethodLabel(method: PaymentMethod | null): string {
  if (method === "bank") return "Ngân hàng";
  if (method === "momo") return "MoMo";
  if (method === "cash") return "Tiền mặt";
  return "Chuyển khoản";
}

function SettleViewContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");

  const { members, currentMember, expenses, optimisticUpdateSplitStatus } =
    useRoomData();
  const [tab, setTab] = useState<SettleTab>(() => parseSettleTab(tabParam));

  useEffect(() => {
    if (tabParam === "pay" || tabParam === "receive" || tabParam === "done") {
      setTab(tabParam);
    }
  }, [tabParam]);

  function handleSelectTab(nextTab: SettleTab) {
    setTab(nextTab);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `${pathname}?tab=${nextTab}`);
    }
  }
  const [payContext, setPayContext] = useState<{
    split: ExpenseSplit;
    expenseTitle: string;
    toMember: RoomMember | undefined;
  } | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const memberMap = useMemo(() => {
    const map = new Map<string, RoomMember>();
    for (const m of members) {
      map.set(m.id, m);
    }
    return map;
  }, [members]);

  const { toPayItems, toCollectItems, doneItems, totalToPay, totalToCollect } =
    useMemo(() => {
      const toPay: SplitItemView[] = [];
      const toCollect: SplitItemView[] = [];
      const done: SplitItemView[] = [];
      let sumPay = 0;
      let sumCollect = 0;

      for (const expense of expenses) {
        if (expense.deleted_at) continue;

        for (const split of expense.splits) {
          // Ignore payer's own portion
          if (split.member_id === expense.paid_by) continue;

          if (split.member_id === currentMember.id) {
            if (split.status === "confirmed") {
              done.push({ split, expense });
            } else {
              toPay.push({ split, expense });
              sumPay += split.amount;
            }
          } else if (expense.paid_by === currentMember.id) {
            if (split.status === "confirmed") {
              done.push({ split, expense });
            } else {
              toCollect.push({ split, expense });
              sumCollect += split.amount;
            }
          }
        }
      }

      return {
        toPayItems: toPay,
        toCollectItems: toCollect,
        doneItems: done,
        totalToPay: sumPay,
        totalToCollect: sumCollect,
      };
    }, [expenses, currentMember.id]);

  async function handleConfirmReceived(split: ExpenseSplit) {
    setConfirmingId(split.id);
    await optimisticUpdateSplitStatus(
      split.id,
      "confirm",
      split.payment_method ?? "cash",
    );
    setConfirmingId(null);
  }

  return (
    <div className="space-y-4 px-4 pt-5 pb-4">
      {/* Header */}
      <header>
        <h1 className="text-lg font-bold tracking-tight text-slate-900">
          Chốt sổ & Thanh toán
        </h1>
        <p className="text-xs text-slate-500">
          Thanh toán từng khoản linh hoạt qua Ngân hàng, MoMo hoặc Tiền mặt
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
            toPayItems.map(({ split, expense }) => {
              const payer = memberMap.get(expense.paid_by);
              const isClaimed = split.status === "claimed";

              return (
                <div key={split.id} className="glass-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {expense.title}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                        <span>Trả cho</span>
                        <ArrowRight className="h-3 w-3 text-[#007AFF]" />
                        <strong className="font-semibold text-slate-800">
                          {payer?.display_name ?? "Thành viên"}
                          {payer?.left_at ? " (Đã rời)" : ""}
                        </strong>
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {formatShortDateTime(
                          expense.spent_at || expense.created_at,
                        )}
                      </p>
                    </div>

                    <p className="shrink-0 text-base font-bold text-orange-500 tabular-nums">
                      {formatVND(split.amount)}
                    </p>
                  </div>

                  {isClaimed ? (
                    <div className="mt-3 flex items-center justify-between rounded-2xl bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700">
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        Đã báo trả ({formatMethodLabel(split.payment_method)}) —
                        chờ duyệt
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPayContext({
                            split,
                            expenseTitle: expense.title,
                            toMember: payer,
                          })
                        }
                        className="font-semibold text-[#007AFF]"
                      >
                        Trả lại
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setPayContext({
                          split,
                          expenseTitle: expense.title,
                          toMember: payer,
                        })
                      }
                      className="mt-3 flex w-full items-center justify-center rounded-2xl bg-linear-to-b from-[#0A84FF] to-[#0066D6] px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-blue-500/20 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
                    >
                      Trả ngay {formatVND(split.amount)}
                    </button>
                  )}
                </div>
              );
            })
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
            toCollectItems.map(({ split, expense }) => {
              const debtor = memberMap.get(split.member_id);
              const isClaimed = split.status === "claimed";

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
                        {isClaimed ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                            <Clock className="h-3 w-3" />
                            Đã báo trả qua{" "}
                            {formatMethodLabel(split.payment_method)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/5 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                            Chưa thanh toán
                          </span>
                        )}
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
                    className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-semibold transition-all duration-200 active:scale-[0.97] disabled:opacity-60 ${
                      isClaimed
                        ? "bg-emerald-500 text-white shadow-md shadow-emerald-500/20 hover:bg-emerald-600"
                        : "border border-white/80 bg-white/75 text-slate-700 hover:bg-white"
                    }`}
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
            })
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
                      • {formatMethodLabel(split.payment_method)}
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

      {/* Payment Bottom Sheet */}
      <PaymentSheet
        open={Boolean(payContext)}
        onClose={() => setPayContext(null)}
        split={payContext?.split ?? null}
        expenseTitle={payContext?.expenseTitle ?? ""}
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
