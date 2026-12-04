"use client";

import { useRoomData } from "@/components/room-data-provider";
import {
  formatMonthLabelPadded,
  parseCycleYearMonth,
} from "@/lib/vietnam-time";
import { Calendar, Check, Loader2, X } from "lucide-react";

interface CycleSwitcherSheetProps {
  open: boolean;
  onClose: () => void;
}

export function CycleSwitcherSheet({ open, onClose }: CycleSwitcherSheetProps) {
  const {
    cycles,
    openCycle,
    selectedCycleId,
    cyclePendingSummaries,
    loadingCycle,
    selectCycle,
  } = useRoomData();

  if (!open) return null;

  async function handlePick(cycleId: string) {
    onClose();
    await selectCycle(cycleId);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="liquid-glass-sheet w-full max-w-md max-h-[82dvh] overflow-y-auto rounded-t-4xl px-5 pb-8 pt-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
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

        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Chọn kỳ chi tiêu
            </h2>
            <p className="text-xs text-slate-500">
              Xem lại sổ chợ, công nợ và thống kê của từng tháng
            </p>
          </div>
          {loadingCycle && (
            <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
          )}
        </div>

        <div className="space-y-2">
          {cycles.map((cycle) => {
            const isSelected = cycle.id === selectedCycleId;
            const isOpenCurrent = openCycle
              ? cycle.id === openCycle.id
              : cycle.status === "open";
            const parsedYM = parseCycleYearMonth(cycle.name, cycle.created_at);
            const label = formatMonthLabelPadded(parsedYM);
            const pendingCount =
              cyclePendingSummaries[cycle.id]?.roomPendingCount ?? 0;

            return (
              <button
                key={cycle.id}
                type="button"
                onClick={() => void handlePick(cycle.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98] ${
                  isSelected
                    ? "border-blue-500/30 bg-linear-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20"
                    : "border-slate-200/80 bg-white/80 text-slate-800 hover:bg-white"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    <Calendar className="h-4 w-4" />
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold tabular-nums">
                        {label}
                      </span>

                      {isOpenCurrent && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isSelected
                              ? "bg-white/20 text-white ring-1 ring-white/30"
                              : "bg-emerald-500/10 text-emerald-700 ring-1 ring-emerald-500/20"
                          }`}
                        >
                          Hiện tại
                        </span>
                      )}

                      {!isOpenCurrent && pendingCount > 0 && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                            isSelected
                              ? "bg-amber-300/25 text-amber-100 ring-amber-200/40"
                              : "bg-amber-500/15 text-amber-600 ring-amber-500/25"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isSelected ? "bg-amber-300" : "bg-amber-500"
                            }`}
                          />
                          <span>{pendingCount} chưa chốt</span>
                        </span>
                      )}
                    </div>

                    <p
                      className={`mt-0.5 text-[11px] ${
                        isSelected ? "text-blue-100" : "text-slate-400"
                      }`}
                    >
                      {isOpenCurrent
                        ? pendingCount > 0
                          ? `Kỳ đang mở • ${pendingCount} khoản chưa chốt`
                          : "Kỳ đang mở • Tự động ghi chi tiêu mới"
                        : pendingCount > 0
                          ? `Kỳ cũ • Vẫn có thể thanh toán & xác nhận nợ tồn`
                          : "Kỳ cũ • Đã chốt xong toàn bộ"}
                    </p>
                  </div>
                </div>

                {isSelected && (
                  <Check
                    className="h-4 w-4 shrink-0 text-white"
                    strokeWidth={2.5}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
