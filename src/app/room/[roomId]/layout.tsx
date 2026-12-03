import { RoomBottomNav } from "@/components/room-bottom-nav";
import { RoomDataProvider } from "@/components/room-data-provider";
import { createClient } from "@/lib/supabase/server";
import type {
  ExpenseItem,
  ExpenseSplit,
  MyRoomSummary,
  RoomInfo,
  RoomMember,
} from "@/lib/types";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";

interface RoomLayoutProps {
  children: ReactNode;
  params: Promise<{ roomId: string }>;
}

interface RawExpenseRow {
  id: string;
  room_id: string;
  cycle_id: string;
  paid_by: string;
  title: string;
  total_amount: number;
  receipt_url: string | null;
  spent_at: string;
  deleted_at: string | null;
  created_at: string;
  expense_splits?: ExpenseSplit[];
}

function RoomLayoutFallback() {
  return (
    <div className="space-y-4 px-4 pt-5 pb-32 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-5 w-36 rounded-lg bg-white/60" />
          <div className="h-3 w-44 rounded-lg bg-white/45" />
        </div>
        <div className="h-7 w-28 rounded-full bg-white/60" />
      </div>
      <div className="glass-card h-36 w-full" />
      <div className="glass-card h-24 w-full" />
      <div className="glass-card h-24 w-full" />
    </div>
  );
}

async function RoomLayoutGuard({ children, params }: RoomLayoutProps) {
  await connection();
  const { roomId } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [
    { data: roomData },
    { data: membersData },
    { data: expensesData },
    { data: myRoomsData },
  ] = await Promise.all([
    supabase
      .from("rooms")
      .select("id, name, invite_code")
      .eq("id", roomId)
      .maybeSingle(),
    supabase
      .from("room_members")
      .select(
        "id, room_id, user_id, display_name, role, is_away, away_until, bank_bin, bank_account_no, bank_account_name, left_at, created_at",
      )
      .eq("room_id", roomId)
      .order("created_at", { ascending: true }),
    supabase
      .from("expenses")
      .select(
        "id, room_id, cycle_id, paid_by, title, total_amount, receipt_url, spent_at, deleted_at, created_at, expense_splits(id, expense_id, member_id, amount, status, payment_method, paid_at, confirmed_at)",
      )
      .eq("room_id", roomId)
      .is("deleted_at", null)
      .order("spent_at", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("room_members")
      .select(
        "room_id, role, display_name, created_at, rooms!inner(id, name, invite_code)",
      )
      .eq("user_id", user.id)
      .is("left_at", null)
      .order("created_at", { ascending: false }),
  ]);

  if (!roomData) {
    redirect("/");
  }

  const members = (membersData ?? []) as RoomMember[];
  const currentMember = members.find((m) => m.user_id === user.id);

  if (!currentMember || currentMember.left_at) {
    redirect("/");
  }

  const expenses: ExpenseItem[] = ((expensesData ?? []) as RawExpenseRow[]).map(
    ({ expense_splits, ...rest }) => ({
      ...rest,
      splits: expense_splits ?? [],
    }),
  );

  const myRooms: MyRoomSummary[] = (myRoomsData ?? []).map((row) => {
    const roomsField = row.rooms as
      | { id: string; name: string; invite_code: string }
      | Array<{ id: string; name: string; invite_code: string }>;
    const r = Array.isArray(roomsField) ? roomsField[0] : roomsField;
    return {
      id: r.id,
      name: r.name,
      invite_code: r.invite_code,
      role: row.role,
      display_name: row.display_name,
    };
  });

  return (
    <RoomDataProvider
      key={`${roomId}:${user.id}`}
      currentUserId={user.id}
      initialData={{
        room: roomData as RoomInfo,
        myRooms,
        members,
        currentMemberId: currentMember.id,
        expenses,
      }}
    >
      <div className="relative min-h-dvh">
        <main className="pb-32 pt-[env(safe-area-inset-top)]">{children}</main>
        <RoomBottomNav roomId={roomId} />
      </div>
    </RoomDataProvider>
  );
}

export const instant = false;

export default function RoomLayout({ children, params }: RoomLayoutProps) {
  return (
    <Suspense fallback={<RoomLayoutFallback />}>
      <RoomLayoutGuard params={params}>{children}</RoomLayoutGuard>
    </Suspense>
  );
}
