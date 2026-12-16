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
import { ChevronDown, CreditCard, Loader2, Save, User } from "lucide-react";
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
  const [isExpanded, setIsExpanded] = useState(false);
  const inFlightRef = useRef(false);

  const memberSyncKey = [
    currentMember?.id ?? "no-member",
    currentMember?.display_name ?? "",
    currentMember?.bank_bin ?? "",
    currentMember?.bank_account_no ?? "",
    currentMember?.bank_account_name ?? "",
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
    <section className="glass-card p-4">
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls="my-profile-form"
        onClick={() => setIsExpanded((expanded) => !expanded)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-slate-900">
            Hồ sơ cá nhân của tôi
          </span>
          {!isExpanded && (
            <span className="mt-0.5 block truncate text-xs text-slate-500">
              {currentMember.display_name} · Tên và thông tin nhận tiền
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
            isExpanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {isExpanded && (
        <div id="my-profile-form" className="mt-4">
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
        </div>
      )}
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
  const isMoMoSelected = isMoMoBin(bankBin);
  const isZaloPaySelected = isZaloPayBin(bankBin);
  const normalizedDisplayName = displayName.trim();
  const normalizedBankBin = bankBin.trim() || null;
  const normalizedBankAccountNo = bankAccountNo.trim() || null;
  const normalizedBankAccountName = bankAccountName.trim().toUpperCase() || null;
  const isDirty =
    normalizedDisplayName !== member.display_name.trim() ||
    normalizedBankBin !== member.bank_bin ||
    normalizedBankAccountNo !== member.bank_account_no ||
    normalizedBankAccountName !==
      (member.bank_account_name?.trim().toUpperCase() || null);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void onSave({
      display_name: normalizedDisplayName,
      bank_bin: normalizedBankBin,
      bank_account_no: normalizedBankAccountNo,
      bank_account_name: normalizedBankAccountName,
      is_away: member.is_away,
      away_until: member.away_until,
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

      {isDirty && (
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
      )}
    </form>
  );
}
