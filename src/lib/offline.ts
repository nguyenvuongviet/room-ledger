"use client";

import type {
  CyclePendingSummary,
  ExpenseGroupId,
  ExpenseItem,
  RoomInfo,
  RoomMember,
  SettlementCycle,
  SettlementTransfer,
} from "@/types";
import { useSyncExternalStore } from "react";

export const DEFAULT_RPC_TIMEOUT_MS = 15_000;

export const RPC_TIMEOUT_MESSAGE =
  "Mạng yếu hoặc phản hồi chậm. Vui lòng kiểm tra lại Sổ chợ trước khi thử lại để tránh ghi trùng.";

export class RpcTimeoutError extends Error {
  constructor(message = RPC_TIMEOUT_MESSAGE) {
    super(message);
    this.name = "RpcTimeoutError";
  }
}

export function isRpcTimeoutError(error: unknown): boolean {
  return error instanceof RpcTimeoutError;
}

/**
 * Races an async RPC promise against a fixed timeout so slow mobile connections
 * never freeze UI buttons indefinitely.
 */
export async function withRpcTimeout<T>(
  promise: Promise<T>,
  timeoutMs = DEFAULT_RPC_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new RpcTimeoutError());
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Offline Read Cache (`room_cache_${roomId}`)                               */
/* -------------------------------------------------------------------------- */

export interface OfflineRoomCachePayload {
  room: RoomInfo;
  members: RoomMember[];
  cycles: SettlementCycle[];
  activeCycleId: string;
  expenses: ExpenseItem[];
  expensesByCycleId?: Record<string, ExpenseItem[]>;
  transfers?: SettlementTransfer[];
  transfersByCycleId?: Record<string, SettlementTransfer[]>;
  cyclePendingSummaries: Record<string, CyclePendingSummary>;
  monthlyTotalsByKey: Record<string, number>;
  cachedAt: string;
}

function getRoomCacheKey(roomId: string): string {
  return `room_cache_${roomId}`;
}

