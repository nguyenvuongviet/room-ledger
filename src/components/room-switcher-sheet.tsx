"use client";

import { useRouter } from "next/navigation";
import { useRoomData } from "@/components/room-data-provider";
import { Check, Plus, KeyRound, Home, X } from "lucide-react";

interface RoomSwitcherSheetProps {
  open: boolean;
  onClose: () => void;
}

export function RoomSwitcherSheet({ open, onClose }: RoomSwitcherSheetProps) {
  const router = useRouter();
  const { room, myRooms } = useRoomData();

  if (!open) return null;

  function handleSelectRoom(targetRoomId: string) {
    onClose();
    if (targetRoomId !== room.id) {
      router.push(`/room/${targetRoomId}`);
    }
  }

  function handleNavigateOnboarding(tab: "create" | "join") {
    onClose();
    router.push(`/onboarding?tab=${tab}`);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-[32px] border-t border-white bg-white/92 px-5 pb-8 pt-3.5 shadow-[0_-16px_48px_rgba(15,23,42,0.16)] backdrop-blur-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Grabber */}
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

        <div className="mb-4 text-center">
          <h2 className="text-base font-bold text-slate-900">
            Chuyển phòng trọ
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Bạn đang tham gia {myRooms.length} phòng
          </p>
        </div>

        {/* Rooms List */}
        <div className="space-y-2">
          {myRooms.map((item) => {
            const isCurrent = item.id === room.id;
            const roleLabel =
              item.role === "owner" ? "Chủ phòng" : "Thành viên";

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectRoom(item.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all duration-200 active:scale-[0.98] ${
                  isCurrent
                    ? "border-[#007AFF]/40 bg-sky-500/10"
                    : "border-slate-200/70 bg-slate-100/75 hover:bg-white"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                      isCurrent
                        ? "bg-[#007AFF] text-white shadow-sm shadow-blue-500/25"
                        : "bg-white text-slate-600"
                    }`}
                  >
                    <Home className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {item.name}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-600">
                        {item.invite_code}
                      </span>
                      <span>•</span>
                      <span>{roleLabel}</span>
                    </p>
                  </div>
                </div>

                {isCurrent && (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#007AFF]/15 text-[#007AFF]">
                    <Check className="h-4 w-4 stroke-[2.5]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Bottom Actions */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-slate-200/70 pt-4">
          <button
            type="button"
            onClick={() => handleNavigateOnboarding("create")}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#007AFF] px-3 py-3 text-xs font-semibold text-white shadow-md shadow-blue-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo phòng mới</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigateOnboarding("join")}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-100/80 px-3 py-3 text-xs font-semibold text-slate-700 transition-all duration-200 hover:bg-white active:scale-[0.97]"
          >
            <KeyRound className="h-4 w-4 text-[#007AFF]" />
            <span>Vào phòng bằng mã</span>
          </button>
        </div>
      </div>
    </div>
  );
}
