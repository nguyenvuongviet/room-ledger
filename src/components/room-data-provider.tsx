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
import type { RealtimeChannel } from "@supabase/supabase-js";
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
  notifyRoomUpdated: (reason?: string) => void;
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
  currentUserId,
  children,
}: {
  initialData: RoomInitialData;
  currentUserId?: string;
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

  const channelRef = useRef<RealtimeChannel | null>(null);
  const channelSubscribedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRefreshingRef = useRef(false);
  const pendingRefreshRef = useRef(false);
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
    if (isRefreshingRef.current) {
      pendingRefreshRef.current = true;
      return;
    }

    isRefreshingRef.current = true;
    try {
      const supabase = createClient();
      const [
        { data: roomData, error: roomErr },
        { data: membersData, error: membersErr },
        { data: cycleData },
        { data: expensesData, error: expensesErr },
      ] = await Promise.all([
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
          .from("settlement_cycles")
          .select("id, status")
          .eq("room_id", room.id)
          .eq("status", "open")
          .limit(1)
          .maybeSingle(),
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

      // Open cycle is fetched in parallel so refresh never depends on stale closure state
      void cycleData;

      if (!roomErr && roomData) {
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

      if (!membersErr && membersData) {
        setMembers(membersData as RoomMember[]);
      }

      if (!expensesErr && expensesData) {
        const mapped: ExpenseItem[] = (expensesData as RawExpenseRow[]).map(
          ({ expense_splits, ...rest }) => ({
            ...rest,
            splits: expense_splits ?? [],
          }),
        );
        setExpenses(mapped);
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

  const notifyRoomUpdated = useCallback((reason?: string) => {
    const channel = channelRef.current;
    if (!channel || !channelSubscribedRef.current) return;
    try {
      void channel.send({
        type: "broadcast",
        event: "room_sync",
        payload: { reason: reason || "update", ts: Date.now() },
      });
    } catch {
      // Never block user flow if broadcast fails
    }
  }, []);

  // Guard cross-account sessions and keep Realtime JWT synced on refresh
  useEffect(() => {
    const expectedUserId = currentUserId || currentMember.user_id;
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        window.location.replace("/login");
        return;
      }
      if (session?.access_token) {
        void supabase.realtime.setAuth(session.access_token);
      }
      if (session?.user?.id && session.user.id !== expectedUserId) {
        window.location.reload();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [currentUserId, currentMember.user_id]);

  // 1. Two-layer Realtime sync (Layer 1: Broadcast ping, Layer 2: Postgres Changes)
  useEffect(() => {
    let cancelled = false;
    let activeChannel: RealtimeChannel | null = null;
    const supabase = createClient();

    function scheduleRefresh() {
      if (cancelled) return;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        if (!cancelled) {
          void refreshRef.current();
        }
      }, 120);
    }

    async function connectRealtime() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled) return;

      if (session?.access_token) {
        await supabase.realtime.setAuth(session.access_token);
      }
      if (cancelled) return;

      const channel = supabase
        .channel(`room-sync-${room.id}`, {
          config: { broadcast: { self: false } },
        })
        .on("broadcast", { event: "room_sync" }, scheduleRefresh)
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
        );

      activeChannel = channel;
      channelRef.current = channel;
      channelSubscribedRef.current = false;

      channel.subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") {
          channelSubscribedRef.current = true;
          if (hasSubscribedOnceRef.current) {
            void refreshRef.current();
          }
          hasSubscribedOnceRef.current = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          channelSubscribedRef.current = false;
          if (retryTimerRef.current) {
            clearTimeout(retryTimerRef.current);
          }
          retryTimerRef.current = setTimeout(() => {
            if (!cancelled) {
              setRealtimeRetryKey((k) => k + 1);
            }
          }, 2000);
        }
      });
    }

    void connectRealtime();

    return () => {
      cancelled = true;
      channelSubscribedRef.current = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
      if (activeChannel) {
        if (channelRef.current === activeChannel) {
          channelRef.current = null;
        }
        void supabase.removeChannel(activeChannel);
      }
    };
  }, [room.id, realtimeRetryKey]);

  // 2. Auto-sync session token & room data when returning to app
  useEffect(() => {
    function handleResumeSync() {
      if (document.visibilityState === "hidden") return;
      const supabase = createClient();
      void supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.access_token) {
          void supabase.realtime.setAuth(session.access_token);
        }
      });
      void refreshRef.current();
    }

    document.addEventListener("visibilitychange", handleResumeSync);
    window.addEventListener("focus", handleResumeSync);
    window.addEventListener("online", handleResumeSync);

    return () => {
      document.removeEventListener("visibilitychange", handleResumeSync);
      window.removeEventListener("focus", handleResumeSync);
      window.removeEventListener("online", handleResumeSync);
    };
  }, []);

  // 3. Listen to Service Worker PUSH_NAVIGATE messages (especially for iOS PWA)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    function handleSwMessage(event: MessageEvent) {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === "PUSH_NAVIGATE" && data.url) {
        void refreshRef.current();
        router.push(data.url);
      }
    }

    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, [router]);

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

        notifyRoomUpdated("split_updated");
        await refreshRef.current();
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
