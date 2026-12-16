"use client";

import { splitAmountEqually } from "@/lib/finance";
import { formatVND } from "@/lib/format";
import {
  RPC_TIMEOUT_MESSAGE,
  isRpcTimeoutError,
  withRpcTimeout,
} from "@/lib/offline";
import { triggerPushNotification } from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import { createExpenseWithSplits } from "@/lib/supabase/room-service";
import type { ExpenseGroupId } from "@/types";

export interface ExpenseBatchInputItem {
  title: string;
  amount: number;
  groupId: ExpenseGroupId;
}

export interface SubmitExpenseBatchParams {
  roomId: string;
  roomName?: string;
  paidBy: string;
  currentMemberId: string;
  currentMemberName: string;
  payerName: string;
  items: ExpenseBatchInputItem[];
  spentAt?: string;
  selectedIds: string[];
  splitMode: "equal" | "custom";
  customAmounts: Record<string, number>;
}

export interface SubmitExpenseBatchResult {
  succeededCount: number;
  failedCount: number;
  error: string | null;
  timedOut: boolean;
}

/**
 * Submits one or more expense items cleanly via `create_expense_with_splits`,
 * enforcing a 15s RPC timeout and sending consolidated Web Push alerts per debtor.
 */
export async function submitExpenseBatch({
  roomId,
  roomName,
  paidBy,
  currentMemberId,
  currentMemberName,
  payerName,
  items,
  spentAt,
  selectedIds,
  splitMode,
  customAmounts,
}: SubmitExpenseBatchParams): Promise<SubmitExpenseBatchResult> {
  if (items.length === 0 || selectedIds.length === 0) {
    return { succeededCount: 0, failedCount: 0, error: null, timedOut: false };
  }

  const supabase = createClient();
  const isMultiMode = items.length > 1;
  const effectiveMode = isMultiMode ? "equal" : splitMode;

  const cleanRoomName = roomName?.trim() || "";
  const roomPrefix = cleanRoomName ? `[${cleanRoomName}] ` : "";
  const roomDestination = cleanRoomName
    ? `sổ phòng ${cleanRoomName}`
    : "sổ phòng";

  try {
    const settled = await withRpcTimeout(
      Promise.allSettled(
        items.map(async (item) => {
          const splitsMap =
            effectiveMode === "custom"
              ? customAmounts
              : splitAmountEqually(item.amount, selectedIds);

          const pSplits = selectedIds.map((memberId) => ({
            member_id: memberId,
            amount: Math.round(splitsMap[memberId] ?? 0),
          }));

          const { error: rpcError } = await createExpenseWithSplits(supabase, {
            roomId,
            paidBy,
            title: item.title.trim(),
            totalAmount: Math.round(item.amount),
            splits: pSplits,
            category: item.groupId,
            spentAt,
          });

          if (rpcError) {
            throw new Error(rpcError);
          }

          return {
            title: item.title.trim(),
            amount: Math.round(item.amount),
            pSplits,
          };
        }),
      ),
    );

    const succeededItems: Array<{
      title: string;
      amount: number;
      pSplits: Array<{ member_id: string; amount: number }>;
    }> = [];
    let firstError: string | null = null;

    for (const res of settled) {
      if (res.status === "fulfilled") {
        succeededItems.push(res.value);
      } else if (!firstError) {
        firstError =
          res.reason instanceof Error
            ? res.reason.message
            : "Không thể lưu khoản chi.";
      }
    }

    const failedCount = items.length - succeededItems.length;
    if (succeededItems.length === 0) {
      return {
        succeededCount: 0,
        failedCount,
        error: firstError || "Không thể lưu khoản chi. Vui lòng thử lại.",
        timedOut: false,
      };
    }

    const totalOwedByMember = new Map<string, number>();
    let totalSuccessAmount = 0;

    for (const saved of succeededItems) {
      totalSuccessAmount += saved.amount;
      for (const split of saved.pSplits) {
        if (
          split.amount > 0 &&
          split.member_id !== paidBy &&
          split.member_id !== currentMemberId
        ) {
          totalOwedByMember.set(
            split.member_id,
            (totalOwedByMember.get(split.member_id) ?? 0) + split.amount,
          );
        }
      }
    }

    const itemCount = succeededItems.length;
    const previewTitles =
      itemCount <= 3
        ? succeededItems.map((i) => i.title).join(", ")
        : `${succeededItems
            .slice(0, 2)
            .map((i) => i.title)
            .join(", ")} +${itemCount - 2} món`;

    for (const [debtorId, totalOwed] of totalOwedByMember.entries()) {
      if (itemCount === 1) {
        triggerPushNotification({
          roomId,
          targetMemberIds: [debtorId],
          title: `${roomPrefix}${payerName} vừa ghi khoản chi mới`,
          body: `${succeededItems[0].title} • Phần bạn cần trả: ${formatVND(totalOwed)}`,
          url: `/room/${roomId}`,
          tag: `expense-new-${roomId}`,
        });
      } else {
        triggerPushNotification({
          roomId,
          targetMemberIds: [debtorId],
          title: `${roomPrefix}${payerName} vừa thêm ${itemCount} khoản chi mới`,
          body: `${previewTitles} • Tổng phần bạn cần trả: ${formatVND(totalOwed)}`,
          url: `/room/${roomId}/settle?tab=pay`,
          tag: `expense-batch-${roomId}`,
        });
      }
    }

    if (paidBy !== currentMemberId) {
      triggerPushNotification({
        roomId,
        targetMemberIds: [paidBy],
        title:
          itemCount === 1
            ? `${roomPrefix}${currentMemberName} vừa ghi hộ khoản bạn đã ứng`
            : `${roomPrefix}${currentMemberName} vừa ghi hộ ${itemCount} khoản bạn đã ứng`,
        body:
          itemCount === 1
            ? `${succeededItems[0].title} (${formatVND(totalSuccessAmount)}) — Đã thêm vào ${roomDestination}`
            : `${previewTitles} (${formatVND(totalSuccessAmount)}) — Đã thêm vào ${roomDestination}`,
        url: `/room/${roomId}`,
        tag: `expense-payer-${roomId}`,
      });
    }

    return {
      succeededCount: succeededItems.length,
      failedCount,
      error:
        failedCount > 0
          ? `Đã lưu ${succeededItems.length}/${items.length} khoản. Có ${failedCount} khoản bị lỗi.`
          : null,
      timedOut: false,
    };
  } catch (err) {
    if (isRpcTimeoutError(err)) {
      return {
        succeededCount: 0,
        failedCount: items.length,
        error: RPC_TIMEOUT_MESSAGE,
        timedOut: true,
      };
    }
    return {
      succeededCount: 0,
      failedCount: items.length,
      error: "Có lỗi kết nối xảy ra. Vui lòng thử lại.",
      timedOut: false,
    };
  }
}
