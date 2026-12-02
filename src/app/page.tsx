import { createClient } from "@/lib/supabase/server";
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

  const { data: membership } = await supabase
    .from("room_members")
    .select("room_id")
    .eq("user_id", user.id)
    .is("left_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (membership?.room_id) {
    redirect(`/room/${membership.room_id}`);
  }

  redirect("/onboarding");
  return null;
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <HomeRedirect />
    </Suspense>
  );
}
