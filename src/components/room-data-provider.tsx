"use client";

import { formatVND } from "@/lib/format";
import {
  triggerPushNotification,
  tryAutoSubscribePush,
} from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import type {
  ExpenseItem,
  ExpenseSplit,
  MyRoomSummary,
  PaymentMethod,
  RoomInfo,
  RoomMember,
  SplitStatus,
} from "@/lib/types";
import { useRouter } from "next/navigation";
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

export interface RoomInitialData {
  room: RoomInfo;
  myRooms: MyRoomSummary[];
  members: RoomMember[];
  currentMemberId: string;
  expenses: ExpenseItem[];
}

interface ActionResult {
  error: string | null;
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
  optimisticUpdateRoom: (patch: Partial<RoomInfo>) => void;
  optimisticUpdateSplitStatus: (
    splitId: string,
    action: "claim" | "confirm" | "reset",
    paymentMethod?: PaymentMethod | null,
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
  const router = useRouter();
  const [room, setRoom] = useState<RoomInfo>(initialData.room);
  const [myRooms, setMyRooms] = useState<MyRoomSummary[]>(initialData.myRooms);
  const [members, setMembers] = useState<RoomMember[]>(initialData.members);
  const [expenses, setExpenses] = useState<ExpenseItem[]>(initialData.expenses);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [realtimeRetryKey, setRealtimeRetryKey] = useState(0);

  // Remember last visited room in cookie
  useEffect(() => {
    document.cookie = `sotro_last_room_id=${room.id}; path=/; max-age=31536000; samesite=lax`;
  }, [room.id]);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncRef = useRef<number>(0);
  const hasSubscribedOnceRef = useRef(false);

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

  // Auto-enable Web Push notifications on mount unless user opted out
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
    lastSyncRef.current = Date.now();
    const supabase = createClient();
    const [{ data: roomData }, { data: membersData }, { data: expensesData }] =
      await Promise.all([
        supabase
          .from("rooms")
          .select("id, name, invite_code")
          .eq("id", room.id)
          .maybeSingle(),
        supabase
          .from("room_members")
          .select(
            "id, room_id, user_id, display_name, role, is_away, away_until, bank_bin, bank_account_no, bank_account_name, left_at, created_at",
          )
          .eq("room_id", room.id)
          .order("created_at", { ascending: true }),
        supabase
          .from("expenses")
          .select(
            "id, room_id, cycle_id, paid_by, title, total_amount, receipt_url, spent_at, deleted_at, created_at, expense_splits(id, expense_id, member_id, amount, status, payment_method, paid_at, confirmed_at)",
          )
          .eq("room_id", room.id)
          .is("deleted_at", null)
          .order("spent_at", { ascending: false })
          .order("created_at", { ascending: false }),
      ]);

    if (roomData) {
      const updated = roomData as RoomInfo;
      setRoom(updated);
      setMyRooms((curr) =>
        curr.map((r) =>
          r.id === updated.id
            ? { ...r, name: updated.name, invite_code: updated.invite_code }
            : r,
        ),
      );
    }

    if (membersData) {
      setMembers(membersData as RoomMember[]);
    }

    if (expensesData) {
      const mapped: ExpenseItem[] = (expensesData as RawExpenseRow[]).map(
        ({ expense_splits, ...rest }) => ({
          ...rest,
          splits: expense_splits ?? [],
        }),
      );
      setExpenses(mapped);
    }
  }, [room.id]);

  // 1. Single shared Supabase Realtime channel (4 tables, no filter on expense_splits)
  useEffect(() => {
    const supabase = createClient();

    function scheduleRefresh() {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        void refreshRoomData();
      }, 150);
    }

    const channel = supabase
      .channel(`room-realtime-${room.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "expenses",
          filter: `room_id=eq.${room.id}`,
        },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "expense_splits",
        },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_members",
          filter: `room_id=eq.${room.id}`,
        },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "rooms",
          filter: `id=eq.${room.id}`,
        },
        scheduleRefresh,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (hasSubscribedOnceRef.current) {
            void refreshRoomData();
          }
          hasSubscribedOnceRef.current = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          if (retryTimerRef.current) {
            clearTimeout(retryTimerRef.current);
          }
          retryTimerRef.current = setTimeout(() => {
            setRealtimeRetryKey((k) => k + 1);
          }, 2000);
        }
      });

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
      supabase.removeChannel(channel);
    };
  }, [room.id, refreshRoomData, realtimeRetryKey]);

  // 2. Auto-sync when returning to app (visibilitychange, focus, online) with 1s throttle
  useEffect(() => {
    function handleResumeSync() {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastSyncRef.current < 1000) return;
      void refreshRoomData();
    }

    document.addEventListener("visibilitychange", handleResumeSync);
    window.addEventListener("focus", handleResumeSync);
    window.addEventListener("online", handleResumeSync);

    return () => {
      document.removeEventListener("visibilitychange", handleResumeSync);
      window.removeEventListener("focus", handleResumeSync);
      window.removeEventListener("online", handleResumeSync);
    };
  }, [refreshRoomData]);

  // 3. Listen to Service Worker PUSH_NAVIGATE messages (especially for iOS PWA)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    function handleSwMessage(event: MessageEvent) {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === "PUSH_NAVIGATE" && data.url) {
        void refreshRoomData();
        router.push(data.url);
      }
    }

    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, [refreshRoomData, router]);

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
              : s,
          ),
        })),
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
              body: `Hoàn tất ${formatVND(matchedSplit.amount)} cho khoản '${matchedExpense.title}'`,
              url: `/room/${room.id}/settle?tab=done`,
              tag: `split-confirm-${splitId}`,
            });
          }
        }

        void refreshRoomData();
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
      refreshRoomData,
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

        void refreshRoomData();
        return { error: null };
      } catch {
        setExpenses(prevExpenses);
        return { error: "Có lỗi kết nối xảy ra." };
      }
    },
    [expenses, refreshRoomData],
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
      optimisticUpdateRoom,
      optimisticUpdateSplitStatus,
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
      optimisticUpdateRoom,
      optimisticUpdateSplitStatus,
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
