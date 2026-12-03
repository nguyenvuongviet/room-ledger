"use client";

import { useRoomData } from "@/components/room-data-provider";
import { LeaveRoomModal } from "@/components/room/settings/leave-room-modal";
import { ProfileSettingsForm } from "@/components/room/settings/profile-settings-form";
import { PushSettingsCard } from "@/components/room/settings/push-settings-card";
import { RoomInviteCard } from "@/components/room/settings/room-invite-card";
import { RoomMembersCard } from "@/components/room/settings/room-members-card";
import { RoomSwitcherSheet } from "@/components/room-switcher-sheet";
import { computeSettleOverview } from "@/lib/settlement";
import { signOutAndRedirect } from "@/lib/supabase/room-service";
import { ArrowLeftRight, ChevronRight, DoorOpen, LogOut } from "lucide-react";
import { useMemo, useState } from "react";

export function RoomSettingsView() {
  const { room, myRooms, currentMember, expenses, notifyRoomUpdated } =
    useRoomData();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const { totalToPay, totalToCollect } = useMemo(
    () => computeSettleOverview(expenses, currentMember.id),
    [expenses, currentMember.id],
  );

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await signOutAndRedirect();
  }

  return (
    <div className="space-y-5 px-4 pt-5 pb-4">
      <header>
        <h1 className="text-lg font-bold tracking-tight text-slate-900">
          Cài đặt phòng
        </h1>
        <p className="text-xs text-slate-500">
          Quản lý mã mời, tài khoản nhận tiền & chế độ tạm vắng
        </p>
      </header>

      <RoomInviteCard />

      <RoomMembersCard />

      <ProfileSettingsForm />

      <PushSettingsCard />

      {/* Multi-Room Switcher Card */}
      <button
        type="button"
        onClick={() => setSwitcherOpen(true)}
        className="glass-card flex w-full items-center justify-between gap-3 p-4 text-left transition-all duration-200 hover:bg-white/80 active:scale-[0.98]"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#007AFF]/12 text-[#007AFF]">
            <ArrowLeftRight className="h-4.5 w-4.5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">
              Chuyển phòng / Tham gia phòng khác
            </p>
            <p className="text-xs text-slate-500">
              Đang ở {myRooms.length} phòng
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {/* Account Actions */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => setLeaveModalOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-600 transition-all duration-200 hover:bg-rose-100 active:scale-[0.97]"
        >
          <DoorOpen className="h-4 w-4" />
          Rời phòng này
        </button>

        <button
          type="button"
          disabled={loggingOut}
          onClick={handleLogout}
          className="glass-card flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-700 transition-all duration-200 hover:bg-white active:scale-[0.97] disabled:opacity-60"
        >
          <LogOut className="h-4 w-4" />
          {loggingOut ? "Đang đăng xuất..." : "Đăng xuất"}
        </button>
      </div>

      <RoomSwitcherSheet
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
      />

      <LeaveRoomModal
        open={leaveModalOpen}
        roomId={room.id}
        roomName={room.name}
        inviteCode={room.invite_code}
        unsettledToPay={totalToPay}
        unsettledToCollect={totalToCollect}
        onLeftSuccess={() => notifyRoomUpdated("room_or_member_updated")}
        onClose={() => setLeaveModalOpen(false)}
      />
    </div>
  );
}
