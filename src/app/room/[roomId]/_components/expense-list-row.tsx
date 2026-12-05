"use client";

import { formatVNTime } from "@/lib/date";
import { getExpensePersonalImpact } from "@/lib/finance";
import { formatMemberName, formatVND } from "@/lib/format";
import type { ExpenseItem, RoomMember } from "@/types";
import { ChevronRight, Clock } from "lucide-react";

function getSplitTag(
  expense: ExpenseItem,
  memberMap: Map<string, RoomMember>,
  totalMembers: number,
): string {
  const splits = expense.splits;
  if (splits.length === 0) return "Chưa chia";

  const firstAmount = splits[0]?.amount ?? 0;
  const isEqual = splits.every((s) => Math.abs(s.amount - firstAmount) <= 1);

  if (isEqual && splits.length >= 3 && splits.length === totalMembers) {
    return `Chia đều ${splits.length} người`;
  }

  const names = splits
    .map((s) => memberMap.get(s.member_id)?.display_name ?? "Thành viên")
    .slice(0, 3);

  if (splits.length > 3) {
    return `${names.slice(0, 2).join(", ")} +${splits.length - 2}`;
  }

  return names.join(", ");
}

interface ExpenseListRowProps {
  expense: ExpenseItem;
  memberMap: Map<string, RoomMember>;
  totalMembers: number;
  currentMemberId: string;
  onSelect: (expense: ExpenseItem) => void;
}

/**
 * Personal-First Daily Ledger row displaying settlement progress, payer/split tag,
 * Vietnam HH:mm time, and the user's net financial impact on the right axis.
 */
export function ExpenseListRow({
  expense,
  memberMap,
  totalMembers,
  currentMemberId,
  onSelect,
}: ExpenseListRowProps) {
  const payer = memberMap.get(expense.paid_by);
  const splitTag = getSplitTag(expense, memberMap, totalMembers);
  const {
    isPayer,
    mySplit,
    totalSplitsCount,
    paidCount,
    isAllSettled,
    remainingToCollect,
    claimedCount,
    isMyUnpaid,
    isMyClaimed,
  } = getExpensePersonalImpact(expense, currentMemberId);

  const timeHHmm = formatVNTime(expense.spent_at || expense.created_at);

  const rowAccentClass = isMyUnpaid
    ? "bg-rose-500/[0.02]"
    : isPayer && claimedCount > 0
      ? "bg-amber-500/[0.02]"
      : isAllSettled
        ? "bg-slate-50/45"
        : "";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(expense)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          onSelect(expense);
        }
      }}
      className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-900/2.5 active:bg-slate-900/4 ${rowAccentClass}`}
    >
      <div className="min-w-0 flex-1 space-y-1">
        {/* Row 1: Title + progress pill + payer pending approve pill */}
        <div className="flex min-w-0 items-center gap-1.5">
          <p
            className={`truncate text-[15px] font-semibold ${
              isAllSettled ? "text-slate-600" : "text-slate-900"
            }`}
          >
            {expense.title}
          </p>
          {isAllSettled ? (
            <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-500/20">
              ✓ Đã xong
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 ring-1 ring-sky-500/20 tabular-nums">
              Đã trả {paidCount}/{totalSplitsCount}
            </span>
          )}
          {isPayer && claimedCount > 0 && (
            <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-500/20 tabular-nums">
              {claimedCount} chờ duyệt
            </span>
          )}
        </div>

        {/* Row 2: Payer • split tag pill */}
        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs text-slate-500">
          <span className="shrink-0">
            <strong
              className={
                isPayer
                  ? "font-semibold text-sky-600"
                  : "font-medium text-slate-700"
              }
            >
              {formatMemberName(payer, currentMemberId)}
            </strong>{" "}
            trả
          </span>
          <span className="shrink-0">•</span>
          <span className="min-w-0 truncate rounded-lg bg-slate-100/90 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/80">
            {splitTag}
          </span>
        </div>

        {/* Row 3: Short time HH:mm */}
        {timeHHmm && (
          <div className="flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
            <Clock className="h-3 w-3 shrink-0" />
            <span>{timeHHmm}</span>
          </div>
        )}
      </div>

      {/* Right Column: Personal-First 2-line impact + ChevronRight */}
      <div className="flex shrink-0 items-center gap-2.5 text-right">
        {isMyUnpaid && mySplit ? (
          <div>
            <p className="text-[15px] font-bold text-rose-600 tabular-nums">
              -{formatVND(mySplit.amount)}
            </p>
            <p className="text-[11px] font-medium text-slate-400 tabular-nums">
              Tổng {formatVND(expense.total_amount)}
            </p>
          </div>
        ) : isMyClaimed && mySplit ? (
          <div>
            <p className="text-[15px] font-bold text-amber-600 tabular-nums">
              -{formatVND(mySplit.amount)}
            </p>
            <p className="text-[11px] font-medium text-amber-600/80 tabular-nums">
              Chờ duyệt • {formatVND(expense.total_amount)}
            </p>
          </div>
        ) : isPayer && remainingToCollect > 0 ? (
          <div>
            <p className="text-[15px] font-bold text-teal-600 tabular-nums">
              +{formatVND(remainingToCollect)}
            </p>
            <p className="text-[11px] font-medium text-slate-400 tabular-nums">
              Ứng {formatVND(expense.total_amount)}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-[15px] font-semibold text-slate-400 tabular-nums">
              {formatVND(expense.total_amount)}
            </p>
            {!isPayer && mySplit?.status === "confirmed" ? (
              <p className="text-[11px] font-medium text-emerald-600/80 tabular-nums">
                Đã trả {formatVND(mySplit.amount)}
              </p>
            ) : isPayer ? (
              <p className="text-[11px] font-medium text-emerald-600/80">
                Đã thu đủ
              </p>
            ) : (
              <p className="text-[11px] text-slate-400">Không chia bạn</p>
            )}
          </div>
        )}

        <ChevronRight className="h-4 w-4 text-slate-300" />
      </div>
    </div>
  );
}
