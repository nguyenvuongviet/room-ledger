"use client";

import { BankPicker } from "@/components/bank-picker";
import { useRoomData } from "@/components/room-data-provider";
import { isMoMoBin, isZaloPayBin } from "@/lib/banks";
import {
  RPC_TIMEOUT_MESSAGE,
  isRpcTimeoutError,
  withRpcTimeout,
} from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { updateMemberProfile } from "@/lib/supabase/room-service";
import type { RoomMember } from "@/types";
import { CreditCard, Loader2, PlaneTakeoff, Save, User } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

interface MemberPatch {
  display_name: string;
  bank_bin: string | null;
  bank_account_no: string | null;
  bank_account_name: string | null;
  is_away: boolean;
  away_until: string | null;
}

export function ProfileSettingsForm() {
  const {
    currentMember,
    isOnline,
    notifyRoomUpdated,
    optimisticUpdateMember,
    refreshRoomData,
  } = useRoomData();

  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const memberSyncKey = [
    currentMember?.id ?? "no-member",
    currentMember?.display_name ?? "",
    currentMember?.bank_bin ?? "",
    currentMember?.bank_account_no ?? "",
    currentMember?.bank_account_name ?? "",
    currentMember?.is_away ? "1" : "0",
    currentMember?.away_until ?? "",
  ].join("|");

  async function handleSaveProfile(patch: MemberPatch) {
    if (inFlightRef.current || saving) return;
    if (!isOnline) {
      setSaveError("Đang ngoại tuyến — cần có mạng để lưu thay đổi.");
      return;
    }
    setSaveNotice(null);
    setSaveError(null);

    if (!patch.display_name) {
      setSaveError("Tên hiển thị không được để trống.");
      return;
    }

    inFlightRef.current = true;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await withRpcTimeout(
        updateMemberProfile(supabase, currentMember.id, patch),
      );

      if (error) {
        setSaveError(error);
        return;
      }

      optimisticUpdateMember(patch);
      notifyRoomUpdated("room_or_member_updated");
      setSaveNotice("Đã lưu cài đặt hồ sơ của bạn.");
    } catch (err) {
      if (isRpcTimeoutError(err)) {
        setSaveError(RPC_TIMEOUT_MESSAGE);
        void refreshRoomData();
      } else {
        setSaveError("Có lỗi kết nối xảy ra.");
      }
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="glass-card p-5">
      <h2 className="mb-4 text-sm font-bold text-slate-900">
        Hồ sơ cá nhân của tôi
      </h2>

      {saveError && (
        <div className="mb-3 rounded-2xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs text-orange-700">
          {saveError}
        </div>
      )}

      {saveNotice && (
        <div className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
          {saveNotice}
        </div>
      )}

      <ProfileFormFields
        key={memberSyncKey}
        member={currentMember}
        saving={saving}
        isOnline={isOnline}
        onSave={handleSaveProfile}
      />
    </section>
  );
}

function ProfileFormFields({
  member,
  saving,
  isOnline,
  onSave,
}: {
  member: RoomMember;
  saving: boolean;
  isOnline: boolean;
  onSave: (patch: MemberPatch) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(member?.display_name ?? "");
  const [bankBin, setBankBin] = useState(member?.bank_bin ?? "");
  const [bankAccountNo, setBankAccountNo] = useState(
    member?.bank_account_no ?? "",
  );
  const [bankAccountName, setBankAccountName] = useState(
    member?.bank_account_name ?? "",
  );
  const [isAway, setIsAway] = useState(member?.is_away ?? false);
  const [awayUntil, setAwayUntil] = useState(
    member?.away_until ? member.away_until.slice(0, 10) : "",
  );

  const isMoMoSelected = isMoMoBin(bankBin);
  const isZaloPaySelected = isZaloPayBin(bankBin);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void onSave({
      display_name: displayName.trim(),
      bank_bin: bankBin.trim() || null,
      bank_account_no: bankAccountNo.trim() || null,
      bank_account_name: bankAccountName.trim().toUpperCase() || null,
      is_away: isAway,
      away_until: isAway && awayUntil ? awayUntil : null,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label
          htmlFor="settings-display-name"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
        >
          Tên hiển thị trong phòng
        </label>
        <div className="group relative">
          <User className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-600 transition-colors group-focus-within:text-[#007AFF]" />
          <input
            id="settings-display-name"
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="VD: Minh, Hùng, Thảo..."
            className="glass-input w-full rounded-xl py-2.5 pl-10 pr-3.5 text-sm placeholder:text-slate-400"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="settings-bank"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
        >
          Ngân hàng / Ví MoMo, ZaloPay nhận tiền
        </label>
        <BankPicker id="settings-bank" value={bankBin} onChange={setBankBin} />
      </div>

      <div>
        <label
          htmlFor="settings-stk"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
        >
          {isMoMoSelected
            ? "Số điện thoại Ví MoMo"
            : isZaloPaySelected
              ? "Số điện thoại Ví ZaloPay"
              : "Số tài khoản / SĐT ví"}
        </label>
        <div className="group relative">
          <CreditCard className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-600 transition-colors group-focus-within:text-[#007AFF]" />
          <input
            id="settings-stk"
            type="text"
            inputMode="numeric"
            value={bankAccountNo}
            onChange={(e) => setBankAccountNo(e.target.value)}
            placeholder={
              isMoMoSelected
                ? "Nhập SĐT 10 số đăng ký MoMo (VD: 0912345678)"
                : isZaloPaySelected
                  ? "Nhập SĐT 10 số đăng ký ZaloPay (VD: 0912345678)"
                  : "VD: 0123456789"
            }
            className="glass-input w-full rounded-xl py-2.5 pl-10 pr-3.5 font-mono text-sm placeholder:font-sans placeholder:text-slate-400"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="settings-account-name"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
        >
          Tên chủ tài khoản (không dấu)
        </label>
        <input
          id="settings-account-name"
          type="text"
          value={bankAccountName}
          onChange={(e) => setBankAccountName(e.target.value.toUpperCase())}
          placeholder="VD: NGUYEN VAN A"
          className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm uppercase placeholder:normal-case placeholder:text-slate-400"
        />
      </div>

      {/* Away Mode */}
      <div className="rounded-2xl border border-slate-200/90 bg-slate-100/80 p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
              <PlaneTakeoff className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Chế độ Tạm vắng
              </p>
              <p className="text-xs text-slate-500">
                Khi bật, tên bạn sẽ tự động được bỏ tick trong các khoản đi chợ
                mới.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isAway}
            onClick={() => setIsAway((prev) => !prev)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              isAway ? "bg-[#007AFF]" : "bg-slate-300"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                isAway ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        {isAway && (
          <div className="mt-3 border-t border-slate-200/80 pt-3">
            <label
              htmlFor="away-until"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Dự kiến về lại (không bắt buộc)
            </label>
            <input
              id="away-until"
              type="date"
              value={awayUntil}
              onChange={(e) => setAwayUntil(e.target.value)}
              className="glass-input w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={saving || !isOnline}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang lưu...
          </>
        ) : !isOnline ? (
          <>
            <Save className="h-4 w-4" />
            Cần có mạng để lưu thay đổi
          </>
        ) : (
          <>
            <Save className="h-4 w-4" />
            Lưu thay đổi
          </>
        )}
      </button>
    </form>
  );
}
