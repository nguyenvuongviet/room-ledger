import { createClient } from "@/lib/supabase/server";
import { NextResponse, connection } from "next/server";
import * as webpush from "web-push";

interface SendPushBody {
  roomId: string;
  targetMemberIds: string[];
  title: string;
  body: string;
  url: string;
  tag?: string;
  includeSelf?: boolean;
}

interface PushSubRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function POST(request: Request) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;

  if (!publicKey || !privateKey) {
    return NextResponse.json(
      { error: "VAPID keys are not configured" },
      { status: 503 },
    );
  }

  webpush.setVapidDetails("mailto:sotro@roomledger.app", publicKey, privateKey);

  let payload: SendPushBody;
  try {
    payload = (await request.json()) as SendPushBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    typeof payload.roomId !== "string" ||
    !payload.roomId.trim() ||
    !Array.isArray(payload.targetMemberIds) ||
    payload.targetMemberIds.length === 0 ||
    payload.targetMemberIds.some((id) => typeof id !== "string" || !id.trim()) ||
    typeof payload.title !== "string" ||
    !payload.title.trim() ||
    typeof payload.body !== "string" ||
    !payload.body.trim()
  ) {
    return NextResponse.json({ sent: 0, failed: 0, total: 0 });
  }

  const safeUrl =
    typeof payload.url === "string" && payload.url.startsWith("/")
      ? payload.url
      : `/room/${payload.roomId}`;

  const { data: subsData, error: rpcError } = await supabase.rpc(
    "get_room_push_subscriptions",
    {
      p_room_id: payload.roomId,
      p_target_member_ids: payload.targetMemberIds,
      p_include_self: Boolean(payload.includeSelf),
    },
  );

  if (rpcError) {
    return NextResponse.json(
      { error: "Failed to fetch subscriptions" },
      { status: 500 },
    );
  }

  const subs = (subsData ?? []) as PushSubRow[];
  if (subs.length === 0) {
    return NextResponse.json({ sent: 0, failed: 0, total: 0 });
  }

  const notificationPayload = JSON.stringify({
    title: payload.title.slice(0, 120),
    body: payload.body.slice(0, 300),
    url: safeUrl,
    tag:
      typeof payload.tag === "string" && payload.tag.trim()
        ? payload.tag.slice(0, 80)
        : "so-tro-notification",
  });

  const results = await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          notificationPayload,
        );
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? (err as { statusCode?: number }).statusCode
            : undefined;

        if (statusCode === 404 || statusCode === 410) {
          await supabase.rpc("remove_expired_push_subscription", {
            p_endpoint: sub.endpoint,
          });
        }
        throw err;
      }
    }),
  );

  const sent = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.length - sent;

  return NextResponse.json({ sent, failed, total: subs.length });
}
