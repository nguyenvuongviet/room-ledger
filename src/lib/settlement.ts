import type {
  ClaimedGroupByPayer,
  ExpenseItem,
  PaySplitItem,
  RoomMember,
  UnpaidGroupByReceiver,
  YearMonth,
} from "@/types";

export type SplitItemView = PaySplitItem;

export interface RoomBalanceResult {
  totalRoomSpend: number;
  balancesByMember: Map<string, number>;
  unsettledExpenses: ExpenseItem[];
}

export interface SettleOverviewResult {
  toPayItems: SplitItemView[];
  toCollectItems: SplitItemView[];
  doneItems: SplitItemView[];
  totalToPay: number;
  totalToCollect: number;
}

export type ExpenseCategoryKey = "food" | "utilities" | "supermarket" | "other";

export interface ExpenseCategoryDef {
  key: ExpenseCategoryKey;
  label: string;
  colorClass: string;
  bgClass: string;
  barClass: string;
  keywords: string[];
}

export const EXPENSE_CATEGORIES: ExpenseCategoryDef[] = [
  {
    key: "food",
    label: "Đi chợ & Ăn uống",
    colorClass: "text-emerald-600",
    bgClass: "bg-emerald-500/15",
    barClass: "bg-emerald-500",
    keywords: [
      "rau",
      "thịt",
      "cá",
      "trứng",
      "gạo",
      "cơm",
      "đồ ăn",
      "chợ",
      "trái cây",
      "bún",
      "phở",
      "nước uống",
      "trà",
      "sữa",
      "mì",
      "bánh",
      "ăn",
    ],
  },
  {
    key: "utilities",
    label: "Điện nước & Cố định",
    colorClass: "text-[#007AFF]",
    bgClass: "bg-sky-500/15",
    barClass: "bg-[#007AFF]",
    keywords: [
      "điện",
      "nước",
      "mạng",
      "wifi",
      "rác",
      "nhà",
      "phòng",
      "gas",
      "tiền trọ",
      "internet",
    ],
  },
  {
    key: "supermarket",
    label: "Siêu thị & Đồ dùng",
    colorClass: "text-amber-600",
    bgClass: "bg-amber-500/15",
    barClass: "bg-amber-500",
    keywords: [
      "siêu thị",
      "bhx",
      "bách hóa",
      "kem đánh răng",
      "xà phòng",
      "giấy",
      "dầu",
      "đồ dùng",
      "nước giặt",
      "bột giặt",
      "nước rửa",
    ],
  },
  {
    key: "other",
    label: "Chi tiêu khác",
    colorClass: "text-slate-600",
    bgClass: "bg-slate-500/15",
    barClass: "bg-slate-400",
    keywords: [],
  },
];

/**
 * Splits an integer VND amount equally among members,
 * distributing any 1-2 VND remainder to the first members so the sum equals totalAmount.
 */
export function splitAmountEqually(
  totalAmount: number,
  memberIds: string[],
): Record<string, number> {
  const result: Record<string, number> = {};
  const count = memberIds.length;

  if (count === 0) {
    return result;
  }

  const total = Math.round(totalAmount);
  const baseShare = Math.trunc(total / count);
  const remainder = total - baseShare * count;
  const step = remainder >= 0 ? 1 : -1;
  const absRemainder = Math.abs(remainder);

  for (let i = 0; i < count; i++) {
    const extra = i < absRemainder ? step : 0;
    result[memberIds[i]] = baseShare + extra;
  }

  return result;
}

/**
 * Calculates total spending, per-member net balances from unconfirmed splits,
 * and filters expenses that still have pending/claimed splits.
 */
export function computeRoomBalances(
  members: RoomMember[],
  expenses: ExpenseItem[],
): RoomBalanceResult {
  const netMap = new Map<string, number>();
  let total = 0;

  for (const m of members) {
    netMap.set(m.id, 0);
  }

  for (const exp of expenses) {
    if (exp.deleted_at) continue;
    total += exp.total_amount;

    for (const split of exp.splits) {
      if (split.status === "confirmed") continue;
      if (split.member_id === exp.paid_by) continue;
      netMap.set(exp.paid_by, (netMap.get(exp.paid_by) ?? 0) + split.amount);
      netMap.set(
        split.member_id,
        (netMap.get(split.member_id) ?? 0) - split.amount,
      );
    }
  }

  const unsettledExpenses = expenses.filter(
    (exp) =>
      !(
        exp.splits.length > 0 &&
        exp.splits.every((s) => s.status === "confirmed")
      ),
  );

  return {
    totalRoomSpend: total,
    balancesByMember: netMap,
    unsettledExpenses,
  };
}

