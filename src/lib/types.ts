export interface RoomInfo {
  id: string;
  name: string;
  invite_code: string;
}

export interface MyRoomSummary {
  id: string;
  name: string;
  invite_code: string;
  role: string;
  display_name: string;
}

export interface RoomMember {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  role: string;
  is_away: boolean;
  away_until: string | null;
  bank_bin: string | null;
  bank_account_no: string | null;
  bank_account_name: string | null;
  left_at: string | null;
  created_at: string;
}

export interface SettlementCycle {
  id: string;
  room_id: string;
  name: string;
  status: "open" | "settling" | "closed";
  closed_at: string | null;
  created_at: string;
}

export type SplitStatus = "unpaid" | "claimed" | "confirmed";
export type PaymentMethod = "bank" | "momo" | "cash";

export interface ExpenseSplit {
  id: string;
  expense_id: string;
  member_id: string;
  amount: number;
  status: SplitStatus;
  payment_method: PaymentMethod | null;
  paid_at: string | null;
  confirmed_at: string | null;
}

export interface ExpenseItem {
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
  splits: ExpenseSplit[];
}

export interface ExpenseAuditLog {
  id: string;
  expense_id: string;
  actor_member_id: string;
  action: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export interface SettlementTransferRecord {
  id: string;
  cycle_id: string;
  from_member_id: string;
  to_member_id: string;
  amount: number;
  transfer_code: string;
  status: "pending" | "claimed" | "confirmed";
  proof_url: string | null;
  updated_at: string;
}
