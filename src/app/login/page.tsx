"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  Wallet,
  Mail,
  Lock,
  User,
  UserPlus,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
} from "lucide-react";

type AuthTab = "login" | "register";

function getSafeNext(raw: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return null;
}

function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Email hoặc mật khẩu chưa đúng. Vui lòng kiểm tra lại.";
  }
  if (lower.includes("email not confirmed")) {
    return "Email chưa được xác nhận. Vui lòng kiểm tra hộp thư của bạn.";
  }
  if (lower.includes("user already registered")) {
    return "Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.";
  }
  if (lower.includes("password should be at least")) {
    return "Mật khẩu cần có ít nhất 6 ký tự.";
  }
  return message;
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNext = getSafeNext(searchParams.get("next"));
  const isInviteRedirect = Boolean(safeNext?.startsWith("/join/"));

  const [tab, setTab] = useState<AuthTab>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    const trimmedName = displayName.trim();

    if (!trimmedEmail || !password) {
      setError("Vui lòng nhập đầy đủ email và mật khẩu.");
      return;
    }

    if (tab === "register") {
      if (!trimmedName) {
        setError("Vui lòng nhập tên hiển thị của bạn.");
        return;
      }
      if (password.length < 6) {
        setError("Mật khẩu phải có ít nhất 6 ký tự.");
        return;
      }
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const target = safeNext || "/";

      if (tab === "login") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (signInError) {
          setError(mapAuthError(signInError.message));
          return;
        }

        router.push(target);
        router.refresh();
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              display_name: trimmedName,
            },
          },
        });

        if (signUpError) {
          setError(mapAuthError(signUpError.message));
          return;
        }

        if (data.session) {
          router.push(target);
          router.refresh();
        } else {
          setNotice(
            "Tạo tài khoản thành công! Vui lòng kiểm tra email để xác nhận trước khi đăng nhập."
          );
          setTab("login");
        }
      }
    } catch {
      setError("Có lỗi kết nối xảy ra. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col justify-between px-5 py-8">
      <div className="my-auto space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-linear-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-xl shadow-blue-500/25">
            <Wallet className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Sổ trọ
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ghi chợ 3 giây, chốt sổ 1 chạm
          </p>
        </div>

        {/* Invite Banner when redirected from /join/[code] */}
        {isInviteRedirect && (
          <div className="glass-card flex items-center gap-3 border-sky-200/80 bg-sky-50/70 px-4 py-3 text-xs text-slate-700">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/15 text-[#007AFF]">
              <UserPlus className="h-4 w-4" />
            </div>
            <p className="font-medium leading-relaxed">
              Bạn được mời vào phòng trọ — Đăng nhập hoặc đăng ký để tự động vào
              phòng ngay.
            </p>
          </div>
        )}

        {/* iOS Liquid Glass Auth Card */}
        <div className="glass-card p-5">
          {/* Tabs */}
          <div className="liquid-glass-pill mb-5 grid grid-cols-2 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => {
                setTab("login");
                setError(null);
              }}
              className={`rounded-xl py-2.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] ${
                tab === "login"
                  ? "bg-white text-[#007AFF] shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("register");
                setError(null);
                setNotice(null);
              }}
              className={`rounded-xl py-2.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] ${
                tab === "register"
                  ? "bg-white text-[#007AFF] shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Tạo tài khoản
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl border border-orange-200/80 bg-orange-50/90 px-3.5 py-2.5 text-sm text-orange-700">
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 rounded-2xl border border-sky-200/80 bg-sky-50/90 px-3.5 py-2.5 text-sm text-sky-800">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === "register" && (
              <div>
                <label
                  htmlFor="displayName"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Tên hiển thị
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="displayName"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="VD: An, Bình, Minh..."
                    className="glass-input w-full rounded-xl py-2.5 pl-10 pr-3.5 text-sm placeholder:text-slate-400"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@example.com"
                  className="glass-input w-full rounded-xl py-2.5 pl-10 pr-3.5 text-sm placeholder:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    tab === "login" ? "current-password" : "new-password"
                  }
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="glass-input w-full rounded-xl py-2.5 pl-10 pr-10 text-sm placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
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
                  {tab === "login" ? "Đăng nhập" : "Tạo tài khoản"}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-slate-400">
        Minh bạch tiền chung, giữ trọn tình bạn phòng trọ.
      </p>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <LoginFormContent />
    </Suspense>
  );
}
