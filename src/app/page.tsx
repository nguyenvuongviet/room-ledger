import { LAST_ROOM_COOKIE_NAME } from "@/lib/cookies";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

async function HomeRedirect() {
  await connection();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: memberships } = await supabase
    .from("room_members")
    .select("room_id")
    .eq("user_id", user.id)
    .is("left_at", null)
    .order("created_at", { ascending: false });

  const activeRooms = memberships ?? [];
  if (activeRooms.length === 0) {
    redirect("/onboarding");
  }

  const cookieStore = await cookies();
  const lastRoomId = cookieStore.get(LAST_ROOM_COOKIE_NAME)?.value;

  if (lastRoomId && activeRooms.some((m) => m.room_id === lastRoomId)) {
    redirect(`/room/${lastRoomId}`);
  }

  redirect(`/room/${activeRooms[0].room_id}`);
  return null;
}

export const instant = false;

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <HomeRedirect />
    </Suspense>
  );
}
