import { MusicProvider } from "@/components/music-provider";
import { OfflineBanner } from "@/components/offline-banner";
import { RoomBottomNav } from "@/components/room-bottom-nav";
import { RoomDataProvider } from "@/components/room-data-provider";
import { RoomTopHeader } from "@/components/room-top-header";
import {
  fetchMyActiveRooms,
  fetchRoomSnapshot,
} from "@/lib/supabase/room-service";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";

interface RoomLayoutProps {
  children: ReactNode;
  params: Promise<{ roomId: string }>;
}

function RoomLayoutFallback() {
  return (
    <div className="space-y-4 px-4 pt-5 pb-32 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-5 w-36 rounded-lg bg-white/60" />
          <div className="h-3 w-44 rounded-lg bg-white/45" />
        </div>
        <div className="h-7 w-28 rounded-full bg-white/60" />
      </div>
      <div className="glass-card h-36 w-full" />
      <div className="glass-card h-24 w-full" />
      <div className="glass-card h-24 w-full" />
    </div>
  );
}

async function RoomLayoutGuard({ children, params }: RoomLayoutProps) {
  await connection();
  const { roomId } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [snapshot, myRooms] = await Promise.all([
    fetchRoomSnapshot(supabase, roomId, { currentUserId: user.id }),
    fetchMyActiveRooms(supabase, user.id),
  ]);

  if (!snapshot.room) {
    redirect("/");
  }

  const members = snapshot.members ?? [];
  const currentMember = members.find((m) => m.user_id === user.id);

  if (!currentMember || currentMember.left_at) {
    redirect("/");
  }

  return (
    <RoomDataProvider
      key={`${roomId}:${user.id}`}
      currentUserId={user.id}
      initialData={{
        room: snapshot.room,
        myRooms,
        members,
        currentMemberId: currentMember.id,
        cycles: snapshot.cycles,
        activeCycleId: snapshot.activeCycleId,
        expenses: snapshot.expenses ?? [],
        transfers: snapshot.transfers,
        cyclePendingSummaries: snapshot.cyclePendingSummaries,
        monthlyTotalsByKey: snapshot.monthlyTotalsByKey,
      }}
    >
      <MusicProvider>
        <div className="relative min-h-dvh">
          <main className="pb-32 pt-[env(safe-area-inset-top)]">
            <RoomTopHeader />
            <OfflineBanner />
            {children}
          </main>
          <RoomBottomNav roomId={roomId} />
        </div>
      </MusicProvider>
    </RoomDataProvider>
  );
}

export const instant = false;

export default function RoomLayout({ children, params }: RoomLayoutProps) {
  return (
    <Suspense fallback={<RoomLayoutFallback />}>
      <RoomLayoutGuard params={params}>{children}</RoomLayoutGuard>
    </Suspense>
  );
}
