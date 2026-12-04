"use client";

import { useRoomRealtime } from "@/hooks/use-room-realtime";
import { setLastRoomCookie } from "@/lib/cookies";
import { formatPaymentMethod, formatVND } from "@/lib/format";
import {
  triggerPushNotification,
  tryAutoSubscribePush,
} from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import {
  fetchRoomSnapshot,
  softDeleteExpenseRecord,
  updateSplitPaymentStatus,
} from "@/lib/supabase/room-service";
import type {
  ExpenseItem,
  ExpenseSplit,
  MyRoomSummary,
  PaymentMethod,
  RoomInfo,
  RoomInitialData,
  RoomMember,
  SplitStatus,
} from "@/types";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

interface ProviderActionResult {
  error: string | null;
}

export interface BatchSplitActionResult {
  error: string | null;
  succeededIds: string[];
  failedCount: number;
}

interface RoomDataContextValue {
  room: RoomInfo;
  myRooms: MyRoomSummary[];
  members: RoomMember[];
  activeMembers: RoomMember[];
  currentMember: RoomMember;
  expenses: ExpenseItem[];
  pushEnabled: boolean;
  setPushEnabled: (enabled: boolean) => void;
  refreshRoomData: () => Promise<void>;
  notifyRoomUpdated: (reason?: string) => void;
  optimisticUpdateRoom: (patch: Partial<RoomInfo>) => void;
  optimisticUpdateSplitStatus: (
    splitId: string,
    action: "claim" | "confirm" | "reset",
    paymentMethod?: PaymentMethod | null,
    methodDisplayLabel?: string,
  ) => Promise<ProviderActionResult>;
  optimisticBatchUpdateSplitStatus: (params: {
    splitIds: string[];
    action: "claim" | "confirm";
    paymentMethod?: PaymentMethod | null;
    methodDisplayLabel?: string;
    counterpartMemberId?: string;
  }) => Promise<BatchSplitActionResult>;
  optimisticUpdateMember: (patch: Partial<RoomMember>) => void;
  optimisticDeleteExpense: (expenseId: string) => Promise<ProviderActionResult>;
}

const RoomDataContext = createContext<RoomDataContextValue | null>(null);

