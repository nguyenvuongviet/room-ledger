import { EXPENSE_GROUPS, classifyExpenseGroup } from "@/lib/categories";
import type {
  ExpenseGroupId,
  ExpenseItem,
  ExpenseSplit,
  PaySplitItem,
  ReceivableGroupByDebtor,
  RoomMember,
  UnpaidGroupByReceiver,
  YearMonth,
} from "@/types";

interface RoomBalanceResult {
  totalRoomSpend: number;
  balancesByMember: Map<string, number>;
  unsettledExpenses: ExpenseItem[];
}

interface SettleOverviewResult {
  toPayItems: PaySplitItem[];
  toCollectItems: PaySplitItem[];
  doneItems: PaySplitItem[];
  totalToPay: number;
  totalToCollect: number;
}

export interface ExpensePersonalImpact {
  isPayer: boolean;
  mySplit: ExpenseSplit | undefined;
  totalSplitsCount: number;
  paidCount: number;
  isAllSettled: boolean;
  remainingToCollect: number;
  claimedCount: number;
  isMyUnpaid: boolean;
  isMyClaimed: boolean;
}

export interface ExpenseActionSummary {
  myTotalUnpaid: number;
  myUnpaidCount: number;
  myPendingApproveCount: number;
}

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
 * Summarizes personal action counts and unpaid debt across a cycle's active expenses.
 */
export function getExpenseActionSummary(
  expenses: ExpenseItem[],
  currentMemberId: string,
): ExpenseActionSummary {
  let myTotalUnpaid = 0;
  let myUnpaidCount = 0;
  let myPendingApproveCount = 0;

  for (const exp of expenses) {
    if (exp.deleted_at) continue;
    for (const s of exp.splits) {
      if (s.member_id === exp.paid_by) continue;
      if (
        exp.paid_by !== currentMemberId &&
        s.member_id === currentMemberId &&
        s.status === "unpaid"
      ) {
        myTotalUnpaid += s.amount;
        myUnpaidCount += 1;
      } else if (exp.paid_by === currentMemberId && s.status === "claimed") {
        myPendingApproveCount += 1;
      }
    }
  }

  return { myTotalUnpaid, myUnpaidCount, myPendingApproveCount };
}

/**
 * Computes the personal-first settlement status of one expense for `currentMemberId`.
 */