/**
 * Groups room expense splits into "to pay", "to collect", and "done" buckets
 * relative to the current member.
 */
export function computeSettleOverview(
  expenses: ExpenseItem[],
  currentMemberId: string,
): SettleOverviewResult {
  const toPay: SplitItemView[] = [];
  const toCollect: SplitItemView[] = [];
  const done: SplitItemView[] = [];
  let sumPay = 0;
  let sumCollect = 0;

  for (const expense of expenses) {
    if (expense.deleted_at) continue;

    for (const split of expense.splits) {
      if (split.member_id === expense.paid_by) continue;

      if (split.member_id === currentMemberId) {
        if (split.status === "confirmed") {
          done.push({ split, expense });
        } else {
          toPay.push({ split, expense });
          sumPay += split.amount;
        }
      } else if (expense.paid_by === currentMemberId) {
        if (split.status === "confirmed") {
          done.push({ split, expense });
        } else {
          toCollect.push({ split, expense });
          sumCollect += split.amount;
        }
      }
    }
  }

  return {
    toPayItems: toPay,
    toCollectItems: toCollect,
    doneItems: done,
    totalToPay: sumPay,
    totalToCollect: sumCollect,
  };
}

/**
 * Groups current member's unpaid splits (`status === "unpaid"`) by receiver (`paid_by`).
 */
export function groupUnpaidSplitsByReceiver(
  expenses: ExpenseItem[],
  members: RoomMember[],
  currentMemberId: string,
): UnpaidGroupByReceiver[] {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const groups = new Map<string, UnpaidGroupByReceiver>();

  for (const expense of expenses) {
    if (expense.deleted_at) continue;
    for (const split of expense.splits) {
      if (split.member_id !== currentMemberId) continue;
      if (split.member_id === expense.paid_by) continue;
      if (split.status !== "unpaid") continue;

      const receiverId = expense.paid_by;
      const existing = groups.get(receiverId);
      if (existing) {
        existing.items.push({ split, expense });
        existing.totalAmount += split.amount;
      } else {
        groups.set(receiverId, {
          receiverId,
          receiver: memberMap.get(receiverId),
          items: [{ split, expense }],
          totalAmount: split.amount,
        });
      }
    }
  }

  return Array.from(groups.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount,
  );
}

/**
 * Groups debtor splits awaiting confirmation (`status === "claimed"`) by debtor (`split.member_id`).
 */
export function groupClaimedSplitsByPayer(
  expenses: ExpenseItem[],
  members: RoomMember[],
  currentMemberId: string,
): ClaimedGroupByPayer[] {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const groups = new Map<string, ClaimedGroupByPayer>();

  for (const expense of expenses) {
    if (expense.deleted_at || expense.paid_by !== currentMemberId) continue;
    for (const split of expense.splits) {
      if (split.member_id === currentMemberId) continue;
      if (split.status !== "claimed") continue;

      const payerId = split.member_id;
      const existing = groups.get(payerId);
      if (existing) {
        existing.items.push({ split, expense });
        existing.totalAmount += split.amount;
      } else {
        groups.set(payerId, {
          payerId,
          payer: memberMap.get(payerId),
          items: [{ split, expense }],
          totalAmount: split.amount,
        });
      }
    }
  }

  return Array.from(groups.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount,
  );
}

export function classifyExpense(title: string): ExpenseCategoryKey {
  const lower = title.toLowerCase();
  for (const cat of EXPENSE_CATEGORIES) {
    if (cat.key === "other") continue;
    if (cat.keywords.some((kw) => lower.includes(kw))) {
      return cat.key;
    }
  }
  return "other";
}

export function shiftMonth(ym: YearMonth, delta: number): YearMonth {
  const totalMonths = ym.year * 12 + (ym.month - 1) + delta;
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  return { year, month };
}

