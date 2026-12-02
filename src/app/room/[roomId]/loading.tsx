export default function RoomLoading() {
  return (
    <div className="space-y-4 px-4 pt-5 pb-32 animate-pulse">
      {/* Header Skeleton */}
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-5 w-36 rounded-lg bg-white/65" />
          <div className="h-3 w-44 rounded-lg bg-white/45" />
        </div>
        <div className="h-7 w-28 rounded-full bg-white/65" />
      </div>

      {/* Balance Card Skeleton */}
      <div className="glass-card space-y-4 p-5">
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            <div className="h-5 w-24 rounded-full bg-emerald-500/15" />
            <div className="h-8 w-36 rounded-xl bg-slate-200/70" />
          </div>
          <div className="h-14 w-28 rounded-2xl bg-white/60" />
        </div>
        <div className="flex gap-2 border-t border-white/60 pt-3">
          <div className="h-6 w-24 rounded-xl bg-white/60" />
          <div className="h-6 w-24 rounded-xl bg-white/60" />
        </div>
      </div>

      {/* 3 Expense Card Skeletons */}
      <div className="space-y-3 pt-1">
        <div className="h-4 w-32 rounded-lg bg-white/55" />
        <div className="glass-card h-24 w-full" />
        <div className="glass-card h-24 w-full" />
        <div className="glass-card h-24 w-full" />
      </div>
    </div>
  );
}
