import { createClient } from "@/lib/supabase/client";

export interface PushTriggerPayload {
  roomId: string;
  targetMemberIds: string[];
  title: string;
  body: string;
  url: string;
  tag?: string;
  includeSelf?: boolean;
}

export function isPushSupported(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isIosBrowserNotStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);
  if (!isIos) return false;

  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in window.navigator &&
      Boolean((window.navigator as { standalone?: boolean }).standalone));

  return !isStandalone;
}

export function urlBase64ToUint8Array(
  base64String: string,
): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const registration =
      await navigator.serviceWorker.getRegistration("/sw.js");
    if (!registration) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribePushNotification(userId: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isPushSupported()) {
    return {
      ok: false,
      error: "Trình duyệt của bạn chưa hỗ trợ Web Push.",
    };
  }

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidPublicKey) {
    return {
      ok: false,
      error: "Thiếu cấu hình NEXT_PUBLIC_VAPID_PUBLIC_KEY.",
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      ok: false,
      error: "Bạn chưa cấp quyền hiển thị thông báo.",
    };
  }

  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const registration = await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }

  const json = subscription.toJSON();
  const endpoint = subscription.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    return {
      ok: false,
      error: "Không lấy được khóa đăng ký thiết bị.",
    };
  }

  const supabase = createClient();
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint,
      p256dh,
      auth,
      user_agent: window.navigator.userAgent,
    },
    { onConflict: "user_id,endpoint" },
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function unsubscribePushNotification(
  userId: string,
): Promise<void> {
  const subscription = await getCurrentSubscription();
  if (!subscription) return;

  const endpoint = subscription.endpoint;
  try {
    await subscription.unsubscribe();
  } catch {
    // Continue removing DB record even if browser unsubscribe fails
  }

  const supabase = createClient();
  await supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", userId)
    .eq("endpoint", endpoint);
}

const PUSH_OPT_OUT_KEY = "sotro_push_opted_out";

export function isPushOptedOut(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PUSH_OPT_OUT_KEY) === "true";
  } catch {
    return false;
  }
}

export function setPushOptedOut(optedOut: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (optedOut) {
      window.localStorage.setItem(PUSH_OPT_OUT_KEY, "true");
    } else {
      window.localStorage.removeItem(PUSH_OPT_OUT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function tryAutoSubscribePush(userId: string): Promise<boolean> {
  if (!isPushSupported() || isIosBrowserNotStandalone() || isPushOptedOut()) {
    return false;
  }
  if (Notification.permission === "denied") {
    return false;
  }

  try {
    const existing = await getCurrentSubscription();
    if (existing) {
      return true;
    }

    // Attempt auto-subscribe (succeeds immediately if permission is already 'granted'
    // or if browser allows prompt on mount; on iOS Safari 'default' requires a tap gesture)
    const res = await subscribePushNotification(userId);
    return res.ok;
  } catch {
    return false;
  }
}

export function triggerPushNotification(payload: PushTriggerPayload): void {
  if (typeof window === "undefined") return;
  if (!payload.targetMemberIds || payload.targetMemberIds.length === 0) return;

  void fetch("/api/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => {
    // Fire-and-forget: never block Optimistic UI
  });
}
