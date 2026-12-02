import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { AlertCircle, Home, KeyRound } from "lucide-react";

interface JoinPageProps {
  params: Promise<{ code: string }>;
}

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

function JoinSkeleton() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5">
      <div className="glass-card w-full space-y-3 p-6 text-center animate-pulse">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-sky-200/70" />
        <div className="mx-auto h-5 w-48 rounded-lg bg-slate-200/80" />
        <div className="mx-auto h-3 w-56 rounded-lg bg-slate-200/60" />
      </div>
    </main>
  );
}

async function JoinRoomContent({ params }: JoinPageProps) {
  await connection();
  const { code } = await params;
  const inviteCode = decodeURIComponent(code).trim().toUpperCase();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/join/${inviteCode}`)}`);
  }

  // 1. Check if user is already an active member of this room
  const { data: activeMemberships } = await supabase
    .from("room_members")
    .select("room_id, rooms!inner(invite_code)")
    .eq("user_id", user.id)
    .is("left_at", null);

  const alreadyJoined = (activeMemberships ?? []).find((row) => {
    const roomsField = row.rooms as
      | { invite_code?: string }
      | Array<{ invite_code?: string }>
      | null;
    const roomCode = Array.isArray(roomsField)
      ? roomsField[0]?.invite_code
      : roomsField?.invite_code;
    return roomCode?.toUpperCase() === inviteCode;
  });

  if (alreadyJoined?.room_id) {
    redirect(`/room/${alreadyJoined.room_id}`);
  }

  // 2. Auto-join using display_name from user metadata or email prefix
  const rawMetaName = user.user_metadata?.display_name;
  const displayName =
    (typeof rawMetaName === "string" && rawMetaName.trim()) ||
    user.email?.split("@")[0] ||
    "Thành viên mới";

  let joinedRoomId: string | null = null;
  let joinErrorMessage: string | null = null;

  if (inviteCode.length === 6) {
    const { data, error } = await supabase.rpc("join_room_by_code", {
      p_invite_code: inviteCode,
      p_display_name: displayName,
      p_bank_bin: null,
      p_bank_account_no: null,
      p_bank_account_name: null,
    });

    if (error) {
      joinErrorMessage = error.message;
    } else {
      joinedRoomId = extractRoomId(data);
    }
  } else {
    joinErrorMessage = "Mã mời không đúng định dạng 6 ký tự.";
  }

  if (joinedRoomId) {
    redirect(`/room/${joinedRoomId}`);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-8">
      <div className="glass-card w-full p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/15 text-orange-500">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">
          Link mời không hợp lệ hoặc phòng không tồn tại
        </h1>
        <p className="mt-1.5 text-xs text-slate-500">
          {joinErrorMessage ||
            `Không tìm thấy phòng với mã mời "${inviteCode}". Vui lòng kiểm tra lại với bạn cùng phòng.`}
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <Link
            href="/onboarding"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
          >
            <KeyRound className="h-4 w-4" />
            Nhập mã mời khác / Tạo phòng
          </Link>
          <Link
            href="/"
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-3 text-sm font-semibold text-slate-700 transition-all duration-200 hover:bg-white active:scale-[0.97]"
          >
            <Home className="h-4 w-4" />
            Về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function JoinRoomPage({ params }: JoinPageProps) {
  return (
    <Suspense fallback={<JoinSkeleton />}>
      <JoinRoomContent params={params} />
    </Suspense>
  );
}
