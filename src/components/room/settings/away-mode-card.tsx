"use client";

import { useRoomData } from "@/components/room-data-provider";
import { DatePicker } from "@/components/ui/date-picker";
import {
  RPC_TIMEOUT_MESSAGE,
  isRpcTimeoutError,
  withRpcTimeout,
} from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { updateMemberProfile } from "@/lib/supabase/room-service";
import { PlaneTakeoff } from "lucide-react";
import { useRef, useState } from "react";

export function AwayModeCard() {
  const {
    currentMember,
    isOnline,
    notifyRoomUpdated,
    optimisticUpdateMember,
    refreshRoomData,
  } = useRoomData();

  return (
    <AwayModeEditor
      key={`${currentMember.id}:${currentMember.is_away}:${currentMember.away_until ?? ""}`}
      member={currentMember}
      isOnline={isOnline}
      notifyRoomUpdated={notifyRoomUpdated}
      optimisticUpdateMember={optimisticUpdateMember}
      refreshRoomData={refreshRoomData}
    />
  );
}

function AwayModeEditor({
  member,
  isOnline,
  notifyRoomUpdated,
  optimisticUpdateMember,
  refreshRoomData,
}: {
  member: ReturnType<typeof useRoomData>["currentMember"];
  isOnline: boolean;
  notifyRoomUpdated: ReturnType<typeof useRoomData>["notifyRoomUpdated"];
  optimisticUpdateMember: ReturnType<
    typeof useRoomData
  >["optimisticUpdateMember"];
  refreshRoomData: ReturnType<typeof useRoomData>["refreshRoomData"];
}) {
  const [isAway, setIsAway] = useState(member.is_away);
  const [awayUntil, setAwayUntil] = useState(
    member.away_until?.slice(0, 10) ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  async function saveAwaySettings(
    nextIsAway: boolean,
    nextAwayUntil: string | null,
  ) {
    if (inFlightRef.current || saving) return;
    if (!isOnline) {
      setError("Đang ngoại tuyến — cần có mạng để lưu thay đổi.");
      return;
    }

    inFlightRef.current = true;
    setSaving(true);
    setError(null);
    setNotice(null);
    setIsAway(nextIsAway);
    setAwayUntil(nextIsAway ? (nextAwayUntil ?? "") : "");
    const patch = {
      display_name: member.display_name,
      bank_bin: member.bank_bin,
      bank_account_no: member.bank_account_no,
      bank_account_name: member.bank_account_name,
      is_away: nextIsAway,
      away_until: nextIsAway ? nextAwayUntil : null,
    };

    try {
      const { error: saveError } = await withRpcTimeout(
        updateMemberProfile(createClient(), member.id, patch),
      );
      if (saveError) {
        setIsAway(member.is_away);
        setAwayUntil(member.away_until?.slice(0, 10) ?? "");
        setError(saveError);
        return;
      }
      optimisticUpdateMember(patch);
      notifyRoomUpdated("room_or_member_updated");
      setIsAway(nextIsAway);
      setAwayUntil(nextIsAway ? (nextAwayUntil ?? "") : "");
      setNotice(
        nextIsAway ? "Đã bật chế độ tạm vắng." : "Đã tắt chế độ tạm vắng.",
      );
    } catch (err) {
      setIsAway(member.is_away);
      setAwayUntil(member.away_until?.slice(0, 10) ?? "");
      if (isRpcTimeoutError(err)) {
        setError(RPC_TIMEOUT_MESSAGE);
        void refreshRoomData();
      } else {
        setError("Có lỗi kết nối xảy ra.");
      }
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="glass-card space-y-4 p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
          <PlaneTakeoff className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-slate-900">Chế độ tạm vắng</h2>
          <p className="mt-0.5 text-xs leading-5 text-slate-500">
            {isAway
              ? "Tên bạn được bỏ khỏi danh sách người chia khoản chi mới."
              : "Tạm ẩn tên bạn khỏi các khoản chi mới khi bạn vắng mặt."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isAway}
          aria-label="Bật chế độ tạm vắng"
          disabled={saving || !isOnline}
          onClick={() => void saveAwaySettings(!isAway, awayUntil || null)}
          className="inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed"
        >
          <span
            aria-hidden="true"
            className={`relative block h-7 w-12 rounded-full transition-colors after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:duration-200 ${
              isAway ? "bg-blue-500 after:translate-x-5" : "bg-slate-300"
            } ${!isOnline ? "opacity-60" : ""}`}
          />
        </button>
      </div>

      {isAway && (
        <div className="flex flex-col gap-2 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <DatePicker
              value={awayUntil}
              disabled={saving || !isOnline}
              placeholder="Chọn ngày quay lại"
              dialogTitle="Chọn ngày quay lại"
              dialogDescription="Ngày này có thể thay đổi sau."
              onChange={setAwayUntil}
            />
          </div>
          <button
            type="button"
            disabled={
              saving ||
              !isOnline ||
              awayUntil === (member.away_until?.slice(0, 10) ?? "")
            }
            onClick={() => void saveAwaySettings(true, awayUntil || null)}
            className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Lưu ngày về
          </button>
        </div>
      )}

      {!isOnline && (
        <p className="text-xs text-amber-700">
          Cần có mạng để cập nhật chế độ tạm vắng.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-600">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-xs text-emerald-700">
          {notice}
        </p>
      )}
    </section>
  );
}
