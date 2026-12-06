"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function getOnlineServerSnapshot(): boolean {
  return true;
}

interface UseNetworkStatusOptions {
  onReconnect?: () => void;
}

/**
 * Monitors browser connectivity (`navigator.onLine` + `online`/`offline` events).
 * Fires `onReconnect` strictly on `offline` -> `online` transitions and exposes a 2s
 * `justReconnected` flag for reconnection toast feedback.
 */
export function useNetworkStatus(options?: UseNetworkStatusOptions): {
  isOnline: boolean;
  justReconnected: boolean;
} {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getOnlineServerSnapshot,
  );
  const [justReconnected, setJustReconnected] = useState(false);

  const onReconnectRef = useRef(options?.onReconnect);
  useEffect(() => {
    onReconnectRef.current = options?.onReconnect;
  }, [options?.onReconnect]);

  useEffect(() => {
    let wasOffline =
      typeof navigator !== "undefined" ? !navigator.onLine : false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const handleOffline = () => {
      wasOffline = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      setJustReconnected(false);
    };

    const handleOnline = () => {
      if (!wasOffline) return;
      wasOffline = false;
      setJustReconnected(true);
      onReconnectRef.current?.();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        setJustReconnected(false);
        reconnectTimer = null;
      }, 2000);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
    };
  }, []);

  return { isOnline, justReconnected };
}
