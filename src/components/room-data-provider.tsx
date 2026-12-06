"use client";

import { useNetworkStatus } from "@/hooks/use-network-status";
import { useRoomRealtime } from "@/hooks/use-room-realtime";
import { setLastRoomCookie } from "@/lib/cookies";
import {
  formatMonthLabelPadded,
  formatYearMonthKey,
  getVietnamYearMonth,
  parseCycleYearMonth,
} from "@/lib/date";
import { formatPaymentMethod, formatVND } from "@/lib/format";
import {
  RPC_TIMEOUT_MESSAGE,
  isRpcTimeoutError,
  readRoomOfflineCache,
  withRpcTimeout,
  writeRoomOfflineCache,
} from "@/lib/offline";
import {
  triggerPushNotification,
  tryAutoSubscribePush,
} from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import {
  fetchExpensesForCycle,
  fetchRoomSnapshot,
  softDeleteExpenseRecord,
  updateSplitPaymentStatus,
} from "@/lib/supabase/room-service";
import type {
  CyclePendingSummary,
  ExpenseItem,
  ExpenseSplit,
  MyRoomSummary,
  PaymentMethod,
  RoomInfo,
  RoomInitialData,
  RoomMember,
  SettlementCycle,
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

interface BatchSplitActionResult {
  error: string | null;
  succeededIds: string[];
  failedCount: number;
}

interface PastCycleAlert {
  cycle: SettlementCycle;
  label: string;
  myPendingCount: number;
  myPayCount: number;
  myCollectCount: number;
}

interface RoomDataContextValue {
  room: RoomInfo;
  myRooms: MyRoomSummary[];
  members: RoomMember[];
  activeMembers: RoomMember[];
  currentMember: RoomMember;
  cycles: SettlementCycle[];
  openCycle: SettlementCycle | null;
  selectedCycleId: string;
  selectedCycle: SettlementCycle | null;
  selectedCycleLabel: string;
  isViewingPastCycle: boolean;
  loadingCycle: boolean;
  cyclePendingSummaries: Record<string, CyclePendingSummary>;
  pastCyclesWithMyPending: PastCycleAlert[];
  monthlyTotalsByKey: Record<string, number>;
  expenses: ExpenseItem[];
  isOnline: boolean;
  justReconnected: boolean;
  pushEnabled: boolean;
  setPushEnabled: (enabled: boolean) => void;
  selectCycle: (cycleId: string) => Promise<void>;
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
  const [cycles, setCycles] = useState<SettlementCycle[]>(initialData.cycles);
  const [selectedCycleId, setSelectedCycleId] = useState<string>(
    initialData.activeCycleId,
  );
  const [expenses, setExpenses] = useState<ExpenseItem[]>(initialData.expenses);
  const [cyclePendingSummaries, setCyclePendingSummaries] = useState<
    Record<string, CyclePendingSummary>
  >(initialData.cyclePendingSummaries);
  const [monthlyTotalsByKey, setMonthlyTotalsByKey] = useState<
    Record<string, number>
  >(initialData.monthlyTotalsByKey);
  const [loadingCycle, setLoadingCycle] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);

  const isRefreshingRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const splitInFlightRef = useRef<Set<string>>(new Set());
  const batchInFlightRef = useRef(false);
  const deleteInFlightRef = useRef(false);
  const selectedCycleIdRef = useRef(selectedCycleId);
  const prevOpenCycleIdRef = useRef(
    initialData.cycles.find((c) => c.status === "open")?.id ??
      initialData.activeCycleId,
  );
  const lastRolloverCheckRef = useRef<{ ymKey: string; ts: number } | null>(
    null,
  );
  const cycleSwitchReqRef = useRef(0);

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

  const openCycle = useMemo(
    () => cycles.find((c) => c.status === "open") ?? cycles[0] ?? null,
    [cycles],
  );

  const selectedCycle = useMemo(
    () => cycles.find((c) => c.id === selectedCycleId) ?? openCycle ?? null,
    [cycles, selectedCycleId, openCycle],
  );

  const selectedCycleLabel = useMemo(() => {
    if (!selectedCycle) {
      return formatMonthLabelPadded(getVietnamYearMonth());
    }
    return formatMonthLabelPadded(
      parseCycleYearMonth(selectedCycle.name, selectedCycle.created_at),
    );
  }, [selectedCycle]);

  const isViewingPastCycle = Boolean(
    openCycle && selectedCycle && selectedCycle.id !== openCycle.id,
  );

  const pastCyclesWithMyPending = useMemo<PastCycleAlert[]>(() => {
    return cycles
      .filter((c) => !openCycle || c.id !== openCycle.id)
      .map((cycle) => {
        const summary = cyclePendingSummaries[cycle.id];
        return {
          cycle,
          label: formatMonthLabelPadded(
            parseCycleYearMonth(cycle.name, cycle.created_at),
          ),
          myPendingCount: summary?.myPendingCount ?? 0,
          myPayCount: summary?.myPayCount ?? 0,
          myCollectCount: summary?.myCollectCount ?? 0,
        };
      })
      .filter((item) => item.myPendingCount > 0);
  }, [cycles, openCycle, cyclePendingSummaries]);

  useEffect(() => {
    selectedCycleIdRef.current = selectedCycleId;
  }, [selectedCycleId]);

  useEffect(() => {
    if (!lastRolloverCheckRef.current) {
      lastRolloverCheckRef.current = {
        ymKey: formatYearMonthKey(getVietnamYearMonth()),
        ts: Date.now(),
      };
    }
  }, []);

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

  const applyOfflineCache = useCallback(
    (targetCycleId?: string) => {
      const cached = readRoomOfflineCache(room.id);
      if (!cached) return false;
      setRoom(cached.room);
      setMembers(cached.members);
      setCycles(cached.cycles);
      setCyclePendingSummaries(cached.cyclePendingSummaries);
      setMonthlyTotalsByKey(cached.monthlyTotalsByKey);

      const desiredCycleId =
        targetCycleId || selectedCycleIdRef.current || cached.activeCycleId;
      const cycleExpenses = desiredCycleId
        ? cached.expensesByCycleId?.[desiredCycleId]
        : undefined;
      if (cycleExpenses) {
        selectedCycleIdRef.current = desiredCycleId;
        setSelectedCycleId(desiredCycleId);
        setExpenses(cycleExpenses);
      } else {
        if (cached.activeCycleId) {
          selectedCycleIdRef.current = cached.activeCycleId;
          setSelectedCycleId(cached.activeCycleId);
        }
        setExpenses(cached.expenses);
      }
      return true;
    },
    [room.id],
  );

  useEffect(() => {
    let active = true;
    async function syncCacheOnMount() {
      await Promise.resolve();
      if (!active) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        applyOfflineCache(initialData.activeCycleId);
        return;
      }
      writeRoomOfflineCache(initialData.room.id, {
        room: initialData.room,
        members: initialData.members,
        cycles: initialData.cycles,
        activeCycleId: initialData.activeCycleId,
        expenses: initialData.expenses,
        cyclePendingSummaries: initialData.cyclePendingSummaries,
        monthlyTotalsByKey: initialData.monthlyTotalsByKey,
        cachedAt: new Date().toISOString(),
      });
    }
    void syncCacheOnMount();
    return () => {
      active = false;
    };
  }, [applyOfflineCache, initialData]);

  const refreshRoomData = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      applyOfflineCache();
      return;
    }

    if (isRefreshingRef.current) {
      pendingRefreshRef.current = true;
      return;
    }

    isRefreshingRef.current = true;
    try {
      const supabase = createClient();
      const now = Date.now();
      const currentVnKey = formatYearMonthKey(getVietnamYearMonth());
      const prevCheck = lastRolloverCheckRef.current;
      const shouldRunRollover =
        !prevCheck ||
        prevCheck.ymKey !== currentVnKey ||
        now - prevCheck.ts > 60_000;

      if (shouldRunRollover) {
        lastRolloverCheckRef.current = { ymKey: currentVnKey, ts: now };
      }

      const snapshot = await withRpcTimeout(
        fetchRoomSnapshot(supabase, room.id, {
          selectedCycleId: selectedCycleIdRef.current,
          currentMemberId: currentMember.id,
          runRollover: shouldRunRollover,
        }),
      );

      if (snapshot.roomError || snapshot.membersError || snapshot.expensesError) {
        applyOfflineCache();
      }

      const nextRoom =
        !snapshot.roomError && snapshot.room ? snapshot.room : room;
      const nextMembers =
        !snapshot.membersError && snapshot.members ? snapshot.members : members;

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

      setCycles(snapshot.cycles);
      setCyclePendingSummaries(snapshot.cyclePendingSummaries);
      setMonthlyTotalsByKey(snapshot.monthlyTotalsByKey);

      const newOpenCycle =
        snapshot.cycles.find((c) => c.status === "open") ??
        snapshot.cycles[0] ??
        null;

      let nextExpenses = expenses;
      let nextCycleId = selectedCycleIdRef.current;

      // Auto-advance view if rollover created a new open cycle while user was on the previous open cycle
      if (
        newOpenCycle &&
        prevOpenCycleIdRef.current &&
        newOpenCycle.id !== prevOpenCycleIdRef.current &&
        selectedCycleIdRef.current === prevOpenCycleIdRef.current
      ) {
        prevOpenCycleIdRef.current = newOpenCycle.id;
        selectedCycleIdRef.current = newOpenCycle.id;
        nextCycleId = newOpenCycle.id;
        setSelectedCycleId(newOpenCycle.id);
        const { expenses: newCycleExpenses } = await fetchExpensesForCycle(
          supabase,
          room.id,
          newOpenCycle.id,
        );
        if (newCycleExpenses) {
          nextExpenses = newCycleExpenses;
          setExpenses(newCycleExpenses);
        }
      } else {
        if (newOpenCycle) {
          prevOpenCycleIdRef.current = newOpenCycle.id;
        }
        if (
          snapshot.activeCycleId &&
          snapshot.activeCycleId !== selectedCycleIdRef.current
        ) {
          selectedCycleIdRef.current = snapshot.activeCycleId;
          nextCycleId = snapshot.activeCycleId;
          setSelectedCycleId(snapshot.activeCycleId);
        }
        if (!snapshot.expensesError && snapshot.expenses) {
          nextExpenses = snapshot.expenses;
          setExpenses(snapshot.expenses);
        }
      }

      if (!snapshot.roomError && !snapshot.expensesError && nextRoom) {
        writeRoomOfflineCache(room.id, {
          room: nextRoom,
          members: nextMembers,
          cycles: snapshot.cycles,
          activeCycleId: nextCycleId,
          expenses: nextExpenses,
          cyclePendingSummaries: snapshot.cyclePendingSummaries,
          monthlyTotalsByKey: snapshot.monthlyTotalsByKey,
          cachedAt: new Date().toISOString(),
        });
      }
    } catch {
      applyOfflineCache();
    } finally {
      isRefreshingRef.current = false;
      if (pendingRefreshRef.current) {
        pendingRefreshRef.current = false;
        void refreshRef.current();
      }
    }
  }, [room, members, expenses, currentMember.id, applyOfflineCache]);

  const selectCycle = useCallback(
    async (cycleId: string) => {
      if (!cycleId || cycleId === selectedCycleIdRef.current) return;
      const reqId = ++cycleSwitchReqRef.current;
      selectedCycleIdRef.current = cycleId;
      setSelectedCycleId(cycleId);

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const cached = readRoomOfflineCache(room.id);
        const cachedCycleExpenses = cached?.expensesByCycleId?.[cycleId];
        if (cachedCycleExpenses) {
          setExpenses(cachedCycleExpenses);
        }
        return;
      }

      setLoadingCycle(true);

      try {
        const supabase = createClient();
        const { expenses: nextExpenses, error } = await withRpcTimeout(
          fetchExpensesForCycle(supabase, room.id, cycleId),
        );
        if (cycleSwitchReqRef.current !== reqId) return;
        if (!error && nextExpenses) {
          setExpenses(nextExpenses);
          writeRoomOfflineCache(room.id, {
            room,
            members,
            cycles,
            activeCycleId: cycleId,
            expenses: nextExpenses,
            cyclePendingSummaries,
            monthlyTotalsByKey,
            cachedAt: new Date().toISOString(),
          });
        } else {
          const cached = readRoomOfflineCache(room.id);
          const cachedCycleExpenses = cached?.expensesByCycleId?.[cycleId];
          if (cachedCycleExpenses) {
            setExpenses(cachedCycleExpenses);
          }
        }
      } catch {
        const cached = readRoomOfflineCache(room.id);
        const cachedCycleExpenses = cached?.expensesByCycleId?.[cycleId];
        if (cachedCycleExpenses) {
          setExpenses(cachedCycleExpenses);
        }
      } finally {
        if (cycleSwitchReqRef.current === reqId) {
          setLoadingCycle(false);
        }
      }
    },
    [room, members, cycles, cyclePendingSummaries, monthlyTotalsByKey],
  );

  const refreshRef = useRef(refreshRoomData);
  useEffect(() => {
    refreshRef.current = refreshRoomData;
  }, [refreshRoomData]);

  const { isOnline, justReconnected } = useNetworkStatus({
    onReconnect: () => {
      void refreshRef.current();
    },
  });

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
            const wasConfirmed = matchedSplit.status === "confirmed";
            triggerPushNotification({
              roomId: room.id,
              targetMemberIds: [matchedSplit.member_id],
              title: wasConfirmed
                ? `${currentMember.display_name} đã hoàn tác thanh toán`
                : `${currentMember.display_name} báo chưa nhận được tiền`,
              body: wasConfirmed
                ? `${matchedExpense.title} • ${formatVND(matchedSplit.amount)} đã chuyển lại về Chưa trả`
                : `${matchedExpense.title} • ${formatVND(matchedSplit.amount)} — vui lòng kiểm tra lại giao dịch`,
              url: `/room/${room.id}/settle?tab=pay`,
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
    [expenses, notifyRoomUpdated],
  );

  const value = useMemo<RoomDataContextValue>(
    () => ({
      room,
      myRooms,
      members,
      activeMembers,
      currentMember,
      cycles,
      openCycle,
      selectedCycleId,
      selectedCycle,
      selectedCycleLabel,
      isViewingPastCycle,
      loadingCycle,
      cyclePendingSummaries,
      pastCyclesWithMyPending,
      monthlyTotalsByKey,
      expenses,
      isOnline,
      justReconnected,
      pushEnabled,
      setPushEnabled,
      selectCycle,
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
      cycles,
      openCycle,
      selectedCycleId,
      selectedCycle,
      selectedCycleLabel,
      isViewingPastCycle,
      loadingCycle,
      cyclePendingSummaries,
      pastCyclesWithMyPending,
      monthlyTotalsByKey,
      expenses,
      isOnline,
      justReconnected,
      pushEnabled,
      selectCycle,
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
