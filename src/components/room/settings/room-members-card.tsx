"use client";

import { useRoomData } from "@/components/room-data-provider";
import { getBankByBinOrCode } from "@/lib/banks";
import { AlertCircle, CheckCircle2, ChevronDown, Users } from "lucide-react";
import { useState } from "react";

export function RoomMembersCard() {
  const { activeMembers, currentMember } = useRoomData();
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <section className="glass-card p-4">
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls="room-members-list"
        onClick={() => setIsExpanded((expanded) => !expanded)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <Users className="h-4 w-4 text-[#007AFF]" />
          Thành viên trong phòng ({activeMembers.length})
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
            isExpanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {isExpanded && (
        <div id="room-members-list" className="mt-3 divide-y divide-slate-100">
          {activeMembers.map((m) => {
            const hasBank = Boolean(m.bank_bin && m.bank_account_no);
            const bank = getBankByBinOrCode(m.bank_bin);
            return (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {m.display_name}
                      {m.id === currentMember.id ? " (Bạn)" : ""}
                    </p>
                    {m.role === "owner" && (
                      <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0066D6]">
                        Trưởng phòng
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {m.is_away ? (
                      <span className="font-medium text-orange-500">
                        Đang vắng
                        {m.away_until
                          ? ` (đến ${m.away_until.slice(0, 10)})`
                          : ""}
                      </span>
                    ) : (
                      <span className="text-emerald-600">Đang ở</span>
                    )}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  {hasBank ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" />
                      {bank?.shortName ?? "Đã cài STK"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                      <AlertCircle className="h-3 w-3" />
                      Chưa cài STK
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