export function getExpensePersonalImpact(
  expense: ExpenseItem,
  currentMemberId: string,
): ExpensePersonalImpact {
  const isPayer = expense.paid_by === currentMemberId;
  const totalSplitsCount = expense.splits.length;
  const paidCount = expense.splits.filter(
    (s) => s.status === "confirmed",
  ).length;
  const isAllSettled = totalSplitsCount > 0 && paidCount === totalSplitsCount;
  const mySplit = expense.splits.find((s) => s.member_id === currentMemberId);

  const remainingToCollect = isPayer
    ? expense.splits.reduce(
        (sum, s) =>
          s.member_id !== currentMemberId && s.status !== "confirmed"
            ? sum + s.amount
            : sum,
        0,
      )
    : 0;

  const claimedCount = isPayer
    ? expense.splits.filter(
        (s) => s.member_id !== currentMemberId && s.status === "claimed",
      ).length
    : 0;

  const isMyUnpaid = !isPayer && mySplit?.status === "unpaid";
  const isMyClaimed = !isPayer && mySplit?.status === "claimed";

  return {
    isPayer,
    mySplit,
    totalSplitsCount,
    paidCount,
    isAllSettled,
    remainingToCollect,
    claimedCount,
    isMyUnpaid,
    isMyClaimed,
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
  const toPay: PaySplitItem[] = [];
  const toCollect: PaySplitItem[] = [];
  const done: PaySplitItem[] = [];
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
 * Groups debtor splits awaiting collection (`status === "claimed"` or `"unpaid"`)
 * by debtor (`split.member_id`), sorting claimed-pending debtors to the top.
 */
export function groupReceivablesByDebtor(
  expenses: ExpenseItem[],
  members: RoomMember[],
  currentMemberId: string,
): ReceivableGroupByDebtor[] {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const groups = new Map<string, ReceivableGroupByDebtor>();

  for (const expense of expenses) {
    if (expense.deleted_at || expense.paid_by !== currentMemberId) continue;
    for (const split of expense.splits) {
      if (split.member_id === currentMemberId) continue;
      if (split.status !== "claimed" && split.status !== "unpaid") continue;

      const debtorId = split.member_id;
      let group = groups.get(debtorId);
      if (!group) {
        group = {
          debtorId,
          debtor: memberMap.get(debtorId),
          claimedSplits: [],
          claimedTotal: 0,
          unpaidSplits: [],
          unpaidTotal: 0,
          allPendingSplits: [],
          pendingTotal: 0,
        };
        groups.set(debtorId, group);
      }

      if (split.status === "claimed") {
        group.claimedSplits.push({ split, expense });
        group.claimedTotal += split.amount;
      } else {
        group.unpaidSplits.push({ split, expense });
        group.unpaidTotal += split.amount;
      }
      group.pendingTotal += split.amount;
    }
  }

  for (const group of groups.values()) {
    group.allPendingSplits = [...group.claimedSplits, ...group.unpaidSplits];
  }

  return Array.from(groups.values()).sort((a, b) => {
    const aHasClaimed = a.claimedSplits.length > 0 ? 1 : 0;
    const bHasClaimed = b.claimedSplits.length > 0 ? 1 : 0;
    if (aHasClaimed !== bHasClaimed) {
      return bHasClaimed - aHasClaimed;
    }
    if (aHasClaimed && a.claimedTotal !== b.claimedTotal) {
      return b.claimedTotal - a.claimedTotal;
    }
    return b.pendingTotal - a.pendingTotal;
  });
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

export function computeMonthlyStats(params: {
  activeExpenses: ExpenseItem[];
  prevExpenses: ExpenseItem[];
  prevRoomSpendOverride?: number;
  members: RoomMember[];
  currentMemberId: string;
  activeYM: YearMonth;
  isCurrentMonth: boolean;
  currentDay: number | null | undefined;
}) {
  const {
    activeExpenses,
    prevExpenses,
    prevRoomSpendOverride,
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
  if (typeof prevRoomSpendOverride === "number") {
    prevRoomSpend = prevRoomSpendOverride;
  } else {
    for (const exp of prevExpenses) {
      prevRoomSpend += exp.total_amount;
    }
  }

  const pctDelta =
    prevRoomSpend > 0
      ? Math.round(((totalRoomSpend - prevRoomSpend) / prevRoomSpend) * 100)
      : null;

  const daysElapsed = isCurrentMonth
    ? Math.max(currentDay ?? 1, 1)
    : new Date(activeYM.year, activeYM.month, 0).getDate();

  const dailyAverage = Math.round(totalRoomSpend / daysElapsed);

  const catTotals = new Map<ExpenseGroupId, number>();
  const catCounts = new Map<ExpenseGroupId, number>();
  for (const g of EXPENSE_GROUPS) {
    catTotals.set(g.id, 0);
    catCounts.set(g.id, 0);
  }

  for (const exp of activeExpenses) {
    const groupId = classifyExpenseGroup(exp);
    catTotals.set(groupId, (catTotals.get(groupId) ?? 0) + exp.total_amount);
    catCounts.set(groupId, (catCounts.get(groupId) ?? 0) + 1);
  }

  const categoryStats = EXPENSE_GROUPS.map((group) => {
    const amount = catTotals.get(group.id) ?? 0;
    const count = catCounts.get(group.id) ?? 0;
    const pct =
      totalRoomSpend > 0 ? Math.round((amount / totalRoomSpend) * 100) : 0;
    return { ...group, amount, count, pct };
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