export function writeRoomOfflineCache(
  roomId: string,
  payload: OfflineRoomCachePayload,
): void {
  if (typeof window === "undefined" || !roomId) return;
  try {
    const existing = readRoomOfflineCache(roomId);
    const mergedExpensesByCycle: Record<string, ExpenseItem[]> = {
      ...(existing?.expensesByCycleId ?? {}),
      ...(payload.expensesByCycleId ?? {}),
    };
    const mergedTransfersByCycle: Record<string, SettlementTransfer[]> = {
      ...(existing?.transfersByCycleId ?? {}),
      ...(payload.transfersByCycleId ?? {}),
    };
    if (payload.activeCycleId) {
      mergedExpensesByCycle[payload.activeCycleId] = payload.expenses;
      if (payload.transfers) {
        mergedTransfersByCycle[payload.activeCycleId] = payload.transfers;
      }
    }

    const nextPayload: OfflineRoomCachePayload = {
      ...payload,
      expensesByCycleId: mergedExpensesByCycle,
      transfersByCycleId: mergedTransfersByCycle,
    };
    window.localStorage.setItem(
      getRoomCacheKey(roomId),
      JSON.stringify(nextPayload),
    );
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function readRoomOfflineCache(
  roomId: string,
): OfflineRoomCachePayload | null {
  if (typeof window === "undefined" || !roomId) return null;
  try {
    const raw = window.localStorage.getItem(getRoomCacheKey(roomId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineRoomCachePayload> | null;
    if (
      !parsed ||
      !parsed.room ||
      !Array.isArray(parsed.members) ||
      !Array.isArray(parsed.cycles) ||
      !Array.isArray(parsed.expenses)
    ) {
      return null;
    }
    return {
      room: parsed.room,
      members: parsed.members,
      cycles: parsed.cycles,
      activeCycleId: parsed.activeCycleId ?? "",
      expenses: parsed.expenses,
      expensesByCycleId: parsed.expensesByCycleId ?? {},
      transfers: parsed.transfers ?? [],
      transfersByCycleId: parsed.transfersByCycleId ?? {},
      cyclePendingSummaries: parsed.cyclePendingSummaries ?? {},
      monthlyTotalsByKey: parsed.monthlyTotalsByKey ?? {},
      cachedAt: parsed.cachedAt ?? "",
    };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Offline Expense Drafts (`room_offline_drafts_${roomId}`)                  */
/* -------------------------------------------------------------------------- */

export interface OfflineDraftItemInput {
  title: string;
  amount: number;
  groupId: ExpenseGroupId;
}

export interface OfflineExpenseDraft {
  id: string;
  roomId: string;
  createdAt: string;
  spentAt?: string;
  paidBy: string;
  splitMode: "equal" | "custom";
  selectedIds: string[];
  customAmounts: Record<string, number>;
  items: OfflineDraftItemInput[];
}

const EMPTY_DRAFTS: OfflineExpenseDraft[] = [];
const draftListenersByRoom = new Map<string, Set<() => void>>();
const draftSnapshotCache = new Map<
  string,
  { raw: string | null; value: OfflineExpenseDraft[] }
>();

function getOfflineDraftsKey(roomId: string): string {
  return `room_offline_drafts_${roomId}`;
}

function emitDraftChange(roomId: string): void {
  const listeners = draftListenersByRoom.get(roomId);
  if (!listeners) return;
  listeners.forEach((cb) => cb());
}

export function readOfflineExpenseDrafts(
  roomId: string,
): OfflineExpenseDraft[] {
  if (typeof window === "undefined" || !roomId) return EMPTY_DRAFTS;
  try {
    const key = getOfflineDraftsKey(roomId);
    const raw = window.localStorage.getItem(key);
    const cached = draftSnapshotCache.get(key);
    if (cached && cached.raw === raw) {
      return cached.value;
    }
    if (!raw) {
      draftSnapshotCache.set(key, { raw: null, value: EMPTY_DRAFTS });
      return EMPTY_DRAFTS;
    }
    const parsed = JSON.parse(raw);
    const value = Array.isArray(parsed)
      ? (parsed as OfflineExpenseDraft[]).filter(
          (d) =>
            d &&
            typeof d.id === "string" &&
            Array.isArray(d.items) &&
            d.items.length > 0,
        )
      : EMPTY_DRAFTS;
    const stableValue = value.length > 0 ? value : EMPTY_DRAFTS;
    draftSnapshotCache.set(key, { raw, value: stableValue });
    return stableValue;
  } catch {
    return EMPTY_DRAFTS;
  }
}

function writeOfflineExpenseDrafts(
  roomId: string,
  drafts: OfflineExpenseDraft[],
): void {
  if (typeof window === "undefined" || !roomId) return;
  const key = getOfflineDraftsKey(roomId);
  try {
    if (drafts.length === 0) {
      window.localStorage.removeItem(key);
      draftSnapshotCache.set(key, { raw: null, value: EMPTY_DRAFTS });
    } else {
      const raw = JSON.stringify(drafts);
      window.localStorage.setItem(key, raw);
      draftSnapshotCache.set(key, { raw, value: drafts });
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
  emitDraftChange(roomId);
}

export function addOfflineExpenseDraft(
  draft: Omit<OfflineExpenseDraft, "id" | "createdAt">,
): OfflineExpenseDraft {
  const created: OfflineExpenseDraft = {
    ...draft,
    id:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  const current = readOfflineExpenseDrafts(draft.roomId);
  writeOfflineExpenseDrafts(draft.roomId, [...current, created]);
  return created;
}

export function removeOfflineExpenseDraft(
  roomId: string,
  draftId: string,
): void {
  const current = readOfflineExpenseDrafts(roomId);
  const next = current.filter((d) => d.id !== draftId);
  writeOfflineExpenseDrafts(roomId, next);
}

/**
 * React hook subscribing to offline expense drafts for the given room via useSyncExternalStore.
 */
export function useOfflineDrafts(roomId: string): OfflineExpenseDraft[] {
  return useSyncExternalStore(
    (callback) => {
      if (typeof window === "undefined" || !roomId) return () => {};
      let set = draftListenersByRoom.get(roomId);
      if (!set) {
        set = new Set();
        draftListenersByRoom.set(roomId, set);
      }
      set.add(callback);

      const handleStorage = (event: StorageEvent) => {
        if (event.key === getOfflineDraftsKey(roomId)) {
          callback();
        }
      };
      window.addEventListener("storage", handleStorage);

      return () => {
        set.delete(callback);
        window.removeEventListener("storage", handleStorage);
      };
    },
    () => readOfflineExpenseDrafts(roomId),
    () => EMPTY_DRAFTS,
  );
}
