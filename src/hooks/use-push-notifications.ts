"use client";

import { useRoomData } from "@/components/room-data-provider";
import {
  getCurrentSubscription,
  isIosBrowserNotStandalone,
  isPushSupported,
  setPushOptedOut,
  subscribePushNotification,
  unsubscribePushNotification,
} from "@/lib/push-client";
import { useEffect, useRef, useState } from "react";

export function usePushNotifications() {
  const { room, currentMember, pushEnabled, setPushEnabled } = useRoomData();
  const [pushSupported, setPushSupported] = useState(true);
  const [iosNeedsInstall, setIosNeedsInstall] = useState(false);
  const [pushDenied, setPushDenied] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushTestStatus, setPushTestStatus] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const testTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    async function initPushState() {
      const supported = isPushSupported();
      const iosNotStandalone = isIosBrowserNotStandalone();
      if (!active) return;

      setPushSupported(supported);
      setIosNeedsInstall(iosNotStandalone);

      if (supported && "Notification" in window) {
        setPushDenied(Notification.permission === "denied");
      }

      const sub = await getCurrentSubscription();
      if (active) {
        setPushEnabled(Boolean(sub));
      }
    }
    void initPushState();
    return () => {
      active = false;
      if (testTimerRef.current) {
        clearTimeout(testTimerRef.current);
      }
    };
  }, [setPushEnabled]);

  async function togglePush() {
    if (!currentMember?.user_id || pushLoading) return;
    setPushError(null);
    setPushTestStatus(null);
    setPushLoading(true);

    try {
      if (pushEnabled) {
        setPushOptedOut(true);
        await unsubscribePushNotification(currentMember.user_id);
        setPushEnabled(false);
      } else {
        setPushOptedOut(false);
        const res = await subscribePushNotification(currentMember.user_id);
        if (!res.ok) {
          setPushError(res.error || "Không thể bật thông báo.");
          if (typeof window !== "undefined" && "Notification" in window) {
            setPushDenied(Notification.permission === "denied");
          }
          return;
        }
        setPushEnabled(true);
        setPushDenied(false);
      }
    } finally {
      setPushLoading(false);
    }
  }

  async function sendTestPush() {
    if (!currentMember) return;
    setPushError(null);
    setPushTestStatus("Đang gửi...");
    try {
      const res = await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: room.id,
          targetMemberIds: [currentMember.id],
          includeSelf: true,
          title: "Sổ trọ đã sẵn sàng!",
          body: "Bạn sẽ nhận được thông báo ngay khi có khoản chi hoặc thanh toán mới.",
          url: `/room/${room.id}/settings`,
          tag: "so-tro-test",
        }),
      });
      if (!res.ok) {
        setPushTestStatus(null);
        setPushError("Không thể gửi thông báo thử.");
        return;
      }
      setPushTestStatus("Đã gửi thông báo thử!");
      if (testTimerRef.current) {
        clearTimeout(testTimerRef.current);
      }
      testTimerRef.current = setTimeout(() => setPushTestStatus(null), 2500);
    } catch {
      setPushTestStatus(null);
      setPushError("Có lỗi kết nối khi gửi thử.");
    }
  }

  return {
    pushEnabled,
    pushSupported,
    iosNeedsInstall,
    pushDenied,
    pushLoading,
    pushTestStatus,
    pushError,
    togglePush,
    sendTestPush,
  };
}
