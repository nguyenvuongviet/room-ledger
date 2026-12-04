import { clearLastRoomCookie } from "@/lib/cookies";
import { createClient as createBrowserClient } from "@/lib/supabase/client";
import type {
  ExpenseAuditLog,
  ExpenseGroupId,
  ExpenseItem,
  ExpenseSplit,
  MyRoomSummary,
  PaymentMethod,
  RoomInfo,
  RoomMember,
} from "@/types";
import type { SupabaseClient } from "@supabase/supabase-js";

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

export interface RoomSnapshotResult {
  room: RoomInfo | null;
  members: RoomMember[] | null;
  expenses: ExpenseItem[] | null;
  roomError: string | null;
  membersError: string | null;
  expensesError: string | null;
}

const MEMBER_COLUMNS =
  "id, room_id, user_id, display_name, role, is_away, away_until, bank_bin, bank_account_no, bank_account_name, left_at, created_at";

const EXPENSE_COLUMNS =
  "id, room_id, cycle_id, paid_by, title, total_amount, receipt_url, spent_at, deleted_at, created_at, expense_splits(id, expense_id, member_id, amount, status, payment_method, paid_at, confirmed_at)";

function mapExpenseRows(rows: RawExpenseRow[]): ExpenseItem[] {
  return rows.map(({ expense_splits, ...rest }) => ({
    ...rest,
    splits: expense_splits ?? [],
  }));
}

export async function fetchRoomSnapshot(
  supabase: SupabaseClient,
  roomId: string,
): Promise<RoomSnapshotResult> {
  const [
    { data: roomData, error: roomErr },
    { data: membersData, error: membersErr },
    { data: cycleData },
    { data: expensesData, error: expensesErr },
  ] = await Promise.all([
    supabase
      .from("rooms")
      .select("id, name, invite_code")
      .eq("id", roomId)
      .maybeSingle(),
    supabase
      .from("room_members")
      .select(MEMBER_COLUMNS)
      .eq("room_id", roomId)
      .order("created_at", { ascending: true }),
    supabase
      .from("settlement_cycles")
      .select("id, status")
      .eq("room_id", roomId)
      .eq("status", "open")
      .limit(1)
      .maybeSingle(),
    supabase
      .from("expenses")
      .select(EXPENSE_COLUMNS)
      .eq("room_id", roomId)
      .is("deleted_at", null)
      .order("spent_at", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  // Open cycle is queried in parallel so snapshot stays fresh without stale closure dependencies
  void cycleData;

  return {
    room: roomData ? (roomData as RoomInfo) : null,
    members: membersData ? (membersData as RoomMember[]) : null,
    expenses: expensesData
      ? mapExpenseRows(expensesData as RawExpenseRow[])
      : null,
    roomError: roomErr ? roomErr.message : null,
    membersError: membersErr ? membersErr.message : null,
    expensesError: expensesErr ? expensesErr.message : null,
  };
}

export async function fetchMyActiveRooms(
  supabase: SupabaseClient,
  userId: string,
): Promise<MyRoomSummary[]> {
  const { data } = await supabase
    .from("room_members")
    .select(
      "room_id, role, display_name, created_at, rooms!inner(id, name, invite_code)",
    )
    .eq("user_id", userId)
    .is("left_at", null)
    .order("created_at", { ascending: false });

  return (data ?? []).map((row) => {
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
}

export async function createExpenseWithSplits(
  supabase: SupabaseClient,
  params: {
    roomId: string;
    paidBy: string;
    title: string;
    totalAmount: number;
    splits: Array<{ member_id: string; amount: number }>;
    category?: ExpenseGroupId;
  },
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("create_expense_with_splits", {
    p_room_id: params.roomId,
    p_paid_by: params.paidBy,
    p_title: params.title,
    p_total_amount: params.totalAmount,
    p_splits: params.splits,
    p_receipt_url: params.category ? `category:${params.category}` : null,
    p_spent_at: new Date().toISOString(),
  });
  return { error: error ? error.message || "Không thể lưu khoản chi." : null };
}

export async function updateSplitPaymentStatus(
  supabase: SupabaseClient,
  params: {
    splitId: string;
    action: "claim" | "confirm" | "reset";
    paymentMethod: PaymentMethod | null;
  },
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("update_split_payment_status", {
    p_split_id: params.splitId,
    p_action: params.action,
    p_payment_method: params.paymentMethod ?? "cash",
  });
  return {
    error: error ? error.message || "Không thể cập nhật trạng thái." : null,
  };
}

export async function softDeleteExpenseRecord(
  supabase: SupabaseClient,
  expenseId: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from("expenses")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", expenseId);
  return {
    error: error ? error.message || "Không thể xóa khoản chi này." : null,
  };
}

export async function fetchExpenseAuditLogs(
  supabase: SupabaseClient,
  expenseId: string,
): Promise<ExpenseAuditLog[]> {
  const { data } = await supabase
    .from("expense_audit_logs")
    .select("*")
    .eq("expense_id", expenseId)
    .order("created_at", { ascending: false });
  return (data as ExpenseAuditLog[] | null) ?? [];
}

export async function updateRoomName(
  supabase: SupabaseClient,
  roomId: string,
  name: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from("rooms")
    .update({ name })
    .eq("id", roomId);
  return {
    error: error ? error.message || "Không thể đổi tên phòng." : null,
  };
}

export async function updateMemberProfile(
  supabase: SupabaseClient,
  memberId: string,
  patch: {
    display_name: string;
    bank_bin: string | null;
    bank_account_no: string | null;
    bank_account_name: string | null;
    is_away: boolean;
    away_until: string | null;
  },
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from("room_members")
    .update(patch)
    .eq("id", memberId);
  return {
    error: error ? error.message || "Không thể lưu thay đổi." : null,
  };
}

export async function leaveRoomById(
  supabase: SupabaseClient,
  roomId: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("leave_room", { p_room_id: roomId });
  return {
    error: error
      ? error.message || "Không thể rời phòng. Vui lòng thử lại."
      : null,
  };
}

export async function signOutAndRedirect(): Promise<void> {
  clearLastRoomCookie();
  const supabase = createBrowserClient();
  await supabase.removeAllChannels();
  await supabase.auth.signOut();
  window.location.replace("/login");
}