export function getMonthKey(ym: YearMonth): string {
  return `${ym.year}-${String(ym.month).padStart(2, "0")}`;
}

export function getExpenseYearMonth(exp: ExpenseItem): YearMonth | null {
  const d = new Date(exp.spent_at || exp.created_at);
  if (Number.isNaN(d.getTime())) return null;
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function groupExpensesByMonth(
  expenses: ExpenseItem[],
): Map<string, ExpenseItem[]> {
  const map = new Map<string, ExpenseItem[]>();
  for (const exp of expenses) {
    if (exp.deleted_at) continue;
    const ym = getExpenseYearMonth(exp);
    if (!ym) continue;
    const key = getMonthKey(ym);
    const list = map.get(key) ?? [];
    list.push(exp);
    map.set(key, list);
  }
  return map;
}

export function computeMonthlyStats(params: {
  activeExpenses: ExpenseItem[];
  prevExpenses: ExpenseItem[];
  members: RoomMember[];
  currentMemberId: string;
  activeYM: YearMonth;
  isCurrentMonth: boolean;
  currentDay: number | null | undefined;
}) {
  const {
    activeExpenses,
    prevExpenses,
    members,
    currentMemberId,
    activeYM,
    isCurrentMonth,
    currentDay,
  } = params;

  let totalRoomSpend = 0;
  let myShare = 0;
  let myPaid = 0;

  for (const exp of activeExpenses) {
    totalRoomSpend += exp.total_amount;
    if (exp.paid_by === currentMemberId) {
      myPaid += exp.total_amount;
    }
    for (const s of exp.splits) {
      if (s.member_id === currentMemberId) {
        myShare += s.amount;
      }
    }
  }

  let prevRoomSpend = 0;
  for (const exp of prevExpenses) {
    prevRoomSpend += exp.total_amount;
  }

  const pctDelta =
    prevRoomSpend > 0
      ? Math.round(((totalRoomSpend - prevRoomSpend) / prevRoomSpend) * 100)
      : null;

  const daysElapsed = isCurrentMonth
    ? Math.max(currentDay ?? 1, 1)
    : new Date(activeYM.year, activeYM.month, 0).getDate();

  const dailyAverage = Math.round(totalRoomSpend / daysElapsed);

  const catTotals = new Map<ExpenseCategoryKey, number>();
  for (const c of EXPENSE_CATEGORIES) catTotals.set(c.key, 0);

  for (const exp of activeExpenses) {
    const cat = classifyExpense(exp.title);
    catTotals.set(cat, (catTotals.get(cat) ?? 0) + exp.total_amount);
  }

  const categoryStats = EXPENSE_CATEGORIES.map((cat) => {
    const amount = catTotals.get(cat.key) ?? 0;
    const pct =
      totalRoomSpend > 0 ? Math.round((amount / totalRoomSpend) * 100) : 0;
    return { ...cat, amount, pct };
  }).sort((a, b) => b.amount - a.amount);

  const paidMap = new Map<string, number>();
  const usedMap = new Map<string, number>();
  for (const m of members) {
    paidMap.set(m.id, 0);
    usedMap.set(m.id, 0);
  }

  for (const exp of activeExpenses) {
    paidMap.set(
      exp.paid_by,
      (paidMap.get(exp.paid_by) ?? 0) + exp.total_amount,
    );
    for (const s of exp.splits) {
      usedMap.set(s.member_id, (usedMap.get(s.member_id) ?? 0) + s.amount);
    }
  }

  const maxPaid = Math.max(...members.map((m) => paidMap.get(m.id) ?? 0), 1);
  const memberRows = members
    .map((m) => ({
      member: m,
      paid: paidMap.get(m.id) ?? 0,
      used: usedMap.get(m.id) ?? 0,
    }))
    .filter((r) => !r.member.left_at || r.paid > 0 || r.used > 0)
    .sort((a, b) => b.paid - a.paid);

  return {
    totalRoomSpend,
    prevRoomSpend,
    pctDelta,
    myShare,
    myPaid,
    dailyAverage,
    categoryStats,
    memberStats: { rows: memberRows, maxPaid },
  };
}
