"use client";

import { useRoomData } from "@/components/room-data-provider";
import { Wifi, WifiOff } from "lucide-react";

/**
 * Displays a compact status banner below RoomTopHeader when the browser goes offline,
 * and shows a 2-second confirmation toast when connectivity recovers.
 */
export function OfflineBanner() {
  const { isOnline, justReconnected } = useRoomData();

  if (isOnline && !justReconnected) return null;

  return (
    <div className="px-4 pb-2">
      {!isOnline ? (
        <div
          role="status"
          className="bg-amber-500/15 text-amber-900 ring-1 ring-amber-500/30 rounded-2xl px-3.5 py-2 text-xs font-medium flex items-center gap-2"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>Đang ngoại tuyến • Chỉ xem được dữ liệu gần nhất</span>
        </div>
      ) : (
        <div
          role="status"
          className="bg-emerald-500/15 text-emerald-800 ring-1 ring-emerald-500/30 rounded-2xl px-3.5 py-2 text-xs font-medium flex items-center gap-2"
        >
          <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span>Đã kết nối lại mạng</span>
        </div>
      )}
    </div>
  );
}
