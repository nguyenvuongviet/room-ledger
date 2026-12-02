"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { triggerPushNotification } from "@/lib/push-client";
import { formatVND } from "@/lib/format";
import type {
  RoomInfo,
  RoomMember,
  ExpenseItem,
  ExpenseSplit,
  PaymentMethod,
  SplitStatus,
} from "@/lib/types";

export interface RoomInitialData {
  room: RoomInfo;
  members: RoomMember[];
  currentMemberId: string;
  expenses: ExpenseItem[];
}

interface ActionResult {
  error: string | null;
}

interface RoomDataContextValue {
  room: RoomInfo;
  members: RoomMember[];
  activeMembers: RoomMember[];
  currentMember: RoomMember;
  expenses: ExpenseItem[];
  refreshRoomData: () => Promise<void>;
  optimisticUpdateSplitStatus: (
    splitId: string,
    action: "claim" | "confirm" | "reset",
    paymentMethod?: PaymentMethod | null
  ) => Promise<ActionResult>;
  optimisticUpdateMember: (patch: Partial<RoomMember>) => void;
  optimisticDeleteExpense: (expenseId: string) => Promise<ActionResult>;
}

const RoomDataContext = createContext<RoomDataContextValue | null>(null);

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

export function RoomDataProvider({
  initialData,
  children,
}: {
  initialData: RoomInitialData;
  children: ReactNode;
}) {
  const [room] = useState<RoomInfo>(initialData.room);
  const [members, setMembers] = useState<RoomMember[]>(initialData.members);
  const [expenses, setExpenses] = useState<ExpenseItem[]>(initialData.expenses);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeMembers = useMemo(
    () => members.filter((m) => !m.left_at),
    [members]
  );

  const currentMember = useMemo(
    () =>
      members.find((m) => m.id === initialData.currentMemberId) ??
      initialData.members.find((m) => m.id === initialData.currentMemberId)!,
    [members, initialData.currentMemberId, initialData.members]
  );

  const refreshRoomData = useCallback(async () => {
    const supabase = createClient();
    const [{ data: membersData }, { data: expensesData }] = await Promise.all([
      supabase
        .from("room_members")
        .select(
          "id, room_id, user_id, display_name, role, is_away, away_until, bank_bin, bank_account_no, bank_account_name, left_at, created_at"
        )
        .eq("room_id", room.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("expenses")
        .select(
          "id, room_id, cycle_id, paid_by, title, total_amount, receipt_url, spent_at, deleted_at, created_at, expense_splits(id, expense_id, member_id, amount, status, payment_method, paid_at, confirmed_at)"
        )
        .eq("room_id", room.id)
        .is("deleted_at", null)
        .order("spent_at", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

    if (membersData) {
      setMembers(membersData as RoomMember[]);
    }

    if (expensesData) {
      const mapped: ExpenseItem[] = (expensesData as RawExpenseRow[]).map(
        ({ expense_splits, ...rest }) => ({
          ...rest,
          splits: expense_splits ?? [],
        })
      );
      setExpenses(mapped);
    }
  }, [room.id]);

  // Single shared Supabase Realtime channel with ~200ms debounce
  useEffect(() => {
    const supabase = createClient();

    function scheduleRefresh() {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        void refreshRoomData();
      }, 200);
    }

    const channel = supabase
      .channel(`room-shared-${room.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "expenses",
          filter: `room_id=eq.${room.id}`,
        },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_members",
          filter: `room_id=eq.${room.id}`,
        },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "expense_splits",
        },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      supabase.removeChannel(channel);
    };
  }, [room.id, refreshRoomData]);

  const optimisticUpdateSplitStatus = useCallback(
    async (
      splitId: string,
      action: "claim" | "confirm" | "reset",
      paymentMethod: PaymentMethod | null = "cash"
    ): Promise<ActionResult> => {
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
              : s
          ),
        }))
      );

      try {
        const supabase = createClient();
        const { error } = await supabase.rpc("update_split_payment_status", {
          p_split_id: splitId,
          p_action: action,
          p_payment_method: paymentMethod ?? "cash",
        });

        if (error) {
          setExpenses(prevExpenses);
          return { error: error.message || "Không thể cập nhật trạng thái." };
        }

        if (matchedExpense && matchedSplit) {
          const method = paymentMethod ?? matchedSplit.payment_method ?? "cash";
          const methodLabel =
            method === "bank"
              ? "Ngân hàng"
              : method === "momo"
                ? "MoMo"
                : "Tiền mặt";

          if (
            action === "claim" &&
            matchedExpense.paid_by !== currentMember.id
          ) {
            triggerPushNotification({
              roomId: room.id,
              targetMemberIds: [matchedExpense.paid_by],
              title: `${currentMember.display_name} báo đã thanh toán`,
              body: `${formatVND(matchedSplit.amount)} (${methodLabel}) cho '${matchedExpense.title}' — Bấm xác nhận`,
              url: `/room/${room.id}/settle`,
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
              body: `Hoàn tất ${formatVND(matchedSplit.amount)} cho khoản '${matchedExpense.title}'`,
              url: `/room/${room.id}/settle`,
              tag: `split-confirm-${splitId}`,
            });
          }
        }

        return { error: null };
      } catch {
        setExpenses(prevExpenses);
        return { error: "Có lỗi kết nối xảy ra." };
      }
    },
    [expenses, currentMember.id, currentMember.display_name, room.id]
  );

  const optimisticUpdateMember = useCallback(
    (patch: Partial<RoomMember>) => {
      setMembers((curr) =>
        curr.map((m) =>
          m.id === initialData.currentMemberId ? { ...m, ...patch } : m
        )
      );
    },
    [initialData.currentMemberId]
  );

  const optimisticDeleteExpense = useCallback(
    async (expenseId: string): Promise<ActionResult> => {
      const prevExpenses = expenses;
      setExpenses((curr) => curr.filter((e) => e.id !== expenseId));

      try {
        const supabase = createClient();
        const { error } = await supabase
          .from("expenses")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", expenseId);

        if (error) {
          setExpenses(prevExpenses);
          return { error: error.message || "Không thể xóa khoản chi này." };
        }

        return { error: null };
      } catch {
        setExpenses(prevExpenses);
        return { error: "Có lỗi kết nối xảy ra." };
      }
    },
    [expenses, currentMember.id, currentMember.display_name, room.id]
  );

  const value = useMemo<RoomDataContextValue>(
    () => ({
      room,
      members,
      activeMembers,
      currentMember,
      expenses,
      refreshRoomData,
      optimisticUpdateSplitStatus,
      optimisticUpdateMember,
      optimisticDeleteExpense,
    }),
    [
      room,
      members,
      activeMembers,
      currentMember,
      expenses,
      refreshRoomData,
      optimisticUpdateSplitStatus,
      optimisticUpdateMember,
      optimisticDeleteExpense,
    ]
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
