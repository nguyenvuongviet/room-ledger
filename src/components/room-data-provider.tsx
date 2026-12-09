"use client";

import { useNetworkStatus } from "@/hooks/use-network-status";
import { useRoomRealtime } from "@/hooks/use-room-realtime";
import {
  useRoomSettlementActions,
  type BatchSplitActionResult,
  type ProviderActionResult,
} from "@/hooks/use-room-settlement-actions";
import { setLastRoomCookie } from "@/lib/cookies";
import {
  formatMonthLabelPadded,
  formatYearMonthKey,
  getVietnamYearMonth,
  parseCycleYearMonth,
} from "@/lib/date";
import {
  readRoomOfflineCache,
  withRpcTimeout,
  writeRoomOfflineCache,
} from "@/lib/offline";
import { tryAutoSubscribePush } from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import {
  fetchExpensesForCycle,
  fetchRoomSnapshot,
  fetchTransfersForCycle,
} from "@/lib/supabase/room-service";
import type {
  CyclePendingSummary,
  ExpenseItem,
  MyRoomSummary,
  PairwiseNetDebt,
  PaymentMethod,
  RoomInfo,
  RoomInitialData,
  RoomMember,
  SettlementCycle,
  SettlementTransfer,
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
  transfers: SettlementTransfer[];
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
  optimisticSettlePairwiseNet: (params: {
    pair: PairwiseNetDebt;
    action: "claim" | "confirm" | "revert";
    paymentMethod?: PaymentMethod | null;
    methodDisplayLabel?: string;
  }) => Promise<ProviderActionResult>;
  optimisticConfirmLegacyTransfer: (params: {
    transfer: SettlementTransfer;
    matchingPair?: PairwiseNetDebt;
  }) => Promise<ProviderActionResult>;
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
  const [transfers, setTransfers] = useState<SettlementTransfer[]>(
    initialData.transfers ?? [],
  );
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
      const cycleTransfers = desiredCycleId
        ? cached.transfersByCycleId?.[desiredCycleId]
        : undefined;
      if (cycleExpenses) {
        selectedCycleIdRef.current = desiredCycleId;
        setSelectedCycleId(desiredCycleId);
        setExpenses(cycleExpenses);
        setTransfers(cycleTransfers ?? cached.transfers ?? []);
      } else {
        if (cached.activeCycleId) {
          selectedCycleIdRef.current = cached.activeCycleId;
          setSelectedCycleId(cached.activeCycleId);
        }
        setExpenses(cached.expenses);
        setTransfers(cached.transfers ?? []);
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
        transfers: initialData.transfers ?? [],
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

      if (
        snapshot.roomError ||
        snapshot.membersError ||
        snapshot.expensesError
      ) {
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
      let nextTransfers = transfers;
      let nextCycleId = selectedCycleIdRef.current;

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
        const [{ expenses: newCycleExpenses }, newCycleTransfers] =
          await Promise.all([
            fetchExpensesForCycle(supabase, room.id, newOpenCycle.id),
            fetchTransfersForCycle(supabase, newOpenCycle.id),
          ]);
        if (newCycleExpenses) {
          nextExpenses = newCycleExpenses;
          setExpenses(newCycleExpenses);
        }
        nextTransfers = newCycleTransfers;
        setTransfers(newCycleTransfers);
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
        nextTransfers = snapshot.transfers;
        setTransfers(snapshot.transfers);
      }

      if (!snapshot.roomError && !snapshot.expensesError && nextRoom) {
        writeRoomOfflineCache(room.id, {
          room: nextRoom,
          members: nextMembers,
          cycles: snapshot.cycles,
          activeCycleId: nextCycleId,
          expenses: nextExpenses,
          transfers: nextTransfers,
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
  }, [room, members, expenses, transfers, currentMember.id, applyOfflineCache]);

  const selectCycle = useCallback(
    async (cycleId: string) => {
      if (!cycleId || cycleId === selectedCycleIdRef.current) return;
      const reqId = ++cycleSwitchReqRef.current;
      selectedCycleIdRef.current = cycleId;
      setSelectedCycleId(cycleId);

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const cached = readRoomOfflineCache(room.id);
        const cachedCycleExpenses = cached?.expensesByCycleId?.[cycleId];
        const cachedCycleTransfers = cached?.transfersByCycleId?.[cycleId];
        if (cachedCycleExpenses) {
          setExpenses(cachedCycleExpenses);
        }
        if (cachedCycleTransfers) {
          setTransfers(cachedCycleTransfers);
        }
        return;
      }

      setLoadingCycle(true);

      try {
        const supabase = createClient();
        const [{ expenses: nextExpenses, error }, nextTransfers] =
          await withRpcTimeout(
            Promise.all([
              fetchExpensesForCycle(supabase, room.id, cycleId),
              fetchTransfersForCycle(supabase, cycleId),
            ]),
          );
        if (cycleSwitchReqRef.current !== reqId) return;
        if (!error && nextExpenses) {
          setExpenses(nextExpenses);
          setTransfers(nextTransfers);
          writeRoomOfflineCache(room.id, {
            room,
            members,
            cycles,
            activeCycleId: cycleId,
            expenses: nextExpenses,
            transfers: nextTransfers,
            cyclePendingSummaries,
            monthlyTotalsByKey,
            cachedAt: new Date().toISOString(),
          });
        } else {
          const cached = readRoomOfflineCache(room.id);
          const cachedCycleExpenses = cached?.expensesByCycleId?.[cycleId];
          const cachedCycleTransfers = cached?.transfersByCycleId?.[cycleId];
          if (cachedCycleExpenses) {
            setExpenses(cachedCycleExpenses);
          }
          if (cachedCycleTransfers) {
            setTransfers(cachedCycleTransfers);
          }
        }
      } catch {
        const cached = readRoomOfflineCache(room.id);
        const cachedCycleExpenses = cached?.expensesByCycleId?.[cycleId];
        const cachedCycleTransfers = cached?.transfersByCycleId?.[cycleId];
        if (cachedCycleExpenses) {
          setExpenses(cachedCycleExpenses);
        }
        if (cachedCycleTransfers) {
          setTransfers(cachedCycleTransfers);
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

  const {
    optimisticUpdateSplitStatus,
    optimisticBatchUpdateSplitStatus,
    optimisticSettlePairwiseNet,
    optimisticConfirmLegacyTransfer,
    optimisticDeleteExpense,
  } = useRoomSettlementActions({
    roomId: room.id,
    currentMember,
    expenses,
    setExpenses,
    transfers,
    setTransfers,
    refreshRef,
    notifyRoomUpdated,
  });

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
      transfers,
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
      optimisticSettlePairwiseNet,
      optimisticConfirmLegacyTransfer,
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
      transfers,
      isOnline,
      justReconnected,
      pushEnabled,
      selectCycle,
      refreshRoomData,
      notifyRoomUpdated,
      optimisticUpdateRoom,
      optimisticUpdateSplitStatus,
      optimisticBatchUpdateSplitStatus,
      optimisticSettlePairwiseNet,
      optimisticConfirmLegacyTransfer,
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
