"use client";

import { useRoomData } from "@/components/room-data-provider";
import { AwayModeCard } from "@/components/room/settings/away-mode-card";
import { LeaveRoomModal } from "@/components/room/settings/leave-room-modal";
import { ProfileSettingsForm } from "@/components/room/settings/profile-settings-form";
import { PushSettingsCard } from "@/components/room/settings/push-settings-card";
import { RoomInviteCard } from "@/components/room/settings/room-invite-card";
import { RoomMembersCard } from "@/components/room/settings/room-members-card";
import { computeSettleOverview } from "@/lib/finance";
import { signOutAndRedirect } from "@/lib/supabase/room-service";
import { DoorOpen, LogOut } from "lucide-react";
import { useMemo, useState } from "react";

export function RoomSettingsView() {
  const { room, currentMember, expenses, isOnline, notifyRoomUpdated } =
    useRoomData();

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
    <div className="space-y-4 px-4 pt-2 pb-4">
      <RoomInviteCard />

      <RoomMembersCard />

      <ProfileSettingsForm />

      <AwayModeCard />

      <PushSettingsCard />

      {/* Account Actions */}
      <div className="space-y-2.5">
        <button
          type="button"
          disabled={!isOnline}
          onClick={() => setLeaveModalOpen(true)}
          title={!isOnline ? "Cần có mạng để rời phòng" : undefined}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-600 transition-all duration-200 hover:bg-rose-100 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <DoorOpen className="h-4 w-4" />
          {isOnline ? "Rời phòng này" : "Rời phòng này (cần có mạng)"}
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
