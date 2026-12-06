"use client";

import { useRoomData } from "@/components/room-data-provider";
import { clearLastRoomCookie } from "@/lib/cookies";
import { formatVND } from "@/lib/format";
import {
  RPC_TIMEOUT_MESSAGE,
  isRpcTimeoutError,
  withRpcTimeout,
} from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { leaveRoomById } from "@/lib/supabase/room-service";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

interface LeaveRoomModalProps {
  open: boolean;
  roomId: string;
  roomName: string;
  inviteCode: string;
  unsettledToPay: number;
  unsettledToCollect: number;
  onLeftSuccess: () => void;
  onClose: () => void;
}

export function LeaveRoomModal({
  open,
  roomId,
  roomName,
  inviteCode,
  unsettledToPay,
  unsettledToCollect,
  onLeftSuccess,
  onClose,
}: LeaveRoomModalProps) {
  const router = useRouter();
  const { isOnline, refreshRoomData } = useRoomData();
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  if (!open) return null;

  const hasUnsettled = unsettledToPay > 0 || unsettledToCollect > 0;

  async function handleLeaveRoom() {
    if (inFlightRef.current || leaving) return;
    if (!isOnline) {
      setLeaveError("Đang ngoại tuyến — cần có mạng để rời phòng.");
      return;
    }
    inFlightRef.current = true;
    setLeaveError(null);
    setLeaving(true);
    try {
      const supabase = createClient();
      const { error } = await withRpcTimeout(leaveRoomById(supabase, roomId));

      if (error) {
        setLeaveError(error);
        return;
      }

      onLeftSuccess();
      clearLastRoomCookie();
      router.push("/");
      router.refresh();
    } catch (err) {
      if (isRpcTimeoutError(err)) {
        setLeaveError(RPC_TIMEOUT_MESSAGE);
        void refreshRoomData();
      } else {
        setLeaveError("Có lỗi kết nối xảy ra.");
      }
    } finally {
      inFlightRef.current = false;
      setLeaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="liquid-glass-sheet w-full max-w-md rounded-t-4xl p-5 sm:rounded-4xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Xác nhận rời phòng
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 hover:bg-slate-900/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hasUnsettled ? (
          <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-orange-200 bg-orange-50/90 p-3.5 text-xs text-orange-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
            <div>
              <p className="font-semibold">
                Bạn vẫn còn khoản chưa quyết toán trong phòng
                {unsettledToPay > 0
                  ? ` (cần trả ${formatVND(unsettledToPay)})`
                  : ""}
                {unsettledToCollect > 0
                  ? ` (chờ thu ${formatVND(unsettledToCollect)})`
                  : ""}
                .
              </p>
              <p className="mt-1 text-orange-700">
                Bạn vẫn có thể rời phòng, lịch sử chi tiêu cũ vẫn được giữ lại
                cho phòng.
              </p>
            </div>
          </div>
        ) : (
          <p className="mb-4 text-sm text-slate-600">
            Bạn có chắc muốn rời khỏi <strong>{roomName}</strong>? Bạn có thể
            dùng mã mời <strong>{inviteCode}</strong> để quay lại bất cứ lúc
            nào.
          </p>
        )}

        {leaveError && (
          <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-600">
            {leaveError}
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-600 transition-all active:scale-[0.97]"
          >
            Ở lại
          </button>
          <button
            type="button"
            disabled={leaving || !isOnline}
            onClick={handleLeaveRoom}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-rose-600 py-3 text-sm font-semibold text-white shadow-md shadow-rose-600/20 transition-all hover:bg-rose-700 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {leaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang rời...
              </>
            ) : (
              "Xác nhận rời phòng"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
