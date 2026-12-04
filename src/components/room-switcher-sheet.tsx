"use client";

import { useRoomData } from "@/components/room-data-provider";
import { Check, Home, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";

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

  function handleNavigateOnboarding() {
    onClose();
    router.push("/onboarding");
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="liquid-glass-sheet w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-4xl px-5 pb-8 pt-3.5"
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
              item.role === "admin" || item.role === "owner"
                ? "Trưởng phòng"
                : "Thành viên";

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectRoom(item.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all duration-200 active:scale-[0.98] ${
                  isCurrent
                    ? "border-blue-500/35 bg-blue-50/90 shadow-xs"
                    : "border-slate-200/70 bg-slate-100/75 hover:bg-white"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                      isCurrent
                        ? "bg-linear-to-r from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-600/25"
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
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600/15 text-blue-600">
                    <Check className="h-4 w-4 stroke-[2.5]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Bottom Action */}
        <div className="mt-5 border-t border-slate-200/70 pt-4">
          <button
            type="button"
            onClick={handleNavigateOnboarding}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-linear-to-r from-blue-600 to-indigo-600 px-4 py-3 text-xs font-semibold text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/20 transition-all duration-200 hover:from-blue-700 hover:to-indigo-700 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo hoặc tham gia phòng mới</span>
          </button>
        </div>
      </div>
    </div>
  );
}
