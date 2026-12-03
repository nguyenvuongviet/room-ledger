"use client";

import { useRoomData } from "@/components/room-data-provider";
import { useIsClient } from "@/hooks";
import { formatCompactVND, formatVND } from "@/lib/format";
import {
  computeMonthlyStats,
  getMonthKey,
  groupExpensesByMonth,
  shiftMonth,
  type ExpenseCategoryKey,
} from "@/lib/settlement";
import type { YearMonth } from "@/types";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Package,
  Plus,
  ShoppingBag,
  ShoppingBasket,
  TrendingDown,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

function CategoryIcon({ category }: { category: ExpenseCategoryKey }) {
  if (category === "food") return <ShoppingBasket className="h-4 w-4" />;
  if (category === "utilities") return <Zap className="h-4 w-4" />;
  if (category === "supermarket") return <ShoppingBag className="h-4 w-4" />;
  return <Package className="h-4 w-4" />;
}

export function StatsView() {
  const isClient = useIsClient();
  const { room, members, currentMember, expenses } = useRoomData();
  const [selected, setSelected] = useState<YearMonth | null>(null);

  const nowInfo = useMemo(() => {
    if (!isClient) return null;
    const now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
    };
  }, [isClient]);

  const currentYM: YearMonth = useMemo(
    () =>
      nowInfo
        ? { year: nowInfo.year, month: nowInfo.month }
        : { year: 2026, month: 12 },
    [nowInfo],
  );
  const activeYM: YearMonth = selected ?? currentYM;

  const isCurrentMonth =
    activeYM.year === currentYM.year && activeYM.month === currentYM.month;

  const expensesByMonth = useMemo(
    () => groupExpensesByMonth(expenses),
    [expenses],
  );

  const activeExpenses = useMemo(
    () => expensesByMonth.get(getMonthKey(activeYM)) ?? [],
    [expensesByMonth, activeYM],
  );

  const prevYM = useMemo(() => shiftMonth(activeYM, -1), [activeYM]);
  const prevExpenses = useMemo(
    () => expensesByMonth.get(getMonthKey(prevYM)) ?? [],
    [expensesByMonth, prevYM],
  );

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
        prevExpenses,
        members,
        currentMemberId: currentMember.id,
        activeYM,
        isCurrentMonth,
        currentDay: nowInfo?.day,
      }),
    [
      activeExpenses,
      prevExpenses,
      members,
      currentMember.id,
      activeYM,
      isCurrentMonth,
      nowInfo?.day,
    ],
  );

  const sixMonthsTrend = useMemo(() => {
    const bars: Array<{ ym: YearMonth; key: string; total: number }> = [];
    for (let offset = -5; offset <= 0; offset++) {
      const ym = shiftMonth(currentYM, offset);
      const key = getMonthKey(ym);
      const list = expensesByMonth.get(key) ?? [];
      const total = list.reduce((acc, e) => acc + e.total_amount, 0);
      bars.push({ ym, key, total });
    }
    const maxVal = Math.max(...bars.map((b) => b.total), 1);
    return { bars, maxVal };
  }, [currentYM, expensesByMonth]);

  return (
    <div className="space-y-4 px-4 pt-5 pb-4">
      {/* Header & Month Switcher */}
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            Thống kê chi tiêu
          </h1>
          <p className="text-xs text-slate-500">{room.name}</p>
        </div>

        <div className="liquid-glass-pill flex items-center gap-1 rounded-full p-1">
          <button
            type="button"
            onClick={() => setSelected(shiftMonth(activeYM, -1))}
            aria-label="Tháng trước"
            className="flex h-7 w-7 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-white active:scale-[0.95]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-23 text-center text-xs font-bold text-slate-800 tabular-nums">
            Tháng {activeYM.month}/{activeYM.year}
          </span>
          <button
            type="button"
            disabled={isCurrentMonth}
            onClick={() => setSelected(shiftMonth(activeYM, 1))}
            aria-label="Tháng sau"
            className="flex h-7 w-7 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-white active:scale-[0.95] disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </header>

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
                onClick={() => setSelected(bar.ym)}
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
            {!isCurrentMonth && (
              <button
                type="button"
                onClick={() => setSelected(currentYM)}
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

          {/* Category Breakdown */}
          <section className="glass-card p-5">
            <h2 className="mb-3.5 text-sm font-bold text-slate-900">
              Phân bổ theo nhóm chi tiêu
            </h2>
            <div className="space-y-3.5">
              {categoryStats.map((cat) => (
                <div key={cat.key}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-xl ${cat.bgClass} ${cat.colorClass}`}
                      >
                        <CategoryIcon category={cat.key} />
                      </span>
                      <span className="font-semibold text-slate-800">
                        {cat.label}
                      </span>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className="font-bold text-slate-900">
                        {formatVND(cat.amount)}
                      </span>
                      <span className="ml-1.5 text-[11px] font-medium text-slate-400">
                        ({cat.pct}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/70">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${cat.barClass}`}
                      style={{ width: `${cat.pct}%` }}
                    />
                  </div>
                </div>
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
    </div>
  );
}
