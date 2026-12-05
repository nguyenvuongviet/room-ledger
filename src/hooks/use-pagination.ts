"use client";

import { useState } from "react";

/**
 * Manages client-side incremental pagination (`pageSize` items per page) with automatic
 * reset whenever `resetKey` changes, without triggering synchronous `setState` in `useEffect`.
 */
export function usePagination(
  totalItems: number,
  resetKey: string,
  pageSize = 15,
) {
  const [paginationState, setPaginationState] = useState<{
    resetKey: string;
    count: number;
  }>({ resetKey: "", count: pageSize });

  const visibleCount =
    paginationState.resetKey === resetKey ? paginationState.count : pageSize;
  const remainingCount = Math.max(totalItems - visibleCount, 0);
  const hasMore = remainingCount > 0;

  function loadMore() {
    setPaginationState({
      resetKey,
      count: visibleCount + pageSize,
    });
  }

  function reset() {
    setPaginationState({
      resetKey,
      count: pageSize,
    });
  }

  return { visibleCount, hasMore, remainingCount, loadMore, reset };
}
