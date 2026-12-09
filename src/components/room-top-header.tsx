"use client";

import { useMusic } from "@/components/music-provider";
import { useRoomData } from "@/components/room-data-provider";
import { RoomSwitcherSheet } from "@/components/room-switcher-sheet";
import { CycleSwitcherSheet } from "@/components/room/cycle-switcher-sheet";
import { useIsClient } from "@/hooks";
import { Calendar, ChevronDown, Disc3, Loader2, Music2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";

/**
 * Persistent top room + billing-cycle switcher header shared across all 4 room tabs.
 */
export function RoomTopHeader() {
  const pathname = usePathname();
  const isSettingsPage = pathname.endsWith("/settings");

  const {
    room,
    myRooms,
    members,
    openCycle,
    selectedCycleLabel,
    isViewingPastCycle,
    cyclePendingSummaries,
    loadingCycle,
  } = useRoomData();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [cycleSwitcherOpen, setCycleSwitcherOpen] = useState(false);
  const { isEnabled: isMusicEnabled, toggleMusic } = useMusic();
  const isClient = useIsClient();

  const activeMemberCount = useMemo(
    () => members.filter((m) => !m.left_at).length,
    [members],
  );

  const hasPastPendingDot = useMemo(
    () =>
      Object.entries(cyclePendingSummaries).some(
        ([cycleId, summary]) =>
          (!openCycle || cycleId !== openCycle.id) &&
          summary.roomPendingCount > 0,
      ),
    [cyclePendingSummaries, openCycle],
  );

  return (
    <>
      <header className="relative z-40 flex items-center justify-between gap-2 px-4 pt-5 pb-2">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setSwitcherOpen(true)}
            className="group inline-flex max-w-full items-center gap-1.5 rounded-xl py-0.5 text-left transition-all duration-150 active:scale-[0.97]"
          >
            <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
              {room.name}
            </h1>
            {myRooms.length > 1 && (
              <span className="shrink-0 rounded-full bg-slate-900/6 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-900/10 tabular-nums">
                {myRooms.length}
              </span>
            )}
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:text-blue-600" />
          </button>
          <p className="text-xs text-slate-500">
            {activeMemberCount} thành viên • Sổ trọ trực tuyến
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!isSettingsPage && (
            <button
              type="button"
              onClick={() => setCycleSwitcherOpen(true)}
              className={`liquid-glass-pill inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 hover:bg-white active:scale-[0.97] ${
                isViewingPastCycle
                  ? "bg-amber-50/90 text-amber-800 ring-1 ring-amber-200/80"
                  : "text-sky-600"
              }`}
            >
              {loadingCycle ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Calendar className="h-3.5 w-3.5" />
              )}
              <span className="tabular-nums">{selectedCycleLabel}</span>
              {hasPastPendingDot && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-amber-500"
                  title="Có kỳ cũ chưa chốt hết"
                />
              )}
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </button>
          )}
        </div>

        {/* Keep the server and first client render identical before showing the music toggle. */}
        {isClient ? (
          <button
            type="button"
            onClick={toggleMusic}
            aria-label={isMusicEnabled ? "Tắt nhạc nền" : "Bật nhạc nền"}
            title={isMusicEnabled ? "Tắt nhạc nền" : "Bật nhạc nền"}
            aria-pressed={isMusicEnabled}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200 active:scale-90 ${
              isMusicEnabled
                ? "bg-linear-to-tr from-blue-600 to-sky-500 text-white shadow-md shadow-blue-500/30 ring-2 ring-blue-400/40"
                : "bg-white/90 text-slate-400 ring-1 ring-slate-200/80 hover:text-slate-600"
            }`}
          >
            {isMusicEnabled ? (
              <>
                <span className="pointer-events-none absolute inset-0 animate-[ping_2.8s_cubic-bezier(0,0,0.2,1)_infinite] rounded-full bg-sky-400/25" />

                <Disc3
                  strokeWidth={2.2}
                  className="relative h-6 w-6 animate-[spin_5s_linear_infinite]"
                />

                <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-blue-600 shadow-sm ring-1 ring-blue-100">
                  <Music2 strokeWidth={2.6} className="h-2.5 w-2.5" />
                </span>
              </>
            ) : (
              <span className="relative inline-flex items-center justify-center">
                <Disc3 strokeWidth={2} className="h-6 w-6 opacity-55" />
                <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-slate-100 text-slate-400 ring-1 ring-slate-200">
                  <Music2 strokeWidth={2.5} className="h-2.5 w-2.5" />
                </span>
                <span className="absolute h-[1.8px] w-5 -rotate-45 rounded-full bg-slate-400" />
              </span>
            )}
          </button>
        ) : (
          <span aria-hidden="true" className="h-10 w-10 shrink-0" />
        )}
      </header>

      <RoomSwitcherSheet
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
      />

      {!isSettingsPage && (
        <CycleSwitcherSheet
          open={cycleSwitcherOpen}
          onClose={() => setCycleSwitcherOpen(false)}
        />
      )}
    </>
  );
}
