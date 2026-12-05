"use client";

interface LoadMoreButtonProps {
  remainingCount: number;
  unitLabel?: string;
  onClick: () => void;
  className?: string;
}

/**
 * Standardized incremental pagination button (`Xem thêm (còn X khoản)`).
 */
export function LoadMoreButton({
  remainingCount,
  unitLabel = "khoản",
  onClick,
  className = "mt-3 flex w-full items-center justify-center rounded-2xl border border-white/80 bg-white/75 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:bg-white active:scale-[0.98]",
}: LoadMoreButtonProps) {
  if (remainingCount <= 0) return null;

  return (
    <button type="button" onClick={onClick} className={className}>
      Xem thêm (còn {remainingCount} {unitLabel})
    </button>
  );
}
