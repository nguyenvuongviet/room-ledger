"use client";

import { formatPaymentMethod, formatVND } from "@/lib/format";
import {
  RPC_TIMEOUT_MESSAGE,
  isRpcTimeoutError,
  withRpcTimeout,
} from "@/lib/offline";
import { triggerPushNotification } from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import {
  settlePairwiseNetSplits,
  softDeleteExpenseRecord,
  updateLegacyTransferStatus,
  updateSplitPaymentStatus,
} from "@/lib/supabase/room-service";
import type {
  ExpenseItem,
  ExpenseSplit,
  PairwiseNetDebt,
  PaymentMethod,
  RoomMember,
  SettlementTransfer,
  SplitStatus,
} from "@/types";
import {
  useCallback,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";

export interface ProviderActionResult {
  error: string | null;
}

export interface BatchSplitActionResult {
  error: string | null;
  succeededIds: string[];
  failedCount: number;
}

interface UseRoomSettlementActionsParams {
  roomId: string;
  currentMember: RoomMember;
  expenses: ExpenseItem[];
  setExpenses: Dispatch<SetStateAction<ExpenseItem[]>>;
  transfers: SettlementTransfer[];
  setTransfers: Dispatch<SetStateAction<SettlementTransfer[]>>;
  refreshRef: MutableRefObject<() => Promise<void>>;
  notifyRoomUpdated: (reason?: string) => void;
}

export function useRoomSettlementActions({
  roomId,
  currentMember,
  expenses,
  setExpenses,
  transfers,
  setTransfers,
  refreshRef,
  notifyRoomUpdated,
}: UseRoomSettlementActionsParams) {
  const splitInFlightRef = useRef<Set<string>>(new Set());
  const batchInFlightRef = useRef(false);
  const deleteInFlightRef = useRef(false);

  const optimisticUpdateSplitStatus = useCallback(
    async (
      splitId: string,
      action: "claim" | "confirm" | "reset",
      paymentMethod: PaymentMethod | null = "cash",
      methodDisplayLabel?: string,
    ): Promise<ProviderActionResult> => {
      if (splitInFlightRef.current.has(splitId)) {
        return { error: null };
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return {
          error: "Đang ngoại tuyến — không thể thay đổi trạng thái lúc này.",
        };
      }
      splitInFlightRef.current.add(splitId);

      const nextStatus: SplitStatus =
        action === "claim"
          ? "claimed"
          : action === "confirm"
            ? "confirmed"
            : "unpaid";

      const nowIso = new Date().toISOString();
      const prevExpenses = expenses;

      let matchedExpense: ExpenseItem | undefined;
      let matchedSplit: ExpenseSplit | undefined;
      for (const exp of prevExpenses) {
        const found = exp.splits.find((s) => s.id === splitId);
        if (found) {
          matchedExpense = exp;
          matchedSplit = found;
          break;
        }
      }

      setExpenses((curr) =>
        curr.map((exp) => ({
          ...exp,
          splits: exp.splits.map((s) =>
            s.id === splitId
              ? {
                  ...s,
                  status: nextStatus,
                  payment_method:
                    action === "reset"
                      ? null
                      : (paymentMethod ?? s.payment_method),
                  paid_at:
                    action === "claim"
                      ? nowIso
                      : action === "confirm"
                        ? (s.paid_at ?? nowIso)
                        : action === "reset"
                          ? null
                          : s.paid_at,
                  confirmed_at:
                    action === "confirm"
                      ? nowIso
                      : action === "reset"
                        ? null
                        : s.confirmed_at,
                }
              : s,
          ),
        })),
      );

      try {
        const supabase = createClient();
        const { error } = await withRpcTimeout(
          updateSplitPaymentStatus(supabase, {
            splitId,
            action,
            paymentMethod,
          }),
        );

        if (error) {
          setExpenses(prevExpenses);
          return { error };
        }

        if (matchedExpense && matchedSplit) {
          const methodLabel =
            methodDisplayLabel ||
            formatPaymentMethod(
              paymentMethod ?? matchedSplit.payment_method ?? "cash",
            );

          if (
            action === "claim" &&
            matchedExpense.paid_by !== currentMember.id
          ) {
            triggerPushNotification({
              roomId,
              targetMemberIds: [matchedExpense.paid_by],
              title: `${currentMember.display_name} báo đã thanh toán`,
              body: `${formatVND(matchedSplit.amount)} (${methodLabel}) cho '${matchedExpense.title}' — Bấm xác nhận`,
              url: `/room/${roomId}/settle?tab=receive`,
              tag: `split-claim-${splitId}`,
            });
          } else if (
            action === "confirm" &&
            matchedSplit.member_id !== currentMember.id
          ) {
            triggerPushNotification({
              roomId,
              targetMemberIds: [matchedSplit.member_id],
              title: `${currentMember.display_name} đã xác nhận nhận tiền`,
              body: `${matchedExpense.title} • ${formatVND(matchedSplit.amount)} đã hoàn tất`,
              url: `/room/${roomId}/settle?tab=done`,
              tag: `split-confirm-${splitId}`,
            });
          } else if (
            action === "reset" &&
            matchedSplit.member_id !== currentMember.id
          ) {
            const wasConfirmed = matchedSplit.status === "confirmed";
            triggerPushNotification({
              roomId,
              targetMemberIds: [matchedSplit.member_id],
              title: wasConfirmed
                ? `${currentMember.display_name} đã hoàn tác thanh toán`
                : `${currentMember.display_name} báo chưa nhận được tiền`,
              body: wasConfirmed
                ? `${matchedExpense.title} • ${formatVND(matchedSplit.amount)} đã chuyển lại về Chưa trả`
                : `${matchedExpense.title} • ${formatVND(matchedSplit.amount)} — vui lòng kiểm tra lại giao dịch`,
              url: `/room/${roomId}/settle?tab=pay`,
              tag: `split-reset-${splitId}`,
            });
          }
        }

        await refreshRef.current();
        notifyRoomUpdated("split_updated");
        return { error: null };
      } catch (err) {
        setExpenses(prevExpenses);
        if (isRpcTimeoutError(err)) {
          void refreshRef.current();
          return { error: RPC_TIMEOUT_MESSAGE };
        }
        return { error: "Có lỗi kết nối xảy ra." };
      } finally {
        splitInFlightRef.current.delete(splitId);
      }
    },
    [
      expenses,
      setExpenses,
      currentMember.id,
      currentMember.display_name,
      roomId,
      refreshRef,
      notifyRoomUpdated,
    ],
  );

  const optimisticBatchUpdateSplitStatus = useCallback(
    async ({
      splitIds,
      action,
      paymentMethod = null,
      methodDisplayLabel,
      counterpartMemberId,
    }: {
      splitIds: string[];
      action: "claim" | "confirm";
      paymentMethod?: PaymentMethod | null;
      methodDisplayLabel?: string;
      counterpartMemberId?: string;
    }): Promise<BatchSplitActionResult> => {
      if (batchInFlightRef.current) {
        return { error: null, succeededIds: [], failedCount: 0 };
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return {
          error: "Đang ngoại tuyến — không thể thay đổi trạng thái lúc này.",
          succeededIds: [],
          failedCount: splitIds.length,
        };
      }

      const targetIdSet = new Set(splitIds);
      if (targetIdSet.size === 0) {
        return { error: null, succeededIds: [], failedCount: 0 };
      }
      batchInFlightRef.current = true;

      const prevExpenses = expenses;
      const nowIso = new Date().toISOString();
      const nextStatus: SplitStatus =
        action === "claim" ? "claimed" : "confirmed";

      const matchedItems: Array<{
        split: ExpenseSplit;
        expense: ExpenseItem;
      }> = [];
      for (const exp of prevExpenses) {
        for (const s of exp.splits) {
          if (targetIdSet.has(s.id)) {
            matchedItems.push({ split: s, expense: exp });
          }
        }
      }

      if (matchedItems.length === 0) {
        batchInFlightRef.current = false;
        return { error: null, succeededIds: [], failedCount: 0 };
      }

      setExpenses((curr) =>
        curr.map((exp) => ({
          ...exp,
          splits: exp.splits.map((s) =>
            targetIdSet.has(s.id)
              ? {
                  ...s,
                  status: nextStatus,
                  payment_method:
                    action === "claim"
                      ? (paymentMethod ?? "bank")
                      : (paymentMethod ?? s.payment_method ?? "cash"),
                  paid_at:
                    action === "claim"
                      ? nowIso
                      : action === "confirm"
                        ? (s.paid_at ?? nowIso)
                        : s.paid_at,
                  confirmed_at: action === "confirm" ? nowIso : s.confirmed_at,
                }
              : s,
          ),
        })),
      );

      try {
        const supabase = createClient();
        const settled = await withRpcTimeout(
          Promise.allSettled(
            matchedItems.map(({ split }) =>
              updateSplitPaymentStatus(supabase, {
                splitId: split.id,
                action,
                paymentMethod:
                  action === "claim"
                    ? (paymentMethod ?? "bank")
                    : (paymentMethod ?? split.payment_method ?? "cash"),
              }),
            ),
          ),
        );

        const succeededItems: Array<{
          split: ExpenseSplit;
          expense: ExpenseItem;
        }> = [];
        let firstError: string | null = null;
        let successTotal = 0;

        settled.forEach((res, idx) => {
          const item = matchedItems[idx];
          if (res.status === "fulfilled" && !res.value.error) {
            succeededItems.push(item);
            successTotal += item.split.amount;
          } else if (!firstError) {
            firstError =
              res.status === "fulfilled"
                ? res.value.error
                : "Không thể cập nhật trạng thái.";
          }
        });

        const succeededIds = succeededItems.map((i) => i.split.id);
        const failedCount = matchedItems.length - succeededIds.length;

        if (succeededIds.length === 0) {
          setExpenses(prevExpenses);
          return {
            error: firstError || "Không thể cập nhật trạng thái.",
            succeededIds: [],
            failedCount,
          };
        }

        if (action === "claim") {
          const targetId =
            counterpartMemberId ?? succeededItems[0].expense.paid_by;
          if (targetId && targetId !== currentMember.id) {
            const methodLabel =
              methodDisplayLabel ||
              formatPaymentMethod(paymentMethod ?? "bank");

            triggerPushNotification({
              roomId,
              targetMemberIds: [targetId],
              title:
                succeededIds.length > 1
                  ? `${currentMember.display_name} vừa báo chuyển khoản`
                  : `${currentMember.display_name} báo đã thanh toán`,
              body:
                succeededIds.length > 1
                  ? `Đã thanh toán gộp ${succeededIds.length} khoản • Tổng ${formatVND(successTotal)}`
                  : `${formatVND(successTotal)} (${methodLabel}) cho '${succeededItems[0].expense.title}' — Bấm xác nhận`,
              url: `/room/${roomId}/settle?tab=receive`,
              tag:
                succeededIds.length > 1
                  ? `split-batch-claim-${targetId}`
                  : `split-claim-${succeededIds[0]}`,
            });
          }
        } else {
          const byDebtor = new Map<
            string,
            Array<{ split: ExpenseSplit; expense: ExpenseItem }>
          >();
          for (const item of succeededItems) {
            if (item.split.member_id === currentMember.id) continue;
            const list = byDebtor.get(item.split.member_id) ?? [];
            list.push(item);
            byDebtor.set(item.split.member_id, list);
          }

          for (const [debtorId, itemsForDebtor] of byDebtor.entries()) {
            const debtorTotal = itemsForDebtor.reduce(
              (sum, i) => sum + i.split.amount,
              0,
            );
            triggerPushNotification({
              roomId,
              targetMemberIds: [debtorId],
              title: `${currentMember.display_name} đã xác nhận nhận tiền`,
              body:
                itemsForDebtor.length > 1
                  ? `Đã gạch nợ gộp ${itemsForDebtor.length} khoản • Tổng ${formatVND(debtorTotal)}`
                  : `${itemsForDebtor[0].expense.title} • ${formatVND(debtorTotal)} đã hoàn tất`,
              url: `/room/${roomId}/settle?tab=done`,
              tag:
                itemsForDebtor.length > 1
                  ? `split-batch-confirm-${debtorId}`
                  : `split-confirm-${itemsForDebtor[0].split.id}`,
            });
          }
        }

        await refreshRef.current();
        notifyRoomUpdated(
          succeededIds.length > 1
            ? action === "claim"
              ? "split_batch_claimed"
              : "split_batch_confirmed"
            : "split_updated",
        );

        return {
          error:
            failedCount > 0
              ? `Đã cập nhật ${succeededIds.length}/${matchedItems.length} khoản. Có ${failedCount} khoản lỗi.`
              : null,
          succeededIds,
          failedCount,
        };
      } catch (err) {
        setExpenses(prevExpenses);
        if (isRpcTimeoutError(err)) {
          void refreshRef.current();
          return {
            error: RPC_TIMEOUT_MESSAGE,
            succeededIds: [],
            failedCount: matchedItems.length,
          };
        }
        return {
          error: "Có lỗi kết nối xảy ra.",
          succeededIds: [],
          failedCount: matchedItems.length,
        };
      } finally {
        batchInFlightRef.current = false;
      }
    },
    [
      expenses,
      setExpenses,
      currentMember.id,
      currentMember.display_name,
      roomId,
      refreshRef,
      notifyRoomUpdated,
    ],
  );

  const optimisticSettlePairwiseNet = useCallback(
    async ({
      pair,
      action,
      paymentMethod = null,
      methodDisplayLabel,
    }: {
      pair: PairwiseNetDebt;
      action: "claim" | "confirm" | "revert";
      paymentMethod?: PaymentMethod | null;
      methodDisplayLabel?: string;
    }): Promise<ProviderActionResult> => {
      if (batchInFlightRef.current) {
        return { error: null };
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return { error: "Đang ngoại tuyến — không thể chốt bù trừ lúc này." };
      }
      if (pair.splitIdsToSettle.length === 0) {
        return { error: null };
      }

      batchInFlightRef.current = true;
      const prevExpenses = expenses;
      const nowIso = new Date().toISOString();
      const actorIsFrom = pair.fromMemberId === currentMember.id;
      const counterpartMemberId = actorIsFrom
        ? pair.toMemberId
        : pair.fromMemberId;
      const actorSplitIds = new Set(
        actorIsFrom ? pair.fromSplitIds : pair.toSplitIds,
      );

      // Khi claim bù trừ 2 chiều (kể cả Chốt hòa 0đ), khóa đồng bộ cả 2 chiều splits
      // để card Bù trừ và 2 tab Cần trả / Chờ thu không bị lệch trạng thái
      const allPairSplitIds = pair.splitIdsToSettle;
      const targetIds = new Set(allPairSplitIds);

      const nextStatus: SplitStatus =
        action === "claim"
          ? "claimed"
          : action === "confirm"
            ? "confirmed"
            : "unpaid";
      const defaultClaimMethod: PaymentMethod = pair.isTie ? "cash" : "bank";

      setExpenses((curr) =>
        curr.map((exp) => ({
          ...exp,
          splits: exp.splits.map((s) => {
            if (!targetIds.has(s.id) || s.status === "confirmed") {
              return s;
            }
            if (action === "revert") {
              return s.status === "claimed"
                ? {
                    ...s,
                    status: "unpaid",
                    payment_method: null,
                    paid_at: null,
                  }
                : s;
            }
            if (action === "claim" && s.status !== "unpaid") {
              return s;
            }
            return {
              ...s,
              status: nextStatus,
              payment_method:
                action === "claim"
                  ? actorSplitIds.has(s.id)
                    ? (paymentMethod ?? defaultClaimMethod)
                    : null
                  : (paymentMethod ?? s.payment_method ?? "cash"),
              paid_at: action === "claim" ? nowIso : (s.paid_at ?? nowIso),
              confirmed_at: action === "confirm" ? nowIso : s.confirmed_at,
            };
          }),
        })),
      );

      try {
        const supabase = createClient();
        const { error, updatedCount } = await withRpcTimeout(
          settlePairwiseNetSplits(supabase, {
            roomId,
            counterpartMemberId,
            splitIds: allPairSplitIds,
            action,
            paymentMethod:
              action === "revert"
                ? null
                : action === "claim"
                  ? (paymentMethod ?? defaultClaimMethod)
                  : (paymentMethod ?? "cash"),
          }),
        );

        if (error) {
          setExpenses(prevExpenses);
          return { error };
        }
        if (action === "confirm" && updatedCount !== allPairSplitIds.length) {
          setExpenses(prevExpenses);
          return {
            error:
              "Chưa thể chốt đủ cả hai chiều công nợ. Dữ liệu đã được tải lại để bạn kiểm tra trước khi thử lại.",
          };
        }

        const methodLabel =
          methodDisplayLabel ||
          formatPaymentMethod(paymentMethod ?? defaultClaimMethod);

        if (action === "claim" && counterpartMemberId !== currentMember.id) {
          triggerPushNotification({
            roomId,
            targetMemberIds: [counterpartMemberId],
            title: pair.isTie
              ? `${currentMember.display_name} đề nghị chốt hòa 0đ`
              : `${currentMember.display_name} báo đã chuyển khoản bù trừ`,
            body: pair.isTie
              ? `Đã cấn trừ ${formatVND(pair.grossFromOwes)} - ${formatVND(pair.grossToOwes)} — Bấm Xác nhận chốt hòa`
              : pair.isTwoWayOffset
                ? `Số tiền ròng ${formatVND(pair.netAmount)} (${methodLabel}, đã bù trừ ${formatVND(pair.grossFromOwes)} - ${formatVND(pair.grossToOwes)})`
                : `${formatVND(pair.netAmount)} (${methodLabel}) — Bấm xác nhận`,
            url: `/room/${roomId}/settle`,
            tag: `pairwise-claim-${counterpartMemberId}`,
          });
        } else if (
          action === "confirm" &&
          counterpartMemberId !== currentMember.id
        ) {
          triggerPushNotification({
            roomId,
            targetMemberIds: [counterpartMemberId],
            title: pair.isTie
              ? `${currentMember.display_name} đã xác nhận chốt hòa 0đ`
              : `${currentMember.display_name} đã chốt công nợ bù trừ`,
            body: pair.isTie
              ? `Đã cấn trừ 2 chiều (${formatVND(pair.grossFromOwes)} - ${formatVND(pair.grossToOwes)}) — Sạch nợ cả 2 phía`
              : pair.isTwoWayOffset
                ? `Đã hoàn tất bù trừ 2 chiều (${formatVND(pair.netAmount)}) — Sạch nợ cả 2 phía`
                : `${formatVND(pair.netAmount)} đã được xác nhận hoàn tất`,
            url: `/room/${roomId}/settle?tab=done`,
            tag: `pairwise-confirm-${counterpartMemberId}`,
          });
        } else if (
          action === "revert" &&
          counterpartMemberId !== currentMember.id
        ) {
          if (!pair.isTie && !actorIsFrom) {
            triggerPushNotification({
              roomId,
              targetMemberIds: [counterpartMemberId],
              title: `${currentMember.display_name} báo chưa nhận được tiền bù trừ`,
              body: `Khoản ${formatVND(pair.netAmount)} đã được hoàn lại về Chưa trả — vui lòng kiểm tra lại giao dịch`,
              url: `/room/${roomId}/settle`,
              tag: `pairwise-revert-${counterpartMemberId}`,
            });
          } else if (pair.isTie) {
            triggerPushNotification({
              roomId,
              targetMemberIds: [counterpartMemberId],
              title: `${currentMember.display_name} đã hoàn lại đề nghị chốt hòa 0đ`,
              body: `Cặp cấn trừ ${formatVND(pair.grossFromOwes)} - ${formatVND(pair.grossToOwes)} đã trở về trạng thái chờ chốt`,
              url: `/room/${roomId}/settle`,
              tag: `pairwise-revert-${counterpartMemberId}`,
            });
          }
        }

        await refreshRef.current();
        notifyRoomUpdated(
          action === "claim"
            ? "pairwise_claimed"
            : action === "confirm"
              ? "pairwise_confirmed"
              : "pairwise_reverted",
        );
        return { error: null };
      } catch (err) {
        setExpenses(prevExpenses);
        if (isRpcTimeoutError(err)) {
          void refreshRef.current();
          return { error: RPC_TIMEOUT_MESSAGE };
        }
        return { error: "Có lỗi kết nối xảy ra." };
      } finally {
        batchInFlightRef.current = false;
      }
    },
    [
      expenses,
      setExpenses,
      roomId,
      currentMember.id,
      currentMember.display_name,
      refreshRef,
      notifyRoomUpdated,
    ],
  );

  const optimisticConfirmLegacyTransfer = useCallback(
    async ({
      transfer,
      matchingPair,
    }: {
      transfer: SettlementTransfer;
      matchingPair?: PairwiseNetDebt;
    }): Promise<ProviderActionResult> => {
      if (batchInFlightRef.current) {
        return { error: null };
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return { error: "Đang ngoại tuyến — không thể xác nhận lúc này." };
      }

      batchInFlightRef.current = true;
      const prevTransfers = transfers;
      const prevExpenses = expenses;
      const nowIso = new Date().toISOString();

      setTransfers((curr) =>
        curr.map((t) =>
          t.id === transfer.id
            ? { ...t, status: "confirmed", updated_at: nowIso }
            : t,
        ),
      );

      if (matchingPair && matchingPair.splitIdsToSettle.length > 0) {
        const settleIds = new Set(matchingPair.splitIdsToSettle);
        setExpenses((curr) =>
          curr.map((exp) => ({
            ...exp,
            splits: exp.splits.map((s) =>
              settleIds.has(s.id) && s.status !== "confirmed"
                ? {
                    ...s,
                    status: "confirmed",
                    payment_method: s.payment_method ?? "bank",
                    paid_at: s.paid_at ?? nowIso,
                    confirmed_at: nowIso,
                  }
                : s,
            ),
          })),
        );
      }

      try {
        const supabase = createClient();
        const { error: transferErr } = await withRpcTimeout(
          updateLegacyTransferStatus(supabase, {
            transferId: transfer.id,
            status: "confirmed",
          }),
        );

        if (transferErr) {
          setTransfers(prevTransfers);
          setExpenses(prevExpenses);
          return { error: transferErr };
        }

        if (matchingPair && matchingPair.splitIdsToSettle.length > 0) {
          const counterpartId =
            matchingPair.fromMemberId === currentMember.id
              ? matchingPair.toMemberId
              : matchingPair.fromMemberId;
          const { error: splitErr } = await withRpcTimeout(
            settlePairwiseNetSplits(supabase, {
              roomId,
              counterpartMemberId: counterpartId,
              splitIds: matchingPair.splitIdsToSettle,
              action: "confirm",
              paymentMethod: "bank",
            }),
          );
          if (splitErr) {
            setExpenses(prevExpenses);
            return { error: splitErr };
          }
        }

        await refreshRef.current();
        notifyRoomUpdated("legacy_transfer_confirmed");
        return { error: null };
      } catch (err) {
        setTransfers(prevTransfers);
        setExpenses(prevExpenses);
        if (isRpcTimeoutError(err)) {
          void refreshRef.current();
          return { error: RPC_TIMEOUT_MESSAGE };
        }
        return { error: "Có lỗi kết nối xảy ra." };
      } finally {
        batchInFlightRef.current = false;
      }
    },
    [
      transfers,
      setTransfers,
      expenses,
      setExpenses,
      roomId,
      currentMember.id,
      refreshRef,
      notifyRoomUpdated,
    ],
  );

  const optimisticDeleteExpense = useCallback(
    async (expenseId: string): Promise<ProviderActionResult> => {
      if (deleteInFlightRef.current) {
        return { error: null };
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return { error: "Đang ngoại tuyến — không thể xóa khoản chi lúc này." };
      }
      deleteInFlightRef.current = true;

      const prevExpenses = expenses;
      setExpenses((curr) => curr.filter((e) => e.id !== expenseId));

      try {
        const supabase = createClient();
        const { error } = await withRpcTimeout(
          softDeleteExpenseRecord(supabase, expenseId),
        );

        if (error) {
          setExpenses(prevExpenses);
          return { error };
        }

        notifyRoomUpdated("expense_deleted");
        await refreshRef.current();
        return { error: null };
      } catch (err) {
        setExpenses(prevExpenses);
        if (isRpcTimeoutError(err)) {
          void refreshRef.current();
          return { error: RPC_TIMEOUT_MESSAGE };
        }
        return { error: "Có lỗi kết nối xảy ra." };
      } finally {
        deleteInFlightRef.current = false;
      }
    },
    [expenses, setExpenses, refreshRef, notifyRoomUpdated],
  );

  return {
    optimisticUpdateSplitStatus,
    optimisticBatchUpdateSplitStatus,
    optimisticSettlePairwiseNet,
    optimisticConfirmLegacyTransfer,
    optimisticDeleteExpense,
  };
}
