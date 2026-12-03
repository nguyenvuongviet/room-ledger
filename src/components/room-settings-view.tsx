"use client";

import { BankPicker } from "@/components/bank-picker";
import { useRoomData } from "@/components/room-data-provider";
import { RoomSwitcherSheet } from "@/components/room-switcher-sheet";
import { getBankByBinOrCode, isMoMoBin } from "@/lib/banks";
import { formatVND } from "@/lib/format";
import {
  getCurrentSubscription,
  isIosBrowserNotStandalone,
  isPushSupported,
  setPushOptedOut,
  subscribePushNotification,
  unsubscribePushNotification,
} from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  CreditCard,
  DoorOpen,
  Loader2,
  LogOut,
  Pencil,
  PlaneTakeoff,
  Save,
  Send,
  Share2,
  User,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";

export function RoomSettingsView() {
  const router = useRouter();
  const {
    room,
    myRooms,
    activeMembers,
    currentMember,
    expenses,
    pushEnabled,
    setPushEnabled,
    notifyRoomUpdated,
    optimisticUpdateRoom,
    optimisticUpdateMember,
  } = useRoomData();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [editingRoomName, setEditingRoomName] = useState(false);
  const [roomNameDraft, setRoomNameDraft] = useState(room.name);
  const [savingRoomName, setSavingRoomName] = useState(false);
  const [roomNameError, setRoomNameError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState(
    currentMember?.display_name ?? "",
  );
  const [bankBin, setBankBin] = useState(currentMember?.bank_bin ?? "");
  const [bankAccountNo, setBankAccountNo] = useState(
    currentMember?.bank_account_no ?? "",
  );
  const [bankAccountName, setBankAccountName] = useState(
    currentMember?.bank_account_name ?? "",
  );

  const [isAway, setIsAway] = useState(currentMember?.is_away ?? false);
  const [awayUntil, setAwayUntil] = useState(
    currentMember?.away_until ? currentMember.away_until.slice(0, 10) : "",
  );

  // Sync profile form inputs whenever currentMember changes (e.g. account switch or realtime update)
  useEffect(() => {
    setDisplayName(currentMember?.display_name ?? "");
    setBankBin(currentMember?.bank_bin ?? "");
    setBankAccountNo(currentMember?.bank_account_no ?? "");
    setBankAccountName(currentMember?.bank_account_name ?? "");
    setIsAway(currentMember?.is_away ?? false);
    setAwayUntil(
      currentMember?.away_until ? currentMember.away_until.slice(0, 10) : "",
    );
  }, [
    currentMember?.id,
    currentMember?.display_name,
    currentMember?.bank_bin,
    currentMember?.bank_account_no,
    currentMember?.bank_account_name,
    currentMember?.is_away,
    currentMember?.away_until,
  ]);

  useEffect(() => {
    if (!editingRoomName) {
      setRoomNameDraft(room.name);
    }
  }, [room.name, editingRoomName]);

  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  // Web Push notification states
  const [pushSupported, setPushSupported] = useState(true);
  const [iosNeedsInstall, setIosNeedsInstall] = useState(false);
  const [pushDenied, setPushDenied] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushTestStatus, setPushTestStatus] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function initPushState() {
      const supported = isPushSupported();
      const iosNotStandalone = isIosBrowserNotStandalone();
      if (!active) return;

      setPushSupported(supported);
      setIosNeedsInstall(iosNotStandalone);

      if (supported && "Notification" in window) {
        setPushDenied(Notification.permission === "denied");
      }

      const sub = await getCurrentSubscription();
      if (active) {
        setPushEnabled(Boolean(sub));
      }
    }
    void initPushState();
    return () => {
      active = false;
    };
  }, []);

  const { unsettledToPay, unsettledToCollect } = useMemo(() => {
    let toPay = 0;
    let toCollect = 0;

    for (const exp of expenses) {
      if (exp.deleted_at) continue;
      for (const s of exp.splits) {
        if (s.status === "confirmed" || s.member_id === exp.paid_by) continue;
        if (s.member_id === currentMember.id) {
          toPay += s.amount;
        } else if (exp.paid_by === currentMember.id) {
          toCollect += s.amount;
        }
      }
    }

    return { unsettledToPay: toPay, unsettledToCollect: toCollect };
  }, [expenses, currentMember.id]);

  const isMoMoSelected = isMoMoBin(bankBin);
  const hasUnsettled = unsettledToPay > 0 || unsettledToCollect > 0;

  async function handleCopyInviteCode() {
    try {
      await navigator.clipboard.writeText(room.invite_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  }

  async function handleCopyInviteLink() {
    const inviteUrl = `${window.location.origin}/join/${room.invite_code}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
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
        // Fallback to copy clipboard on non-abort errors
      }
    }
    await handleCopyInviteLink();
  }

  async function handleSaveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveNotice(null);
    setSaveError(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setSaveError("Tên hiển thị không được để trống.");
      return;
    }

    setSaving(true);
    const patch = {
      display_name: trimmedName,
      bank_bin: bankBin.trim() || null,
      bank_account_no: bankAccountNo.trim() || null,
      bank_account_name: bankAccountName.trim().toUpperCase() || null,
      is_away: isAway,
      away_until: isAway && awayUntil ? awayUntil : null,
    };

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("room_members")
        .update(patch)
        .eq("id", currentMember.id);

      if (error) {
        setSaveError(error.message || "Không thể lưu thay đổi.");
        return;
      }

      optimisticUpdateMember(patch);
      notifyRoomUpdated("room_or_member_updated");
      setSaveNotice("Đã lưu cài đặt hồ sơ của bạn.");
    } catch {
      setSaveError("Có lỗi kết nối xảy ra.");
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePush() {
    if (!currentMember?.user_id || pushLoading) return;
    setPushError(null);
    setPushTestStatus(null);
    setPushLoading(true);

    try {
      if (pushEnabled) {
        setPushOptedOut(true);
        await unsubscribePushNotification(currentMember.user_id);
        setPushEnabled(false);
      } else {
        setPushOptedOut(false);
        const res = await subscribePushNotification(currentMember.user_id);
        if (!res.ok) {
          setPushError(res.error || "Không thể bật thông báo.");
          if (typeof window !== "undefined" && "Notification" in window) {
            setPushDenied(Notification.permission === "denied");
          }
          return;
        }
        setPushEnabled(true);
        setPushDenied(false);
      }
    } finally {
      setPushLoading(false);
    }
  }

  async function handleSendTestPush() {
    if (!currentMember) return;
    setPushError(null);
    setPushTestStatus("Đang gửi...");
    try {
      const res = await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: room.id,
          targetMemberIds: [currentMember.id],
          includeSelf: true,
          title: "Sổ trọ đã sẵn sàng!",
          body: "Bạn sẽ nhận được thông báo ngay khi có khoản chi hoặc thanh toán mới.",
          url: `/room/${room.id}/settings`,
          tag: "so-tro-test",
        }),
      });
      if (!res.ok) {
        setPushTestStatus(null);
        setPushError("Không thể gửi thông báo thử.");
        return;
      }
      setPushTestStatus("Đã gửi thông báo thử!");
      setTimeout(() => setPushTestStatus(null), 2500);
    } catch {
      setPushTestStatus(null);
      setPushError("Có lỗi kết nối khi gửi thử.");
    }
  }

  async function handleSaveRoomName() {
    const trimmed = roomNameDraft.trim();
    if (!trimmed) {
      setRoomNameError("Tên phòng không được để trống.");
      return;
    }

    setRoomNameError(null);
    setSavingRoomName(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("rooms")
        .update({ name: trimmed })
        .eq("id", room.id);

      if (error) {
        setRoomNameError(error.message || "Không thể đổi tên phòng.");
        return;
      }

      optimisticUpdateRoom({ name: trimmed });
      notifyRoomUpdated("room_or_member_updated");
      setEditingRoomName(false);
    } catch {
      setRoomNameError("Có lỗi kết nối xảy ra.");
    } finally {
      setSavingRoomName(false);
    }
  }

  async function handleLeaveRoom() {
    setLeaveError(null);
    setLeaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("leave_room", {
        p_room_id: room.id,
      });

      if (error) {
        setLeaveError(
          error.message || "Không thể rời phòng. Vui lòng thử lại.",
        );
        return;
      }

      notifyRoomUpdated("room_or_member_updated");
      document.cookie = "sotro_last_room_id=; path=/; max-age=0; samesite=lax";
      router.push("/");
      router.refresh();
    } catch {
      setLeaveError("Có lỗi kết nối xảy ra.");
    } finally {
      setLeaving(false);
    }
  }

  async function handleLogout() {
    document.cookie =
      "sotro_last_room_id=; path=/; max-age=0; samesite=lax";
    const supabase = createClient();
    await supabase.removeAllChannels();
    await supabase.auth.signOut();
    window.location.replace("/login");
  }

  return (
    <div className="space-y-5 px-4 pt-5 pb-4">
      {/* Header */}
      <header>
        <h1 className="text-lg font-bold tracking-tight text-slate-900">
          Cài đặt phòng
        </h1>
        <p className="text-xs text-slate-500">
          Quản lý mã mời, tài khoản nhận tiền & chế độ tạm vắng
        </p>
      </header>

      {/* Room Info & 6-Char Invite Code */}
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
                    disabled={savingRoomName}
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
                  onClick={() => {
                    setRoomNameDraft(room.name);
                    setRoomNameError(null);
                    setEditingRoomName(true);
                  }}
                  aria-label="Đổi tên phòng"
                  title="Đổi tên phòng"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-[#007AFF]"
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
              onClick={handleCopyInviteCode}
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

      {/* Active Room Members List */}
      <section className="glass-card p-5">
        <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <Users className="h-4 w-4 text-[#007AFF]" />
          Thành viên trong phòng ({activeMembers.length})
        </h2>

        <div className="divide-y divide-slate-100">
          {activeMembers.map((m) => {
            const hasBank = Boolean(m.bank_bin && m.bank_account_no);
            const bank = getBankByBinOrCode(m.bank_bin);
            return (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {m.display_name}
                      {m.id === currentMember.id ? " (Bạn)" : ""}
                    </p>
                    {m.role === "owner" && (
                      <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0066D6]">
                        Trưởng phòng
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {m.is_away ? (
                      <span className="font-medium text-orange-500">
                        Đang vắng
                        {m.away_until
                          ? ` (đến ${m.away_until.slice(0, 10)})`
                          : ""}
                      </span>
                    ) : (
                      <span className="text-emerald-600">Đang ở</span>
                    )}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  {hasBank ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" />
                      {bank?.shortName ?? "Đã cài STK"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                      <AlertCircle className="h-3 w-3" />
                      Chưa cài STK
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* My Profile & Away Mode Form */}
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

        <form
          key={currentMember?.id || "no-member"}
          onSubmit={handleSaveProfile}
          className="space-y-4"
        >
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
              Ngân hàng / Ví MoMo nhận tiền
            </label>
            <BankPicker
              id="settings-bank"
              value={bankBin}
              onChange={setBankBin}
            />
          </div>

          <div>
            <label
              htmlFor="settings-stk"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              {isMoMoSelected
                ? "Số điện thoại Ví MoMo"
                : "Số tài khoản / SĐT MoMo"}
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
                    Khi bật, tên bạn sẽ tự động được bỏ tick trong các khoản đi
                    chợ mới.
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
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97] disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang lưu...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Lưu thay đổi
              </>
            )}
          </button>
        </form>
      </section>

      {/* Web Push Direct Notifications Card */}
      <section className="glass-card p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#007AFF]/12 text-[#007AFF]">
              <Bell className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Thông báo trực tiếp
              </h2>
              <p className="text-xs text-slate-500">
                Nhận báo ngay khi có món mới hoặc xác nhận chuyển tiền
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={pushEnabled}
            disabled={pushLoading || !pushSupported || iosNeedsInstall}
            onClick={handleTogglePush}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              pushEnabled ? "bg-[#007AFF]" : "bg-slate-300"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                pushEnabled ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        {iosNeedsInstall && (
          <div className="mt-3 rounded-2xl border border-sky-200/80 bg-sky-50/90 p-3 text-xs text-sky-900">
            Trên iPhone, bấm nút <strong>Chia sẻ</strong> →{" "}
            <strong>&lsquo;Thêm vào Màn hình chính&rsquo;</strong>, sau đó mở{" "}
            <strong>&lsquo;Sổ trọ&rsquo;</strong> từ màn hình chính để bật thông
            báo.
          </div>
        )}

        {!iosNeedsInstall && pushDenied && (
          <div className="mt-3 rounded-2xl border border-orange-200/80 bg-orange-50/90 p-3 text-xs text-orange-800">
            Quyền thông báo đang bị chặn. Vui lòng mở{" "}
            <strong>Cài đặt trình duyệt / Trang web</strong> và cho phép{" "}
            <strong>Thông báo</strong> để bật lại.
          </div>
        )}

        {!iosNeedsInstall && !pushSupported && (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-100/80 p-3 text-xs text-slate-600">
            Trình duyệt hiện tại chưa hỗ trợ Web Push Notification.
          </div>
        )}

        {pushError && (
          <div className="mt-3 rounded-2xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-700">
            {pushError}
          </div>
        )}

        {pushEnabled && (
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleSendTestPush}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-sky-200/80 bg-sky-50/90 px-3.5 py-2.5 text-xs font-semibold text-[#0066D6] transition-all duration-200 hover:bg-sky-100/90 active:scale-[0.97]"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{pushTestStatus || "Gửi thử thông báo ngay"}</span>
            </button>
          </div>
        )}
      </section>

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

      {/* Account Actions: Leave Room + Logout */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => {
            setLeaveError(null);
            setLeaveModalOpen(true);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-600 transition-all duration-200 hover:bg-rose-100 active:scale-[0.97]"
        >
          <DoorOpen className="h-4 w-4" />
          Rời phòng này
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="glass-card flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-700 transition-all duration-200 hover:bg-white active:scale-[0.97]"
        >
          <LogOut className="h-4 w-4" />
          Đăng xuất
        </button>
      </div>

      {/* Room Switcher Sheet */}
      <RoomSwitcherSheet
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
      />

      {/* Leave Room Confirmation Modal */}
      {leaveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md sm:items-center sm:p-4"
          onClick={() => setLeaveModalOpen(false)}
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
                onClick={() => setLeaveModalOpen(false)}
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
                    Bạn vẫn có thể rời phòng, lịch sử chi tiêu cũ vẫn được giữ
                    lại cho phòng.
                  </p>
                </div>
              </div>
            ) : (
              <p className="mb-4 text-sm text-slate-600">
                Bạn có chắc muốn rời khỏi <strong>{room.name}</strong>? Bạn có
                thể dùng mã mời <strong>{room.invite_code}</strong> để quay lại
                bất cứ lúc nào.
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
                onClick={() => setLeaveModalOpen(false)}
                className="flex-1 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-600 transition-all active:scale-[0.97]"
              >
                Ở lại
              </button>
              <button
                type="button"
                disabled={leaving}
                onClick={handleLeaveRoom}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-rose-600 py-3 text-sm font-semibold text-white shadow-md shadow-rose-600/20 transition-all hover:bg-rose-700 active:scale-[0.97] disabled:opacity-60"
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
      )}
    </div>
  );
}