export function RoomDataProvider({
  initialData,
  currentUserId,
  children,
}: {
  initialData: RoomInitialData;
  currentUserId?: string;
  children: ReactNode;
}) {
  const [room, setRoom] = useState<RoomInfo>(initialData.room);
  const [myRooms, setMyRooms] = useState<MyRoomSummary[]>(initialData.myRooms);
  const [members, setMembers] = useState<RoomMember[]>(initialData.members);
  const [expenses, setExpenses] = useState<ExpenseItem[]>(initialData.expenses);
  const [pushEnabled, setPushEnabled] = useState(false);

  const isRefreshingRef = useRef(false);
  const pendingRefreshRef = useRef(false);

  useEffect(() => {
    setLastRoomCookie(room.id);
  }, [room.id]);

  const activeMembers = useMemo(
    () => members.filter((m) => !m.left_at),
    [members],
  );

  const currentMember = useMemo(
    () =>
      members.find((m) => m.id === initialData.currentMemberId) ??
      initialData.members.find((m) => m.id === initialData.currentMemberId)!,
    [members, initialData.currentMemberId, initialData.members],
  );

  useEffect(() => {
    let active = true;
    async function initAutoPush() {
      const ok = await tryAutoSubscribePush(currentMember.user_id);
      if (active) {
        setPushEnabled(ok);
      }
    }
    void initAutoPush();
    return () => {
      active = false;
    };
  }, [currentMember.user_id]);

  const refreshRoomData = useCallback(async () => {
    if (isRefreshingRef.current) {
      pendingRefreshRef.current = true;
      return;
    }

    isRefreshingRef.current = true;
    try {
      const supabase = createClient();
      const snapshot = await fetchRoomSnapshot(supabase, room.id);

      if (!snapshot.roomError && snapshot.room) {
        const updated = snapshot.room;
        setRoom(updated);
        setMyRooms((curr) =>
          curr.map((r) =>
            r.id === updated.id
              ? { ...r, name: updated.name, invite_code: updated.invite_code }
              : r,
          ),
        );
      }

      if (!snapshot.membersError && snapshot.members) {
        setMembers(snapshot.members);
      }

      if (!snapshot.expensesError && snapshot.expenses) {
        setExpenses(snapshot.expenses);
      }
    } catch {
      // Preserve current state cleanly on transient network failures
    } finally {
      isRefreshingRef.current = false;
      if (pendingRefreshRef.current) {
        pendingRefreshRef.current = false;
        void refreshRef.current();
      }
    }
  }, [room.id]);

  const refreshRef = useRef(refreshRoomData);
  useEffect(() => {
    refreshRef.current = refreshRoomData;
  }, [refreshRoomData]);

  const { notifyRoomUpdated } = useRoomRealtime({
    roomId: room.id,
    expectedUserId: currentUserId || currentMember.user_id,
    onRefresh: refreshRoomData,
  });

  const optimisticUpdateRoom = useCallback(
    (patch: Partial<RoomInfo>) => {
      setRoom((curr) => ({ ...curr, ...patch }));
      if (patch.name !== undefined) {
        setMyRooms((curr) =>
          curr.map((r) => (r.id === room.id ? { ...r, name: patch.name! } : r)),
        );
      }
    },
    [room.id],
  );

  const optimisticUpdateSplitStatus = useCallback(
    async (
      splitId: string,
      action: "claim" | "confirm" | "reset",
      paymentMethod: PaymentMethod | null = "cash",
      methodDisplayLabel?: string,
    ): Promise<ProviderActionResult> => {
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
        const { error } = await updateSplitPaymentStatus(supabase, {
          splitId,
          action,
          paymentMethod,
        });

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
              roomId: room.id,
              targetMemberIds: [matchedExpense.paid_by],
              title: `${currentMember.display_name} báo đã thanh toán`,
              body: `${formatVND(matchedSplit.amount)} (${methodLabel}) cho '${matchedExpense.title}' — Bấm xác nhận`,
              url: `/room/${room.id}/settle?tab=receive`,
              tag: `split-claim-${splitId}`,
            });
          } else if (
            action === "confirm" &&
            matchedSplit.member_id !== currentMember.id
          ) {
            triggerPushNotification({
              roomId: room.id,
              targetMemberIds: [matchedSplit.member_id],
              title: `${currentMember.display_name} đã xác nhận nhận tiền`,
              body: `${matchedExpense.title} • ${formatVND(matchedSplit.amount)} đã hoàn tất`,
              url: `/room/${room.id}/settle?tab=done`,
              tag: `split-confirm-${splitId}`,
            });
          } else if (
            action === "reset" &&
            matchedSplit.member_id !== currentMember.id
          ) {
            triggerPushNotification({
              roomId: room.id,
              targetMemberIds: [matchedSplit.member_id],
              title: `${currentMember.display_name} báo chưa nhận được tiền`,
              body: `${matchedExpense.title} • ${formatVND(matchedSplit.amount)} — vui lòng kiểm tra lại giao dịch`,
              url: `/room/${room.id}/settle?tab=pay`,
              tag: `split-reset-${splitId}`,
            });
          }
        }

        await refreshRef.current();
        notifyRoomUpdated("split_updated");
        return { error: null };
      } catch {
        setExpenses(prevExpenses);
        return { error: "Có lỗi kết nối xảy ra." };
      }
    },
    [
      expenses,
      currentMember.id,
      currentMember.display_name,
      room.id,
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
      const targetIdSet = new Set(splitIds);
      if (targetIdSet.size === 0) {
        return { error: null, succeededIds: [], failedCount: 0 };
      }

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
        return { error: null, succeededIds: [], failedCount: 0 };
      }

      // Apply single optimistic update across the batch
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
                  paid_at: action === "claim" ? nowIso : s.paid_at,
                  confirmed_at: action === "confirm" ? nowIso : s.confirmed_at,
                }
              : s,
          ),
        })),
      );

      try {
        const supabase = createClient();
        const settled = await Promise.allSettled(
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

        // Send consolidated push notifications without blocking UI
        if (action === "claim") {
          const targetId =
            counterpartMemberId ?? succeededItems[0].expense.paid_by;
          if (targetId && targetId !== currentMember.id) {
            const methodLabel =
              methodDisplayLabel ||
              formatPaymentMethod(paymentMethod ?? "bank");

            triggerPushNotification({
              roomId: room.id,
              targetMemberIds: [targetId],
              title:
                succeededIds.length > 1
                  ? `${currentMember.display_name} vừa báo chuyển khoản`
                  : `${currentMember.display_name} báo đã thanh toán`,
              body:
                succeededIds.length > 1
                  ? `Đã thanh toán gộp ${succeededIds.length} khoản • Tổng ${formatVND(successTotal)}`
                  : `${formatVND(successTotal)} (${methodLabel}) cho '${succeededItems[0].expense.title}' — Bấm xác nhận`,
              url: `/room/${room.id}/settle?tab=receive`,
              tag:
                succeededIds.length > 1
                  ? `split-batch-claim-${targetId}`
                  : `split-claim-${succeededIds[0]}`,
            });
          }
        } else {
          // Group confirmed items by debtor so each person receives exactly 1 notification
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
              roomId: room.id,
              targetMemberIds: [debtorId],
              title: `${currentMember.display_name} đã xác nhận nhận tiền`,
              body:
                itemsForDebtor.length > 1
                  ? `Đã gạch nợ gộp ${itemsForDebtor.length} khoản • Tổng ${formatVND(debtorTotal)}`
                  : `${itemsForDebtor[0].expense.title} • ${formatVND(debtorTotal)} đã hoàn tất`,
              url: `/room/${room.id}/settle?tab=done`,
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
      } catch {
        setExpenses(prevExpenses);
        return {
          error: "Có lỗi kết nối xảy ra.",
          succeededIds: [],
          failedCount: matchedItems.length,
        };
      }
    },
    [
      expenses,
      currentMember.id,
      currentMember.display_name,
      room.id,
      notifyRoomUpdated,
    ],
  );

  const optimisticUpdateMember = useCallback(
    (patch: Partial<RoomMember>) => {
      setMembers((curr) =>
        curr.map((m) =>
          m.id === initialData.currentMemberId ? { ...m, ...patch } : m,
        ),
      );
    },
    [initialData.currentMemberId],
  );

  const optimisticDeleteExpense = useCallback(
    async (expenseId: string): Promise<ProviderActionResult> => {
      const prevExpenses = expenses;
      setExpenses((curr) => curr.filter((e) => e.id !== expenseId));

      try {
        const supabase = createClient();
        const { error } = await softDeleteExpenseRecord(supabase, expenseId);

        if (error) {
          setExpenses(prevExpenses);
          return { error };
        }

        notifyRoomUpdated("expense_deleted");
        await refreshRef.current();
        return { error: null };
      } catch {
        setExpenses(prevExpenses);
        return { error: "Có lỗi kết nối xảy ra." };
      }
    },
    [expenses, notifyRoomUpdated],
  );

  const value = useMemo<RoomDataContextValue>(
    () => ({
      room,
      myRooms,
      members,
      activeMembers,
      currentMember,
      expenses,
      pushEnabled,
      setPushEnabled,
      refreshRoomData,
      notifyRoomUpdated,
      optimisticUpdateRoom,
      optimisticUpdateSplitStatus,
      optimisticBatchUpdateSplitStatus,
      optimisticUpdateMember,
      optimisticDeleteExpense,
    }),
    [
      room,
      myRooms,
      members,
      activeMembers,
      currentMember,
      expenses,
      pushEnabled,
      refreshRoomData,
      notifyRoomUpdated,
      optimisticUpdateRoom,
      optimisticUpdateSplitStatus,
      optimisticBatchUpdateSplitStatus,
      optimisticUpdateMember,
      optimisticDeleteExpense,
    ],
  );

  return (
    <RoomDataContext.Provider value={value}>
      {children}
    </RoomDataContext.Provider>
  );
}

export function useRoomData(): RoomDataContextValue {
  const ctx = useContext(RoomDataContext);
  if (!ctx) {
    throw new Error("useRoomData must be used inside RoomDataProvider");
  }
  return ctx;
}
