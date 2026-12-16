import { clearLastRoomCookie } from "@/lib/cookies";
import {
  compareYearMonth,
  formatYearMonthKey,
  parseCycleYearMonth,
} from "@/lib/date";
import { createClient as createBrowserClient } from "@/lib/supabase/client";
import type {
  CyclePendingSummary,
  ExpenseAuditLog,
  ExpenseGroupId,
  ExpenseItem,
  ExpenseSplit,
  MyRoomSummary,
  PaymentMethod,
  RoomInfo,
  RoomMember,
  SettlementCycle,
  SettlementTransfer,
  TransferStatus,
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

interface RawSummaryExpenseRow {
  id: string;
  cycle_id: string;
  paid_by: string;
  total_amount: number;
  spent_at: string;
  created_at: string;
  expense_splits?: Array<{
    member_id: string;
    status: ExpenseSplit["status"];
  }>;
}

interface RoomSnapshotResult {
  room: RoomInfo | null;
  members: RoomMember[] | null;
  cycles: SettlementCycle[];
  activeCycleId: string;
  expenses: ExpenseItem[] | null;
  transfers: SettlementTransfer[];
  cyclePendingSummaries: Record<string, CyclePendingSummary>;
  monthlyTotalsByKey: Record<string, number>;
  rolledOver: boolean;
  roomError: string | null;
  membersError: string | null;
  expensesError: string | null;
}

const MEMBER_COLUMNS =
  "id, room_id, user_id, display_name, role, is_away, away_until, bank_bin, bank_account_no, bank_account_name, left_at, created_at";

const CYCLE_COLUMNS = "id, room_id, name, status, closed_at, created_at";

const EXPENSE_COLUMNS =
  "id, room_id, cycle_id, paid_by, title, total_amount, receipt_url, spent_at, deleted_at, created_at, expense_splits(id, expense_id, member_id, amount, status, payment_method, paid_at, confirmed_at)";

function mapExpenseRows(rows: RawExpenseRow[]): ExpenseItem[] {
  return rows.map(({ expense_splits, ...rest }) => ({
    ...rest,
    splits: expense_splits ?? [],
  }));
}

function sortCyclesNewestFirst(cycles: SettlementCycle[]): SettlementCycle[] {
  return [...cycles].sort((a, b) => {
    const ymDiff = compareYearMonth(
      parseCycleYearMonth(b.name, b.created_at),
      parseCycleYearMonth(a.name, a.created_at),
    );
    if (ymDiff !== 0) return ymDiff;
    if (a.status === "open" && b.status !== "open") return -1;
    if (b.status === "open" && a.status !== "open") return 1;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

function buildCycleSummaries(
  summaryRows: RawSummaryExpenseRow[],
  cycles: SettlementCycle[],
  currentMemberId: string | null,
): {
  cyclePendingSummaries: Record<string, CyclePendingSummary>;
  monthlyTotalsByKey: Record<string, number>;
} {
  const cycleMap = new Map(cycles.map((c) => [c.id, c]));
  const cyclePendingSummaries: Record<string, CyclePendingSummary> = {};
  const monthlyTotalsByKey: Record<string, number> = {};

  for (const cycle of cycles) {
    cyclePendingSummaries[cycle.id] = {
      cycleId: cycle.id,
      roomPendingCount: 0,
      myPendingCount: 0,
      myPayCount: 0,
      myCollectCount: 0,
    };
  }

  for (const row of summaryRows) {
    const cycle = cycleMap.get(row.cycle_id);
    if (cycle) {
      const ym = parseCycleYearMonth(cycle.name, cycle.created_at);
      const ymKey = formatYearMonthKey(ym);
      monthlyTotalsByKey[ymKey] =
        (monthlyTotalsByKey[ymKey] ?? 0) + row.total_amount;
    }

    const summary = cyclePendingSummaries[row.cycle_id];
    if (!summary) continue;

    for (const split of row.expense_splits ?? []) {
      if (split.member_id === row.paid_by) continue;
      if (split.status === "confirmed") continue;

      summary.roomPendingCount += 1;

      if (currentMemberId) {
        if (split.member_id === currentMemberId) {
          summary.myPendingCount += 1;
          summary.myPayCount += 1;
        } else if (row.paid_by === currentMemberId) {
          summary.myPendingCount += 1;
          summary.myCollectCount += 1;
        }
      }
    }
  }

  return { cyclePendingSummaries, monthlyTotalsByKey };
}

async function ensureCurrentMonthCycle(
  supabase: SupabaseClient,
  roomId: string,
): Promise<{ cycleId: string | null; rolledOver: boolean }> {
  try {
    const { data, error } = await supabase.rpc("ensure_current_month_cycle", {
      p_room_id: roomId,
    });
    if (error || !data || typeof data !== "object") {
      return { cycleId: null, rolledOver: false };
    }
    const payload = data as { cycle_id?: string; rolled_over?: boolean };
    return {
      cycleId: payload.cycle_id ?? null,
      rolledOver: Boolean(payload.rolled_over),
    };
  } catch {
    return { cycleId: null, rolledOver: false };
  }
}

export async function fetchExpensesForCycle(
  supabase: SupabaseClient,
  roomId: string,
  cycleId: string,
): Promise<{ expenses: ExpenseItem[] | null; error: string | null }> {
  if (!cycleId) {
    return { expenses: [], error: null };
  }

  const { data, error } = await supabase
    .from("expenses")
    .select(EXPENSE_COLUMNS)
    .eq("room_id", roomId)
    .eq("cycle_id", cycleId)
    .is("deleted_at", null)
    .order("spent_at", { ascending: false })
    .order("created_at", { ascending: false });

  return {
    expenses: data ? mapExpenseRows(data as RawExpenseRow[]) : null,
    error: error ? error.message : null,
  };
}

export async function fetchTransfersForCycle(
  supabase: SupabaseClient,
  cycleId: string,
): Promise<SettlementTransfer[]> {
  if (!cycleId) return [];
  const { data, error } = await supabase
    .from("settlement_transfers")
    .select(
      "id, cycle_id, from_member_id, to_member_id, amount, transfer_code, status, proof_url, updated_at",
    )
    .eq("cycle_id", cycleId)
    .order("updated_at", { ascending: false });

  if (error || !data) return [];
  return data as SettlementTransfer[];
}

export async function fetchRoomSnapshot(
  supabase: SupabaseClient,
  roomId: string,
  options?: {
    selectedCycleId?: string | null;
    currentMemberId?: string | null;
    currentUserId?: string | null;
    runRollover?: boolean;
  },
): Promise<RoomSnapshotResult> {
  let rolledOver = false;
  if (options?.runRollover !== false) {
    const rolloverRes = await ensureCurrentMonthCycle(supabase, roomId);
    rolledOver = rolloverRes.rolledOver;
  }

  const [
    { data: roomData, error: roomErr },
    { data: membersData, error: membersErr },
    { data: cyclesData },
    { data: summaryRowsData },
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
      .select(CYCLE_COLUMNS)
      .eq("room_id", roomId)
      .order("created_at", { ascending: false }),
    supabase
      .from("expenses")
      .select(
        "id, cycle_id, paid_by, total_amount, spent_at, created_at, expense_splits(member_id, status)",
      )
      .eq("room_id", roomId)
      .is("deleted_at", null),
  ]);

  const members = membersData ? (membersData as RoomMember[]) : null;
  const sortedCycles = sortCyclesNewestFirst(
    (cyclesData as SettlementCycle[] | null) ?? [],
  );
  const openCycle =
    sortedCycles.find((c) => c.status === "open") ?? sortedCycles[0] ?? null;

  const requestedCycleId = options?.selectedCycleId;
  const hasRequestedCycle =
    Boolean(requestedCycleId) &&
    sortedCycles.some((c) => c.id === requestedCycleId);
  const activeCycleId = hasRequestedCycle
    ? requestedCycleId!
    : (openCycle?.id ?? "");

  const [{ expenses, error: expensesErr }, transfers] = await Promise.all([
    fetchExpensesForCycle(supabase, roomId, activeCycleId),
    fetchTransfersForCycle(supabase, activeCycleId),
  ]);

  const resolvedCurrentMemberId =
    options?.currentMemberId ??
    (options?.currentUserId && members
      ? (members.find((m) => m.user_id === options.currentUserId)?.id ?? null)
      : null);

  const { cyclePendingSummaries, monthlyTotalsByKey } = buildCycleSummaries(
    (summaryRowsData as RawSummaryExpenseRow[] | null) ?? [],
    sortedCycles,
    resolvedCurrentMemberId,
  );

  return {
    room: roomData ? (roomData as RoomInfo) : null,
    members,
    cycles: sortedCycles,
    activeCycleId,
    expenses,
    transfers,
    cyclePendingSummaries,
    monthlyTotalsByKey,
    rolledOver,
    roomError: roomErr ? roomErr.message : null,
    membersError: membersErr ? membersErr.message : null,
    expensesError: expensesErr,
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
    spentAt?: string;
  },
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("create_expense_with_splits", {
    p_room_id: params.roomId,
    p_paid_by: params.paidBy,
    p_title: params.title,
    p_total_amount: params.totalAmount,
    p_splits: params.splits,
    p_receipt_url: params.category ? `category:${params.category}` : null,
    p_spent_at: params.spentAt ?? null,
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

function isMissingPairwiseRpcError(error: {
  code?: string;
  message?: string;
}): boolean {
  const msg = error.message ?? "";
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    (msg.includes("settle_pairwise_net_splits") &&
      (msg.includes("schema cache") ||
        msg.includes("Could not find") ||
        msg.includes("does not exist")))
  );
}

/**
- Settles a pairwise net balance atomically via `settle_pairwise_net_splits`.
- Never falls back to per-split writes because partial settlement would leave
- the pair in an inconsistent state.
 */
export async function settlePairwiseNetSplits(
  supabase: SupabaseClient,
  params: {
    roomId: string;
    counterpartMemberId: string;
    splitIds: string[];
    action: "claim" | "confirm" | "revert";
    paymentMethod?: PaymentMethod | null;
  },
): Promise<{ updatedCount: number; error: string | null }> {
  if (params.splitIds.length === 0) {
    return { updatedCount: 0, error: null };
  }

  const { data, error } = await supabase.rpc("settle_pairwise_net_splits", {
    p_room_id: params.roomId,
    p_counterpart_member_id: params.counterpartMemberId,
    p_split_ids: params.splitIds,
    p_action: params.action,
    p_payment_method: params.paymentMethod ?? null,
  });

  if (!error) {
    return {
      updatedCount: typeof data === "number" ? data : params.splitIds.length,
      error: null,
    };
  }

  if (!isMissingPairwiseRpcError(error)) {
    return {
      updatedCount: 0,
      error: error.message || "Không thể cập nhật bù trừ công nợ.",
    };
  }

  return {
    updatedCount: 0,
    error:
      "Cần cập nhật RPC settle_pairwise_net_splits trong Supabase trước khi chốt bù trừ.",
  };
}

export async function updateLegacyTransferStatus(
  supabase: SupabaseClient,
  params: {
    transferId: string;
    status: TransferStatus;
  },
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from("settlement_transfers")
    .update({
      status: params.status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.transferId);

  return {
    error: error
      ? error.message || "Không thể cập nhật lệnh chuyển khoản."
      : null,
  };
}

export async function softDeleteExpenseRecord(
  supabase: SupabaseClient,
  expenseId: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("soft_delete_expense", {
    p_expense_id: expenseId,
  });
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
