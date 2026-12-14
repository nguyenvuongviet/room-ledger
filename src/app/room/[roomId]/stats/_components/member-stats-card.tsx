"use client";

import { formatMemberName, formatVND } from "@/lib/format";
import type { RoomMember } from "@/types";
import { Users } from "lucide-react";

interface MemberStatRow {
  member: RoomMember;
  paid: number;
  used: number;
}

interface MemberStatsCardProps {
  rows: MemberStatRow[];
  maxPaid: number;
  currentMemberId: string;
  onSelectMember: (member: RoomMember) => void;
}

/**
 * Per-member advance paid vs actual shared consumption breakdown card.
 */
export function MemberStatsCard({
  rows,
  maxPaid,
  currentMemberId,
  onSelectMember,
}: MemberStatsCardProps) {
  return (
    <section className="glass-card p-5">
      <h2 className="mb-3.5 flex items-center gap-1.5 text-sm font-bold text-slate-900">
        <Users className="h-4 w-4 text-[#007AFF]" />
        Đóng góp & Tiêu dùng thành viên
      </h2>

      <div className="space-y-3.5">
        {rows.map(({ member, paid, used }) => {
          const barPct = Math.round((paid / maxPaid) * 100);
          return (
            <button
              key={member.id}
              type="button"
              onClick={() => onSelectMember(member)}
              aria-label={`Xem các khoản chi có ${formatMemberName(member, currentMemberId)}, gồm khoản đã ứng và khoản được chia`}
              className="w-full rounded-2xl border border-white/80 bg-white/60 p-3 text-left transition-colors hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99]"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">
                  {formatMemberName(member, currentMemberId)}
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
            </button>
          );
        })}
      </div>
    </section>
  );
}
