"use client";

import { ChevronDown } from "lucide-react";

export const GROUP_PREVIEW_LIMIT = 5;
export const GROUP_EXPAND_STEP = 15;

interface GroupOverflowFooterProps {
  totalCount: number;
  visibleCount: number;
  onShowMore: () => void;
  onCollapse: () => void;
}

/**
 * Collapsible overflow footer shown inside Cần trả / Chờ thu partner cards
 * when a group exceeds 5 splits (`GROUP_PREVIEW_LIMIT`).
 */
export function GroupOverflowFooter({
  totalCount,
  visibleCount,
  onShowMore,
  onCollapse,
}: GroupOverflowFooterProps) {
  if (totalCount <= GROUP_PREVIEW_LIMIT) return null;
  const remaining = Math.max(totalCount - visibleCount, 0);
  const isExpanded = visibleCount > GROUP_PREVIEW_LIMIT;

  return (
    <div className="mt-1 flex items-center justify-center gap-4 pt-2">
      {remaining > 0 && (
        <button
          type="button"
          onClick={onShowMore}
          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 transition-colors hover:text-sky-700"
        >
          <span>Xem thêm {remaining} khoản nữa</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      )}
      {isExpanded && (
        <button
          type="button"
          onClick={onCollapse}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-800"
        >
          <span>Thu gọn</span>
          <ChevronDown className="h-3.5 w-3.5 rotate-180" />
        </button>
      )}
    </div>
  );
}
