"use client";

import { createClient } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

interface UseRoomRealtimeParams {
  roomId: string;
  expectedUserId: string;
  onRefresh: () => Promise<void>;
}

export function useRoomRealtime({
  roomId,
  expectedUserId,
  onRefresh,
}: UseRoomRealtimeParams) {
  const router = useRouter();
  const [realtimeRetryKey, setRealtimeRetryKey] = useState(0);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const channelSubscribedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasSubscribedOnceRef = useRef(false);
  const refreshRef = useRef(onRefresh);

  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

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

  // Guard cross-account sessions and keep Realtime JWT synced on token refresh
  useEffect(() => {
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
  }, [expectedUserId]);

  // Two-layer Realtime sync (Layer 1: Broadcast ping, Layer 2: Postgres Changes)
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
        .channel(`room-sync-${roomId}`, {
          config: { broadcast: { self: false } },
        })
        .on("broadcast", { event: "room_sync" }, scheduleRefresh)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "expenses",
            filter: `room_id=eq.${roomId}`,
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
            filter: `room_id=eq.${roomId}`,
          },
          scheduleRefresh,
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "rooms",
            filter: `id=eq.${roomId}`,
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
  }, [roomId, realtimeRetryKey]);

  // Auto-sync session token & room data when returning to foreground/online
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

  // Listen to Service Worker PUSH_NAVIGATE messages (especially for iOS PWA)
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

  return { notifyRoomUpdated };
}
