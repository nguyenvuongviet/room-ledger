"use client";

import { useState } from "react";

/**
 * Manages collapsible Daily Accordion day sections, keeping the most recent
 * `defaultOpenCount` groups expanded by default and isolating overrides by `scopeKey`.
 */
export function useDailyAccordion(scopeKey = "", defaultOpenCount = 3) {
  const [toggledDays, setToggledDays] = useState<Record<string, boolean>>({});

  function buildKey(dayKey: string): string {
    return scopeKey ? `${scopeKey}:${dayKey}` : dayKey;
  }

  function isDayCollapsed(
    dayKey: string,
    dayIndex: number,
    forceExpand = false,
  ): boolean {
    if (forceExpand) return false;
    const key = buildKey(dayKey);
    if (key in toggledDays) {
      return Boolean(toggledDays[key]);
    }
    return dayIndex >= defaultOpenCount;
  }

  function toggleDay(dayKey: string, dayIndex: number, forceExpand = false) {
    const currentlyCollapsed = isDayCollapsed(dayKey, dayIndex, forceExpand);
    const key = buildKey(dayKey);
    setToggledDays((prev) => ({
      ...prev,
      [key]: !currentlyCollapsed,
    }));
  }

  return { isDayCollapsed, toggleDay };
}
