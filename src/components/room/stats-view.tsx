"use client";

import { ExpenseDetailModal } from "@/components/expense/expense-detail-modal";
import { PaymentSheet } from "@/components/payment/payment-sheet";
import { useRoomData } from "@/components/room-data-provider";
import {
  CategoryDetailSheet,
  ExpenseGroupIcon,
} from "@/components/room/category-detail-sheet";
import { useExpenseDetail, useIsClient } from "@/hooks";
import { classifyExpenseGroup } from "@/lib/categories";
import { formatCompactVND, formatVND } from "@/lib/format";
import {
  computeMonthlyStats,
  getMonthKey,
  shiftMonth,
} from "@/lib/settlement";
import {
  formatMonthLabelPadded,
  getVietnamDateParts,
  isSameYearMonth,
  parseCycleYearMonth,
} from "@/lib/vietnam-time";
import type {
  ExpenseGroupId,
  PaySplitItem,
  RoomMember,
  YearMonth,
} from "@/types";
import {
  Calendar,
  ChevronRight,
  Plus,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

export function StatsView() {
  const isClient = useIsClient();
  const {
    room,
    members,
    currentMember,
    cycles,
    openCycle,
    selectedCycleId,
    selectedCycle,
    isViewingPastCycle,
    monthlyTotalsByKey,
    selectCycle,
    expenses,
    optimisticUpdateSplitStatus,
    optimisticDeleteExpense,
  } = useRoomData();

  const [localEmptyState, setLocalEmptyState] = useState<{
    cycleId: string;
    ym: YearMonth;
  } | null>(null);
  const [selectedGroupId, setSelectedGroupId] =
    useState<ExpenseGroupId | null>(null);
  const [payContext, setPayContext] = useState<{
    splits: PaySplitItem[];
    toMember: RoomMember | undefined;
  } | null>(null);

  const memberMap = useMemo(() => {
    const map = new Map<string, RoomMember>();
    for (const m of members) {
      map.set(m.id, m);
    }
    return map;
  }, [members]);

  const vnNow = useMemo(
    () =>
      isClient ? getVietnamDateParts() : { year: 2026, month: 12, day: 1 },
    [isClient],
  );

  const currentYM: YearMonth = useMemo(
    () => ({ year: vnNow.year, month: vnNow.month }),
    [vnNow.year, vnNow.month],
  );

  const selectedCycleYM: YearMonth = useMemo(() => {
    if (!selectedCycle) return currentYM;
    return parseCycleYearMonth(selectedCycle.name, selectedCycle.created_at);
  }, [selectedCycle, currentYM]);

  const localEmptyYM =
    localEmptyState?.cycleId === selectedCycleId ? localEmptyState.ym : null;
  const activeYM: YearMonth = localEmptyYM ?? selectedCycleYM;
  const activeMonthLabel = formatMonthLabelPadded(activeYM);

  const isCurrentVnMonth = isSameYearMonth(activeYM, currentYM);
  const activeExpenses = useMemo(
    () => (localEmptyYM ? [] : expenses),
    [localEmptyYM, expenses],
  );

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
    expenses: activeExpenses,
    optimisticUpdateSplitStatus,
    optimisticDeleteExpense,
  });

  const prevYM = useMemo(() => shiftMonth(activeYM, -1), [activeYM]);
  const prevRoomSpendOverride = monthlyTotalsByKey[getMonthKey(prevYM)] ?? 0;

  const {
    totalRoomSpend,
    prevRoomSpend,
    pctDelta,
    myShare,
    myPaid,
    dailyAverage,
    categoryStats,
    memberStats,
  } = useMemo(
    () =>
      computeMonthlyStats({
        activeExpenses,
        prevExpenses: [],
        prevRoomSpendOverride,
        members,
        currentMemberId: currentMember.id,
        activeYM,
        isCurrentMonth: isCurrentVnMonth,
        currentDay: vnNow.day,
      }),
    [
      activeExpenses,
      prevRoomSpendOverride,
      members,
      currentMember.id,
      activeYM,
      isCurrentVnMonth,
      vnNow.day,
    ],
  );

  const cycleByMonthKey = useMemo(() => {
    const map = new Map<string, (typeof cycles)[number]>();
    for (const c of cycles) {
      const key = getMonthKey(parseCycleYearMonth(c.name, c.created_at));
      if (!map.has(key)) {
        map.set(key, c);
      }
    }
    return map;
  }, [cycles]);

  const anchorYM = openCycle
    ? parseCycleYearMonth(openCycle.name, openCycle.created_at)
    : currentYM;

  const sixMonthsTrend = useMemo(() => {
    const bars: Array<{ ym: YearMonth; key: string; total: number }> = [];
    for (let offset = -5; offset <= 0; offset++) {
      const ym = shiftMonth(anchorYM, offset);
      const key = getMonthKey(ym);
      const isSelectedSelectedCycle =
        !localEmptyYM &&
        isSameYearMonth(ym, selectedCycleYM) &&
        activeExpenses.length > 0;
      const total = isSelectedSelectedCycle
        ? activeExpenses.reduce((acc, e) => acc + e.total_amount, 0)
        : (monthlyTotalsByKey[key] ?? 0);
      bars.push({ ym, key, total });
    }
    const maxVal = Math.max(...bars.map((b) => b.total), 1);
    return { bars, maxVal };
  }, [
    anchorYM,
    monthlyTotalsByKey,
    localEmptyYM,
    selectedCycleYM,
    activeExpenses,
  ]);

  async function handleSelectMonthBar(ym: YearMonth) {
    const targetKey = getMonthKey(ym);
    const matchingCycle = cycleByMonthKey.get(targetKey);
    if (matchingCycle) {
      setLocalEmptyState(null);
      await selectCycle(matchingCycle.id);
    } else {
      setLocalEmptyState({ cycleId: selectedCycleId, ym });
    }
  }

  const selectedGroupStat = useMemo(
    () => categoryStats.find((c) => c.id === selectedGroupId) ?? null,
    [categoryStats, selectedGroupId],
  );

  const selectedGroupExpenses = useMemo(() => {
    if (!selectedGroupId) return [];
    return activeExpenses
      .filter((exp) => classifyExpenseGroup(exp) === selectedGroupId)
      .sort((a, b) => {
        const tA = new Date(a.spent_at || a.created_at).getTime();
        const tB = new Date(b.spent_at || b.created_at).getTime();
        return tB - tA;
      });
  }, [activeExpenses, selectedGroupId]);

  return (
    <div className="space-y-3.5 px-4 pt-2 pb-4">
      {localEmptyYM && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900">
          <span className="min-w-0 truncate font-medium">
            Đang xem tháng trống <strong>{activeMonthLabel}</strong>
          </span>
          <button
            type="button"
            onClick={() => setLocalEmptyState(null)}
            className="shrink-0 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:from-blue-700 hover:to-indigo-700 active:scale-[0.97]"
          >
            Về {formatMonthLabelPadded(selectedCycleYM)}
          </button>
        </div>
      )}

      {/* 6-Month Interactive Trend Bar Chart */}
      <section className="glass-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Xu hướng 6 tháng gần nhất
          </h2>
          <span className="text-[11px] text-slate-400">Chạm cột để xem</span>
        </div>

        <div className="grid grid-cols-6 items-end gap-2 pt-2">
          {sixMonthsTrend.bars.map((bar) => {
            const isSelectedBar =
              bar.ym.year === activeYM.year && bar.ym.month === activeYM.month;
            const heightPct =
              bar.total > 0
                ? Math.max(
                    Math.round((bar.total / sixMonthsTrend.maxVal) * 100),
                    12,
                  )
                : 6;

            return (
              <button
                key={bar.key}
                type="button"
                onClick={() => void handleSelectMonthBar(bar.ym)}
                className="group flex flex-col items-center gap-1.5 transition-all active:scale-[0.96]"
              >
                <span
                  className={`text-[10px] font-bold tabular-nums ${
                    isSelectedBar ? "text-[#007AFF]" : "text-slate-500"
                  }`}
                >
                  {formatCompactVND(bar.total)}
                </span>
                <div className="flex h-24 w-full items-end justify-center">
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full max-w-7.5 rounded-t-xl transition-all duration-300 ${
                      isSelectedBar
                        ? "bg-[#007AFF] shadow-md shadow-blue-500/30"
                        : "bg-slate-200/80 group-hover:bg-slate-300/80"
                    }`}
                  />
                </div>
                <span
                  className={`text-[11px] font-semibold ${
                    isSelectedBar ? "text-[#007AFF]" : "text-slate-500"
                  }`}
                >
                  T{bar.ym.month}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {activeExpenses.length === 0 ? (
        <section className="glass-card flex flex-col items-center px-5 py-10 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 text-[#007AFF]">
            <Calendar className="h-6 w-6" />
          </div>
          <p className="text-sm font-bold text-slate-800">
            Tháng {activeYM.month}/{activeYM.year} chưa có khoản chi nào
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Bạn có thể quay về tháng hiện tại hoặc ghi thêm khoản chi mới.
          </p>
          <div className="mt-4 flex gap-2">
            {(isViewingPastCycle || localEmptyYM) && openCycle && (
              <button
                type="button"
                onClick={async () => {
                  setLocalEmptyState(null);
                  await selectCycle(openCycle.id);
                }}
                className="rounded-2xl border border-white/80 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-700 transition-all active:scale-[0.97]"
              >
                Về tháng hiện tại
              </button>
            )}
            <Link
              href={`/room/${room.id}`}
              className="inline-flex items-center gap-1 rounded-2xl bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white shadow-md shadow-blue-500/25 transition-all active:scale-[0.97]"
            >
              <Plus className="h-3.5 w-3.5" />
              Ghi chi tiêu
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* Hero Glass Card */}
          <section className="glass-card p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Tổng chi cả phòng
                </p>
                <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {formatVND(totalRoomSpend)}
                </p>
              </div>

              {pctDelta !== null ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    pctDelta > 0
                      ? "bg-orange-500/15 text-orange-600"
                      : "bg-emerald-500/15 text-emerald-700"
                  }`}
                >
                  {pctDelta > 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {pctDelta > 0 ? `+${pctDelta}%` : `${pctDelta}%`} so với T
                  {prevYM.month}
                </span>
              ) : (
                prevRoomSpend === 0 && (
                  <span className="rounded-full bg-slate-900/5 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                    {activeExpenses.length} hóa đơn
                  </span>
                )
              )}
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/60 pt-3.5">
              <div className="rounded-2xl bg-white/60 p-2.5">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  Phần của bạn
                </p>
                <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                  {formatVND(myShare)}
                </p>
              </div>
              <div className="rounded-2xl bg-white/60 p-2.5">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  Bạn đã ứng
                </p>
                <p className="mt-0.5 text-sm font-bold text-emerald-600 tabular-nums">
                  {formatVND(myPaid)}
                </p>
              </div>
              <div className="rounded-2xl bg-white/60 p-2.5">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  TB / ngày
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#007AFF] tabular-nums">
                  {formatVND(dailyAverage)}
                </p>
                <p className="text-[10px] text-slate-400">
                  {activeExpenses.length} hóa đơn
                </p>
              </div>
            </div>
          </section>

          {/* Interactive Category Breakdown */}
          <section className="glass-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Phân bổ theo nhóm chi tiêu
              </h2>
              <span className="text-[11px] text-slate-400">
                Chạm nhóm để xem
              </span>
            </div>

            <div className="space-y-2">
              {categoryStats.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedGroupId(cat.id)}
                  className="-mx-2 flex w-[calc(100%+16px)] flex-col rounded-2xl p-2 text-left transition-all duration-150 hover:bg-white/60 active:scale-[0.98]"
                >
                  <div className="mb-1.5 flex w-full items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${cat.bgClass} ${cat.colorClass}`}
                      >
                        <ExpenseGroupIcon groupId={cat.id} />
                      </span>
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800">
                          {cat.label}
                        </span>
                        <span className="ml-1 text-[11px] font-medium text-slate-400 tabular-nums">
                          · {cat.count} khoản
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 text-right tabular-nums">
                      <span className="font-bold text-slate-900">
                        {formatVND(cat.amount)}
                      </span>
                      <span className="text-[11px] font-medium text-slate-400">
                        ({cat.pct}%)
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/70">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${cat.barClass}`}
                      style={{ width: `${cat.pct}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Member Contribution & Consumption */}
          <section className="glass-card p-5">
            <h2 className="mb-3.5 flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Users className="h-4 w-4 text-[#007AFF]" />
              Đóng góp & Tiêu dùng thành viên
            </h2>

            <div className="space-y-3.5">
              {memberStats.rows.map(({ member, paid, used }) => {
                const barPct = Math.round((paid / memberStats.maxPaid) * 100);
                return (
                  <div
                    key={member.id}
                    className="rounded-2xl border border-white/80 bg-white/60 p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">
                        {member.display_name}
                        {member.id === currentMember.id ? " (Bạn)" : ""}
                        {member.left_at ? " (Đã rời)" : ""}
                      </span>
                      <span className="font-semibold text-emerald-600 tabular-nums">
                        Ứng {formatVND(paid)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full rounded-full bg-linear-to-r from-[#0A84FF] to-emerald-500 transition-all duration-300"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span>Thực tế tiêu dùng:</span>
                      <span className="font-semibold text-slate-700 tabular-nums">
                        {formatVND(used)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      <CategoryDetailSheet
        group={
          activeSelectedExpense || payContext ? null : selectedGroupStat
        }
        expenses={selectedGroupExpenses}
        members={members}
        currentMemberId={currentMember.id}
        monthLabel={activeMonthLabel}
        onClose={() => setSelectedGroupId(null)}
        onSelectExpense={openExpenseDetail}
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
