import { formatVND } from "@/lib/format";
import { ArrowLeftRight } from "lucide-react";

interface PendingSplitStatusProps {
  settlingCount: number;
  settlingAmount: number;
  unpaidCount: number;
  unpaidAmount: number;
  claimedCount?: number;
  claimedAmount?: number;
}

export function PendingSplitStatus({
  settlingCount,
  settlingAmount,
  unpaidCount,
  unpaidAmount,
  claimedCount = 0,
  claimedAmount = 0,
}: PendingSplitStatusProps) {
  return (
    <div
      aria-label="Trạng thái các khoản"
      className="mt-1.5 flex flex-wrap items-center gap-1.5"
    >
      {settlingCount > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2 py-1 text-[11px] font-semibold leading-none text-[#0066D6]">
          <ArrowLeftRight className="h-3 w-3" />
          {settlingCount} khoản bù trừ · {formatVND(settlingAmount)}
        </span>
      )}
      {unpaidCount > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium leading-none text-slate-600">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
          {unpaidCount} khoản chưa trả · {formatVND(unpaidAmount)}
        </span>
      )}
      {claimedCount > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/80 px-2 py-1 text-[11px] font-medium leading-none text-amber-800">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          {claimedCount} chờ duyệt · {formatVND(claimedAmount)}
        </span>
      )}
    </div>
  );
}
