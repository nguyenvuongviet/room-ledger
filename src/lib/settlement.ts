export interface MemberBalance {
  memberId: string;
  /** Positive = creditor (owed money), Negative = debtor (owes money). */
  balance: number;
}

export interface SettlementTransfer {
  from: string;
  to: string;
  amount: number;
}

/**
 * Greedy Two-Pointer debt simplification algorithm.
 * Minimizes the number of transfers to at most N - 1 for N participants.
 */
export function simplifyDebts(balances: MemberBalance[]): SettlementTransfer[] {
  const debtors: Array<{ memberId: string; amount: number }> = [];
  const creditors: Array<{ memberId: string; amount: number }> = [];

  for (const item of balances) {
    const rounded = Math.round(item.balance);
    if (rounded < 0) {
      debtors.push({ memberId: item.memberId, amount: Math.abs(rounded) });
    } else if (rounded > 0) {
      creditors.push({ memberId: item.memberId, amount: rounded });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transferAmount = Math.min(debtor.amount, creditor.amount);

    if (transferAmount > 0) {
      transfers.push({
        from: debtor.memberId,
        to: creditor.memberId,
        amount: transferAmount,
      });
    }

    debtor.amount -= transferAmount;
    creditor.amount -= transferAmount;

    if (debtor.amount === 0) i++;
    if (creditor.amount === 0) j++;
  }

  return transfers;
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
