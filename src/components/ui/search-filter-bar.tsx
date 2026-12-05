"use client";

import { Search, X } from "lucide-react";

export interface FilterChipOption {
  id: string;
  label: string;
  active: boolean;
  onClick: () => void;
  dividerAfter?: boolean;
}

interface SearchFilterBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  chips: FilterChipOption[];
  clearSearchLabel?: string;
}

/**
 * Shared glass search input + horizontally scrollable Ocean Blue filter chip bar
 * used by both Sổ chợ and Chốt sổ -> Đã xong.
 */
export function SearchFilterBar({
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  chips,
  clearSearchLabel = "Xóa tìm kiếm",
}: SearchFilterBarProps) {
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="glass-input w-full rounded-xl py-2 pl-8.5 pr-8 text-xs placeholder:text-slate-400"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            aria-label={clearSearchLabel}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {chips.length > 0 && (
        <div className="no-scrollbar -mx-1 -my-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1.5">
          {chips.map((chip) => (
            <div key={chip.id} className="contents">
              <button
                type="button"
                onClick={chip.onClick}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-all active:scale-[0.97] ${
                  chip.active
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25 ring-1 ring-inset ring-blue-600"
                    : "bg-white/85 text-slate-600 ring-1 ring-inset ring-slate-200/80 hover:bg-white hover:text-blue-600"
                }`}
              >
                {chip.label}
              </button>
              {chip.dividerAfter && (
                <span
                  className="mx-0.5 h-3.5 w-px shrink-0 bg-slate-300/80"
                  aria-hidden="true"
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
