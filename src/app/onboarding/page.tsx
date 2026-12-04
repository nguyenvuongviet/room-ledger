"use client";

import { BankPicker } from "@/components/bank-picker";
import { MonthPicker } from "@/components/ui/month-picker";
import { useIsClient } from "@/hooks";
import { setLastRoomCookie } from "@/lib/cookies";
import { createClient } from "@/lib/supabase/client";
import { signOutAndRedirect } from "@/lib/supabase/room-service";
import {
  formatCycleStorageName,
  formatYearMonthKey,
  getVietnamYearMonth,
  parseYearMonthKey,
} from "@/lib/vietnam-time";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  CreditCard,
  Home,
  KeyRound,
  Loader2,
  LogOut,
  User,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";

type OnboardingTab = "create" | "join";

function extractRoomId(data: unknown): string | null {
  if (!data) return null;
  if (Array.isArray(data)) {
    const first = data[0] as { room_id?: string } | undefined;
    return first?.room_id ?? null;
  }
  if (typeof data === "object" && "room_id" in data) {
    return (data as { room_id?: string }).room_id ?? null;
  }
  return null;
}

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isClient = useIsClient();
  const invitedCodeParam = searchParams.get("code")?.trim().toUpperCase() ?? "";
  const tabParam = searchParams.get("tab");
  const paramSignature = `${invitedCodeParam}|${tabParam ?? ""}`;

  const [tabOverride, setTabOverride] = useState<{
    sig: string;
    tab: OnboardingTab;
  } | null>(null);
  const tab: OnboardingTab =
    tabOverride?.sig === paramSignature
      ? tabOverride.tab
      : invitedCodeParam || tabParam === "join"
        ? "join"
        : "create";

  function setTab(next: OnboardingTab) {
    setTabOverride({ sig: paramSignature, tab: next });
  }

  const [hasActiveRoom, setHasActiveRoom] = useState(false);

  const [displayName, setDisplayName] = useState("");
  const [bankBin, setBankBin] = useState("");
  const [bankAccountNo, setBankAccountNo] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [showBankFields, setShowBankFields] = useState(false);

  const [roomName, setRoomName] = useState("");
  const defaultCycleYM = isClient
    ? formatYearMonthKey(getVietnamYearMonth())
    : "2026-12";
  const [cycleYMOverride, setCycleYMOverride] = useState<string | null>(null);
  const selectedCycleYM = cycleYMOverride ?? defaultCycleYM;

  const [inviteCodeOverride, setInviteCodeOverride] = useState<{
    sig: string;
    code: string;
  } | null>(null);
  const inviteCode =
    inviteCodeOverride?.sig === paramSignature
      ? inviteCodeOverride.code
      : invitedCodeParam.slice(0, 6);

  function setInviteCode(next: string): void {
    setInviteCodeOverride({ sig: paramSignature, code: next });
  }

  const [loading, setLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Check if user already belongs to an active room & pre-fill profile fields
  useEffect(() => {
    let active = true;
    async function loadExistingProfile() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !active) return;

      const { data: latestMember } = await supabase
        .from("room_members")
        .select("display_name, bank_bin, bank_account_no, bank_account_name")
        .eq("user_id", user.id)
        .is("left_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!latestMember || !active) return;

      setHasActiveRoom(true);
      setDisplayName((prev) => prev || latestMember.display_name || "");
      setBankBin((prev) => prev || latestMember.bank_bin || "");
      setBankAccountNo((prev) => prev || latestMember.bank_account_no || "");
      setBankAccountName(
        (prev) => prev || latestMember.bank_account_name || "",
      );
    }
    void loadExistingProfile();
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await signOutAndRedirect();
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedDisplayName = displayName.trim();
    if (!trimmedDisplayName) {
      setError("Vui lòng nhập tên hiển thị của bạn.");
      return;
    }

    const pBankBin = bankBin.trim() || null;
    const pBankAccountNo = bankAccountNo.trim() || null;
    const pBankAccountName = bankAccountName.trim().toUpperCase() || null;

    setLoading(true);
    try {
      const supabase = createClient();

      if (tab === "create") {
        const trimmedRoom = roomName.trim();
        const ymParts =
          parseYearMonthKey(selectedCycleYM) ?? getVietnamYearMonth();
        const trimmedCycle = formatCycleStorageName(ymParts);

        if (!trimmedRoom) {
          setError("Vui lòng nhập tên phòng trọ.");
          setLoading(false);
          return;
        }

        const { data, error: rpcError } = await supabase.rpc(
          "create_room_with_owner",
          {
            p_room_name: trimmedRoom,
            p_display_name: trimmedDisplayName,
            p_cycle_name: trimmedCycle,
            p_bank_bin: pBankBin,
            p_bank_account_no: pBankAccountNo,
            p_bank_account_name: pBankAccountName,
          },
        );

        if (rpcError) {
          setError(
            rpcError.message || "Không thể tạo phòng. Vui lòng thử lại.",
          );
          return;
        }

        const roomId = extractRoomId(data);
        if (!roomId) {
          setError("Tạo phòng thành công nhưng không nhận được mã phòng.");
          return;
        }

        setLastRoomCookie(roomId);
        router.push(`/room/${roomId}`);
        router.refresh();
      } else {
        const cleanCode = inviteCode.trim().toUpperCase();
        if (cleanCode.length !== 6) {
          setError("Mã mời phải gồm đúng 6 ký tự.");
          setLoading(false);
          return;
        }

        const { data, error: rpcError } = await supabase.rpc(
          "join_room_by_code",
          {
            p_invite_code: cleanCode,
            p_display_name: trimmedDisplayName,
            p_bank_bin: pBankBin,
            p_bank_account_no: pBankAccountNo,
            p_bank_account_name: pBankAccountName,
          },
        );

        if (rpcError) {
          setError(
            rpcError.message || "Mã mời không hợp lệ hoặc phòng không tồn tại.",
          );
          return;
        }

        const roomId = extractRoomId(data);
        if (!roomId) {
          setError("Vào phòng thành công nhưng không nhận được mã phòng.");
          return;
        }

        try {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.access_token) {
            await supabase.realtime.setAuth(session.access_token);
          }
          const pingCh = supabase.channel(`room-sync-${roomId}`);
          await new Promise<void>((resolve) => {
            const timeout = setTimeout(resolve, 350);
            pingCh.subscribe((status) => {
              if (status === "SUBSCRIBED") {
                void pingCh
                  .send({
                    type: "broadcast",
                    event: "room_sync",
                    payload: { reason: "member_joined", ts: Date.now() },
                  })
                  .finally(() => {
                    clearTimeout(timeout);
                    resolve();
                  });
              }
            });
          });
          await supabase.removeChannel(pingCh);
        } catch {
          // Non-blocking fallback to postgres_changes
        }

        setLastRoomCookie(roomId);
        router.push(`/room/${roomId}`);
        router.refresh();
      }
    } catch {
      setError("Có lỗi kết nối xảy ra. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col px-5 py-6">
      {/* Top Bar */}
      {hasActiveRoom && (
        <div className="mb-3">
          <Link
            href="/"
            className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-slate-700 transition-all hover:bg-white active:scale-[0.97]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại phòng hiện tại</span>
          </Link>
        </div>
      )}

      <div className="mb-6 flex items-center justify-between">
        <div>
          <span className="liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-[#007AFF]">
            Sổ trọ
          </span>
          <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-900">
            Bắt đầu sổ chi tiêu
          </h1>
          <p className="text-sm text-slate-500">
            Tạo phòng mới hoặc nhập mã mời từ bạn cùng phòng
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          title="Đăng xuất"
          className="liquid-glass-pill flex h-10 w-10 items-center justify-center rounded-2xl text-slate-500 transition-all hover:bg-white hover:text-slate-900 active:scale-[0.97] disabled:opacity-60"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>

      {/* Liquid Glass Card */}
      <div className="glass-card p-5">
        <div className="liquid-glass-pill mb-5 grid grid-cols-2 rounded-2xl p-1">
          <button
            type="button"
            onClick={() => {
              setTab("create");
              setError(null);
            }}
            className={`rounded-xl py-2.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] ${
              tab === "create"
                ? "bg-white text-[#007AFF] shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Tạo phòng mới
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("join");
              setError(null);
            }}
            className={`rounded-xl py-2.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] ${
              tab === "join"
                ? "bg-white text-[#007AFF] shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Vào phòng có sẵn
          </button>
        </div>

        {invitedCodeParam && tab === "join" && (
          <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-sky-200/80 bg-sky-50/85 px-3.5 py-2.5 text-xs text-slate-700">
            <UserPlus className="h-4 w-4 shrink-0 text-[#007AFF]" />
            <p className="font-medium">
              Bạn được mời vào phòng — Nhập tên hiển thị của bạn để tham gia
              ngay.
            </p>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-2xl border border-orange-200/80 bg-orange-50/90 px-3.5 py-2.5 text-sm text-orange-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === "create" ? (
            <>
              <div>
                <label
                  htmlFor="roomName"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Tên phòng
                </label>
                <div className="group relative">
                  <Home className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-600 transition-colors group-focus-within:text-[#007AFF]" />
                  <input
                    id="roomName"
                    type="text"
                    required
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="VD: Phòng 302 - Nhà chung"
                    className="glass-input w-full rounded-xl py-2.5 pl-10 pr-3.5 text-sm placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="cycleMonthPicker"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Kỳ chi tiêu đầu tiên
                </label>
                <MonthPicker
                  id="cycleMonthPicker"
                  value={selectedCycleYM}
                  onChange={(ymValue) => setCycleYMOverride(ymValue)}
                />
              </div>
            </>
          ) : (
            <div>
              <label
                htmlFor="inviteCode"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Mã mời (6 ký tự)
              </label>
              <div className="group relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-600 transition-colors group-focus-within:text-[#007AFF]" />
                <input
                  id="inviteCode"
                  type="text"
                  required
                  maxLength={6}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="VD: ABC123"
                  className="glass-input w-full rounded-xl py-2.5 pl-10 pr-3.5 font-mono text-sm font-semibold uppercase tracking-widest placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="displayName"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Tên hiển thị của bạn
            </label>
            <div className="group relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-600 transition-colors group-focus-within:text-[#007AFF]" />
              <input
                id="displayName"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="VD: Minh, Hùng, Thảo..."
                className="glass-input w-full rounded-xl py-2.5 pl-10 pr-3.5 text-sm placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* Optional Bank Account Section */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-100/80 p-3.5">
            <button
              type="button"
              onClick={() => setShowBankFields((prev) => !prev)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Tài khoản nhận tiền VietQR / MoMo
                </p>
                <p className="text-xs text-slate-500">
                  Không bắt buộc — có thể cập nhật sau
                </p>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-slate-500 transition-transform ${
                  showBankFields ? "rotate-180" : ""
                }`}
              />
            </button>

            {showBankFields && (
              <div className="mt-3.5 space-y-3 border-t border-white/60 pt-3.5">
                <div>
                  <label
                    htmlFor="bankBin"
                    className="mb-1 block text-xs font-medium text-slate-600"
                  >
                    Ngân hàng / Ví điện tử
                  </label>
                  <BankPicker
                    id="bankBin"
                    value={bankBin}
                    onChange={setBankBin}
                  />
                </div>

                <div>
                  <label
                    htmlFor="bankAccountNo"
                    className="mb-1 block text-xs font-medium text-slate-600"
                  >
                    Số tài khoản / SĐT MoMo, ZaloPay
                  </label>
                  <div className="group relative">
                    <CreditCard className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-600 transition-colors group-focus-within:text-[#007AFF]" />
                    <input
                      id="bankAccountNo"
                      type="text"
                      inputMode="numeric"
                      value={bankAccountNo}
                      onChange={(e) => setBankAccountNo(e.target.value)}
                      placeholder="VD: 0123456789"
                      className="glass-input w-full rounded-xl py-2.5 pl-9 pr-3 font-mono text-sm placeholder:font-sans placeholder:text-slate-400"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="bankAccountName"
                    className="mb-1 block text-xs font-medium text-slate-600"
                  >
                    Tên chủ tài khoản (không dấu)
                  </label>
                  <input
                    id="bankAccountName"
                    type="text"
                    value={bankAccountName}
                    onChange={(e) =>
                      setBankAccountName(e.target.value.toUpperCase())
                    }
                    placeholder="VD: NGUYEN VAN A"
                    className="glass-input w-full rounded-xl px-3 py-2.5 text-sm uppercase placeholder:normal-case placeholder:text-slate-400"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-b from-[#0A84FF] to-[#0066D6] px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang xử lý...
              </>
            ) : (
              <>
                {tab === "create" ? "Tạo phòng & bắt đầu" : "Vào phòng ngay"}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <OnboardingContent />
    </Suspense>
  );
}
