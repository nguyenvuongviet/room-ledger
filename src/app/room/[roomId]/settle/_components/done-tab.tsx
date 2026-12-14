"use client";

import { DailyGroupSection } from "@/components/ui/daily-group-section";
import {
  SearchFilterBar,
  type FilterChipOption,
} from "@/components/ui/search-filter-bar";
import { useDailyAccordion, useIsClient, usePagination } from "@/hooks";
import { EXPENSE_GROUPS, classifyExpenseGroup } from "@/lib/categories";
import {
  formatVNTime,
  getVietnamDateParts,
  groupItemsByVNDay,
} from "@/lib/date";
import {
  formatMemberName,
  formatPaymentMethod,
  formatVND,
  normalizeVietnameseText,
} from "@/lib/format";
import type {
  ExpenseGroupId,
  ExpenseItem,
  ExpenseSplit,
  PaySplitItem,
  RoomMember,
} from "@/types";
import { ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

type DoneDirectionFilter = "all" | "in" | "out";

const DONE_GROUP_LABELS: Record<ExpenseGroupId, string> = {
  food: "Đi chợ",
  supplies: "Siêu thị",
  utilities: "Điện nước",
  other: "Khác",
};

function getDoneItemTimestampIso(
  split: ExpenseSplit,
  expense: ExpenseItem,
): string {
  return (
    split.confirmed_at ||
    split.paid_at ||
    expense.spent_at ||
    expense.created_at
  );
}

interface DoneTabProps {
  selectedCycleId: string;
  doneItems: PaySplitItem[];
  currentMemberId: string;
  memberMap: Map<string, RoomMember>;
  onOpenExpenseDetail: (expense: ExpenseItem) => void;
}

/**
 * Tab "Đã xong" — search + direction/category chips, completion-time sorting,
 * and infinite loading by complete Vietnam-time days.
 */
export function DoneTab({
  selectedCycleId,
  doneItems,
  currentMemberId,
  memberMap,
  onOpenExpenseDetail,
}: DoneTabProps) {
  const isClient = useIsClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [directionFilter, setDirectionFilter] =
    useState<DoneDirectionFilter>("all");
  const [groupFilter, setGroupFilter] = useState<"all" | ExpenseGroupId>("all");

  const todayVnParts = useMemo(
    () => (isClient ? getVietnamDateParts() : null),
    [isClient],
  );

  const normalizedSearch = useMemo(
    () => normalizeVietnameseText(searchQuery),
    [searchQuery],
  );

  const filteredDoneItems = useMemo(() => {
    const filtered = doneItems.filter(({ split, expense }) => {
      const isIncoming = expense.paid_by === currentMemberId;
      if (directionFilter === "in" && !isIncoming) return false;
      if (directionFilter === "out" && isIncoming) return false;
      if (
        groupFilter !== "all" &&
        classifyExpenseGroup(expense) !== groupFilter
      ) {
        return false;
      }
      if (!normalizedSearch) return true;
      const payerName = memberMap.get(expense.paid_by)?.display_name ?? "";
      const debtorName = memberMap.get(split.member_id)?.display_name ?? "";
      return (
        normalizeVietnameseText(expense.title).includes(normalizedSearch) ||
        normalizeVietnameseText(payerName).includes(normalizedSearch) ||
        normalizeVietnameseText(debtorName).includes(normalizedSearch)
      );
    });

    return filtered.sort((a, b) => {
      const msA = Date.parse(getDoneItemTimestampIso(a.split, a.expense));
      const msB = Date.parse(getDoneItemTimestampIso(b.split, b.expense));
      return (Number.isNaN(msB) ? 0 : msB) - (Number.isNaN(msA) ? 0 : msA);
    });
  }, [
    doneItems,
    currentMemberId,
    directionFilter,
    groupFilter,
    normalizedSearch,
    memberMap,
  ]);

  const resetKey = `${selectedCycleId}|${directionFilter}|${groupFilter}|${normalizedSearch}`;
  const { isDayCollapsed, toggleDay } = useDailyAccordion(
    `${selectedCycleId}:done`,
    0,
  );
  const allDailyGroups = useMemo(() => {
    const grouped = groupItemsByVNDay(
      filteredDoneItems,
      ({ split, expense }) => getDoneItemTimestampIso(split, expense),
      todayVnParts,
    );
    return grouped.map((group) => {
      let inTotal = 0;
      let outTotal = 0;
      for (const item of group.items) {
        if (item.expense.paid_by === currentMemberId) {
          inTotal += item.split.amount;
        } else {
          outTotal += item.split.amount;
        }
      }
      return { ...group, inTotal, outTotal };
    });
  }, [filteredDoneItems, todayVnParts, currentMemberId]);
  const { visibleCount, remainingCount, loadMore } = usePagination(
    allDailyGroups.length,
    resetKey,
    3,
  );
  const dailyGroups = useMemo(
    () => allDailyGroups.slice(0, visibleCount),
    [allDailyGroups, visibleCount],
  );
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || remainingCount <= 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, remainingCount]);

  const chips: FilterChipOption[] = [
    {
      id: "all",
      label: "Tất cả",
      active: directionFilter === "all" && groupFilter === "all",
      onClick: () => {
        setDirectionFilter("all");
        setGroupFilter("all");
      },
    },
    {
      id: "in",
      label: "Đã thu (+)",
      active: directionFilter === "in",
      onClick: () =>
        setDirectionFilter((prev) => (prev === "in" ? "all" : "in")),
    },
    {
      id: "out",
      label: "Đã trả (-)",
      active: directionFilter === "out",
      onClick: () =>
        setDirectionFilter((prev) => (prev === "out" ? "all" : "out")),
      dividerAfter: true,
    },
    ...EXPENSE_GROUPS.map((group) => ({
      id: group.id,
      label: DONE_GROUP_LABELS[group.id],
      active: groupFilter === group.id,
      onClick: () =>
        setGroupFilter((prev) => (prev === group.id ? "all" : group.id)),
    })),
  ];

  return (
    <div className="space-y-3">
      {doneItems.length > 0 && (
        <SearchFilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Tìm giao dịch đã xong..."
          chips={chips}
        />
      )}

      {doneItems.length === 0 ? (
        <div className="glass-card flex flex-col items-center px-5 py-10 text-center">
          <p className="text-sm font-semibold text-slate-700">
            Chưa có giao dịch nào hoàn tất
          </p>
        </div>
      ) : filteredDoneItems.length === 0 ? (
        <div className="glass-card flex flex-col items-center px-5 py-8 text-center">
          <p className="text-sm font-semibold text-slate-700">
            Không tìm thấy giao dịch phù hợp
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setDirectionFilter("all");
              setGroupFilter("all");
            }}
            className="mt-2.5 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/20 transition-all hover:from-sky-600 hover:to-blue-700 active:scale-[0.97]"
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <div>
          {dailyGroups.map((group, dayIndex) => {
            const forceExpand = Boolean(normalizedSearch);
            const collapsed = isDayCollapsed(
              group.dayKey,
              dayIndex,
              forceExpand,
            );

            const summaryItems = [
              { sign: "+", amount: group.inTotal, color: "text-teal-600" },
              { sign: "-", amount: group.outTotal, color: "text-rose-600" },
            ].filter((item) => item.amount > 0);
            const rightSummary = summaryItems.map((item, index) => (
              <span key={item.sign} className={item.color}>
                {index > 0 && <span className="px-1.5 text-slate-300">|</span>}
                {item.sign}
                {formatVND(item.amount)}
              </span>
            ));

            return (
              <DailyGroupSection
                key={group.dayKey}
                dayLabel={group.dayLabel}
                countLabel={`${group.items.length} giao dịch`}
                rightSummary={rightSummary}
                collapsed={collapsed}
                onToggle={() => toggleDay(group.dayKey, dayIndex, forceExpand)}
              >
                {group.items.map(({ split, expense }) => {
                  const payer = memberMap.get(expense.paid_by);
                  const debtor = memberMap.get(split.member_id);
                  const isIncoming = expense.paid_by === currentMemberId;
                  const shortTime = formatVNTime(
                    getDoneItemTimestampIso(split, expense),
                  );

                  return (
                    <div
                      key={split.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenExpenseDetail(expense)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          onOpenExpenseDetail(expense);
                        }
                      }}
                      className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-900/2.5 active:bg-slate-900/4"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <p className="truncate text-[15px] font-semibold text-slate-900">
                            {expense.title}
                          </p>
                          <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-500/20">
                            ✓ Đã xong
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                          <span className="text-slate-600">
                            {isIncoming
                              ? `Nhận từ ${formatMemberName(debtor, undefined, { fallback: "bạn" })}`
                              : `Đã trả ${formatMemberName(payer, undefined, { fallback: "bạn" })}`}
                          </span>
                          <span className="text-slate-300">•</span>
                          <span className="text-slate-500">
                            {formatPaymentMethod(split.payment_method)}
                          </span>
                          {shortTime && (
                            <>
                              <span className="text-slate-300">•</span>
                              <span className="text-slate-400 tabular-nums">
                                {shortTime}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`text-[15px] font-bold tabular-nums ${
                            isIncoming ? "text-teal-600" : "text-rose-600"
                          }`}
                        >
                          {isIncoming ? "+" : "-"}
                          {formatVND(split.amount)}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                      </div>
                    </div>
                  );
                })}
              </DailyGroupSection>
            );
          })}

          {remainingCount > 0 && (
            <div
              ref={loadMoreSentinelRef}
              className="h-6"
              aria-label="Đang chờ tải các ngày cũ hơn"
            />
          )}
        </div>
      )}
    </div>
  );
}
