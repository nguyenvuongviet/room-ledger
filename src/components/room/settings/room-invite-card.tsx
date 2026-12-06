"use client";

import { useRoomData } from "@/components/room-data-provider";
import { useCopyFeedback } from "@/hooks/use-copy-feedback";
import {
  RPC_TIMEOUT_MESSAGE,
  isRpcTimeoutError,
  withRpcTimeout,
} from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { updateRoomName } from "@/lib/supabase/room-service";
import { Check, Copy, Loader2, Pencil, Share2, X } from "lucide-react";
import { useRef, useState } from "react";

export function RoomInviteCard() {
  const {
    room,
    isOnline,
    notifyRoomUpdated,
    optimisticUpdateRoom,
    refreshRoomData,
  } = useRoomData();
  const { copiedKey, copyText } = useCopyFeedback();

  const [editingRoomName, setEditingRoomName] = useState(false);
  const [roomNameDraft, setRoomNameDraft] = useState(room.name);
  const [savingRoomName, setSavingRoomName] = useState(false);
  const [roomNameError, setRoomNameError] = useState<string | null>(null);
  const renameInFlightRef = useRef(false);

  const copiedCode = copiedKey === "code";
  const copiedLink = copiedKey === "link";

  async function handleCopyInviteLink() {
    const inviteUrl = `${window.location.origin}/join/${room.invite_code}`;
    await copyText(inviteUrl, "link");
  }

  async function handleShareInviteLink() {
    const inviteUrl = `${window.location.origin}/join/${room.invite_code}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Mời vào ${room.name} — Sổ trọ`,
          text: `Vào phòng "${room.name}" trên Sổ trọ để cùng ghi chi tiêu nhé!`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
      }
    }
    await handleCopyInviteLink();
  }

  async function handleSaveRoomName() {
    if (renameInFlightRef.current || savingRoomName) return;
    if (!isOnline) {
      setRoomNameError("Đang ngoại tuyến — cần có mạng để đổi tên phòng.");
      return;
    }
    const trimmed = roomNameDraft.trim();
    if (!trimmed) {
      setRoomNameError("Tên phòng không được để trống.");
      return;
    }

    renameInFlightRef.current = true;
    setRoomNameError(null);
    setSavingRoomName(true);
    try {
      const supabase = createClient();
      const { error } = await withRpcTimeout(
        updateRoomName(supabase, room.id, trimmed),
      );

      if (error) {
        setRoomNameError(error);
        return;
      }

      optimisticUpdateRoom({ name: trimmed });
      notifyRoomUpdated("room_or_member_updated");
      setEditingRoomName(false);
    } catch (err) {
      if (isRpcTimeoutError(err)) {
        setRoomNameError(RPC_TIMEOUT_MESSAGE);
        void refreshRoomData();
      } else {
        setRoomNameError("Có lỗi kết nối xảy ra.");
      }
    } finally {
      renameInFlightRef.current = false;
      setSavingRoomName(false);
    }
  }

  return (
    <section className="glass-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Phòng hiện tại
          </p>
          {editingRoomName ? (
            <div className="mt-1 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={roomNameDraft}
                  onChange={(e) => setRoomNameDraft(e.target.value)}
                  placeholder="Tên phòng..."
                  autoFocus
                  className="glass-input min-w-0 flex-1 rounded-xl px-3 py-1.5 text-sm font-semibold"
                />
                <button
                  type="button"
                  disabled={savingRoomName || !isOnline}
                  onClick={handleSaveRoomName}
                  aria-label="Lưu tên phòng"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#007AFF] text-white shadow-xs active:scale-[0.95] disabled:opacity-60"
                >
                  {savingRoomName ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRoomName(false);
                    setRoomNameDraft(room.name);
                    setRoomNameError(null);
                  }}
                  aria-label="Hủy"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900/5 text-slate-600 hover:bg-slate-900/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {roomNameError && (
                <p className="text-[11px] font-medium text-orange-600">
                  {roomNameError}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-0.5 flex items-center gap-1.5">
              <h2 className="truncate text-base font-bold text-slate-900">
                {room.name}
              </h2>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => {
                  setRoomNameDraft(room.name);
                  setRoomNameError(null);
                  setEditingRoomName(true);
                }}
                aria-label="Đổi tên phòng"
                title={isOnline ? "Đổi tên phòng" : "Cần có mạng để đổi tên phòng"}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-[#007AFF] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="text-right">
          <p className="text-[11px] font-medium text-slate-400">Mã mời</p>
          <button
            type="button"
            onClick={() => copyText(room.invite_code, "code")}
            title="Bấm để copy mã mời"
            className="mt-0.5 inline-flex items-center gap-1.5 rounded-xl bg-sky-500/10 px-2.5 py-1 transition-all duration-200 hover:bg-sky-500/15 active:scale-[0.96]"
          >
            <span className="font-mono text-base font-bold tracking-widest text-[#007AFF]">
              {room.invite_code}
            </span>
            {copiedCode ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#007AFF]/70" />
            )}
          </button>
          {copiedCode && (
            <p className="mt-0.5 text-[10px] font-semibold text-emerald-600">
              Đã copy mã
            </p>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex items-center gap-2">
        <button
          type="button"
          onClick={handleShareInviteLink}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/90 px-4 py-2.5 text-xs font-semibold text-[#0066D6] transition-all duration-200 hover:bg-sky-100/90 active:scale-[0.97]"
        >
          {copiedLink ? (
            <>
              <Check className="h-4 w-4 text-emerald-600" />
              <span className="text-emerald-700">Đã copy link mời!</span>
            </>
          ) : (
            <>
              <Share2 className="h-4 w-4" />
              <span>Chia sẻ link mời vào phòng</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleCopyInviteLink}
          title="Copy nhanh link mời"
          aria-label="Copy nhanh link mời"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-sky-200/80 bg-sky-50/90 text-[#0066D6] transition-all duration-200 hover:bg-sky-100/90 active:scale-[0.95]"
        >
          {copiedLink ? (
            <Check className="h-4 w-4 text-emerald-600" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </button>
      </div>
    </section>
  );
}
