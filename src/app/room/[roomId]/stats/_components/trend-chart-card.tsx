"use client";

import { formatCompactVND } from "@/lib/format";
import type { YearMonth } from "@/types";

export interface TrendBarItem {
  ym: YearMonth;
  key: string;
  total: number;
}

interface TrendChartCardProps {
  bars: TrendBarItem[];
  maxVal: number;
  activeYM: YearMonth;
  onSelectBar: (ym: YearMonth) => void;
}

/**
 * Interactive 6-month spending trend bar chart.
 */
export function TrendChartCard({
  bars,
  maxVal,
  activeYM,
  onSelectBar,
}: TrendChartCardProps) {
  return (
    <section className="glass-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Xu hướng 6 tháng gần nhất
        </h2>
        <span className="text-[11px] text-slate-400">Chạm cột để xem</span>
      </div>

      <div className="grid grid-cols-6 items-end gap-2 pt-2">
        {bars.map((bar) => {
          const isSelectedBar =
            bar.ym.year === activeYM.year && bar.ym.month === activeYM.month;
          const heightPct =
            bar.total > 0
              ? Math.max(Math.round((bar.total / maxVal) * 100), 12)
              : 6;

          return (
            <button
              key={bar.key}
              type="button"
              onClick={() => onSelectBar(bar.ym)}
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
  );
}
