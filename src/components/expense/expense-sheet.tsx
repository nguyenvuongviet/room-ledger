"use client";

import { useRoomData } from "@/components/room-data-provider";
import {
  EXPENSE_GROUPS,
  QUICK_CATEGORY_CHIPS,
  classifyExpenseGroup,
  getExpenseGroupById,
} from "@/lib/categories";
import { formatDotNumber, formatVND, parseDigits } from "@/lib/format";
import { triggerPushNotification } from "@/lib/push-client";
import { splitAmountEqually } from "@/lib/settlement";
import { createClient } from "@/lib/supabase/client";
import { createExpenseWithSplits } from "@/lib/supabase/room-service";
import {
  formatMonthLabelPadded,
  parseCycleYearMonth,
} from "@/lib/vietnam-time";
import type { ExpenseGroupId } from "@/types";
import {
  Check,
  Loader2,
  Plus,
  SlidersHorizontal,
  Tag,
  Users,
  X,
} from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";

interface ExpenseSheetProps {
  open: boolean;
  onClose: () => void;
}

interface DraftExpenseItem {
  id: string;
  title: string;
  amountText: string;
  groupId: ExpenseGroupId;
  manualGroup?: boolean;
}

const QUICK_AMOUNTS = [
  { label: "+10k", value: 10_000 },
  { label: "+50k", value: 50_000 },
  { label: "+100k", value: 100_000 },
];

type SplitMode = "equal" | "custom";

export function ExpenseSheet({ open, onClose }: ExpenseSheetProps) {
  if (!open) return null;
  return <ExpenseSheetContent onClose={onClose} />;
}

function ExpenseSheetContent({ onClose }: { onClose: () => void }) {
  const {
    room,
    activeMembers,
    currentMember,
    openCycle,
    selectedCycleLabel,
    isViewingPastCycle,
    selectCycle,
    refreshRoomData,
    notifyRoomUpdated,
  } = useRoomData();
  const roomId = room.id;
  const currentMemberId = currentMember.id;
  const openCycleLabel = openCycle
    ? formatMonthLabelPadded(
        parseCycleYearMonth(openCycle.name, openCycle.created_at),
      )
    : selectedCycleLabel;

  const itemCounterRef = useRef(1);
  const titleInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [items, setItems] = useState<DraftExpenseItem[]>(() => [
    {
      id: "item-1",
      title: "",
      amountText: "",
      groupId: "other",
      manualGroup: false,
    },
  ]);
  const [focusedItemId, setFocusedItemId] = useState<string>("item-1");
  const [groupPickerItemId, setGroupPickerItemId] = useState<string | null>(
    null,
  );

  const [paidBy, setPaidBy] = useState(currentMemberId);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const availableIds = activeMembers
      .filter((m) => !m.is_away)
      .map((m) => m.id);
    return availableIds.length > 0
      ? availableIds
      : activeMembers.map((m) => m.id);
  });
  const [splitMode, setSplitMode] = useState<SplitMode>("equal");
  const [customAmounts, setCustomAmounts] = useState<Record<string, number>>(
    {},
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isMultiMode = items.length > 1;
  const activeFocusedId = items.some((i) => i.id === focusedItemId)
    ? focusedItemId
    : items[0].id;
  const focusedItem =
    items.find((i) => i.id === activeFocusedId) ?? items[0];

  const validItems = useMemo(
    () =>
      items
        .map((item) => ({
          ...item,
          cleanTitle: item.title.trim(),
          amount: parseDigits(item.amountText),
        }))
        .filter((item) => item.cleanTitle.length > 0 && item.amount > 0),
    [items],
  );

  const totalBatchAmount = useMemo(
    () => validItems.reduce((sum, item) => sum + item.amount, 0),
    [validItems],
  );

  const singleItemAmount = parseDigits(items[0]?.amountText ?? "");
  const effectiveSplitMode: SplitMode = isMultiMode ? "equal" : splitMode;

  const equalSplits = useMemo(
    () => splitAmountEqually(singleItemAmount, selectedIds),
    [singleItemAmount, selectedIds],
  );

  function updateItem(
    id: string,
    updater: (curr: DraftExpenseItem) => DraftExpenseItem,
  ) {
    setItems((prev) => prev.map((it) => (it.id === id ? updater(it) : it)));
  }

  function handleTitleChange(id: string, nextTitle: string) {
    updateItem(id, (curr) => ({
      ...curr,
      title: nextTitle,
      groupId: curr.manualGroup
        ? curr.groupId
        : classifyExpenseGroup({ title: nextTitle }),
    }));
  }

  function handleAmountChange(id: string, raw: string) {
    const digits = parseDigits(raw);
    updateItem(id, (curr) => ({
      ...curr,
      amountText: formatDotNumber(digits),
    }));
  }

  function handleSelectChip(label: string, groupId: ExpenseGroupId) {
    updateItem(activeFocusedId, (curr) => ({
      ...curr,
      title: label,
      groupId,
      manualGroup: false,
    }));
  }

  function handleAddQuickAmount(delta: number) {
    updateItem(activeFocusedId, (curr) => {
      const nextVal = parseDigits(curr.amountText) + delta;
      return {
        ...curr,
        amountText: formatDotNumber(nextVal),
      };
    });
  }

  function handleAddRow() {
    const nextId = `item-${++itemCounterRef.current}`;
    setItems((prev) => [
      ...prev,
      {
        id: nextId,
        title: "",
        amountText: "",
        groupId: "other",
        manualGroup: false,
      },
    ]);
    setFocusedItemId(nextId);
    setGroupPickerItemId(null);
    if (splitMode === "custom") {
      setSplitMode("equal");
    }
    requestAnimationFrame(() => {
      titleInputRefs.current[nextId]?.focus();
    });
  }

  function handleRemoveRow(id: string) {
    setItems((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((it) => it.id !== id);
      if (focusedItemId === id && next[0]) {
        setFocusedItemId(next[0].id);
      }
      if (groupPickerItemId === id) {
        setGroupPickerItemId(null);
      }
      return next;
    });
  }

  function handleSwitchMode(mode: SplitMode) {
    if (isMultiMode) return;
    setSplitMode(mode);
    if (mode === "custom") {
      setCustomAmounts((prev) => {
        const next: Record<string, number> = {};
        for (const id of selectedIds) {
          next[id] = prev[id] ?? equalSplits[id] ?? 0;
        }
        return next;
      });
    }
  }

  function toggleMember(memberId: string) {
    setSelectedIds((prev) => {
      const exists = prev.includes(memberId);
      return exists
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId];
    });
  }

  const customSum = useMemo(
    () => selectedIds.reduce((sum, id) => sum + (customAmounts[id] ?? 0), 0),
    [selectedIds, customAmounts],
  );

  const customDiff = singleItemAmount - customSum;

  const canSubmit =
    !submitting &&
    validItems.length > 0 &&
    selectedIds.length > 0 &&
    (effectiveSplitMode === "equal" || customDiff === 0);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit) return;

    setError(null);
    setSubmitting(true);

    try {
      const supabase = createClient();
      const payerName =
        activeMembers.find((m) => m.id === paidBy)?.display_name ??
        currentMember.display_name;

      const settled = await Promise.allSettled(
        validItems.map(async (item) => {
          const splitsMap =
            effectiveSplitMode === "custom"
              ? customAmounts
              : splitAmountEqually(item.amount, selectedIds);

          const pSplits = selectedIds.map((memberId) => ({
            member_id: memberId,
            amount: Math.round(splitsMap[memberId] ?? 0),
          }));

          const { error: rpcError } = await createExpenseWithSplits(supabase, {
            roomId,
            paidBy,
            title: item.cleanTitle,
            totalAmount: Math.round(item.amount),
            splits: pSplits,
            category: item.groupId,
          });

          if (rpcError) {
            throw new Error(rpcError);
          }

          return {
            title: item.cleanTitle,
            amount: Math.round(item.amount),
            pSplits,
          };
        }),
      );

      const succeededItems: Array<{
        title: string;
        amount: number;
        pSplits: Array<{ member_id: string; amount: number }>;
      }> = [];
      let firstError: string | null = null;

      for (const res of settled) {
        if (res.status === "fulfilled") {
          succeededItems.push(res.value);
        } else if (!firstError) {
          firstError =
            res.reason instanceof Error
              ? res.reason.message
              : "Không thể lưu khoản chi.";
        }
      }

      if (succeededItems.length === 0) {
        setError(firstError || "Không thể lưu khoản chi. Vui lòng thử lại.");
        return;
      }

      // Accumulate total owed per debtor across all succeeded items -> 1 push per person
      const totalOwedByMember = new Map<string, number>();
      let totalSuccessAmount = 0;

      for (const saved of succeededItems) {
        totalSuccessAmount += saved.amount;
        for (const s of saved.pSplits) {
          if (
            s.amount > 0 &&
            s.member_id !== paidBy &&
            s.member_id !== currentMemberId
          ) {
            totalOwedByMember.set(
              s.member_id,
              (totalOwedByMember.get(s.member_id) ?? 0) + s.amount,
            );
          }
        }
      }

      const itemCount = succeededItems.length;
      const previewTitles =
        itemCount <= 3
          ? succeededItems.map((i) => i.title).join(", ")
          : `${succeededItems
              .slice(0, 2)
              .map((i) => i.title)
              .join(", ")} +${itemCount - 2} món`;

      for (const [debtorId, totalOwed] of totalOwedByMember.entries()) {
        if (itemCount === 1) {
          triggerPushNotification({
            roomId,
            targetMemberIds: [debtorId],
            title: `${payerName} vừa ghi khoản chi mới`,
            body: `${succeededItems[0].title} • Phần bạn cần trả: ${formatVND(totalOwed)}`,
            url: `/room/${roomId}`,
            tag: `expense-new-${roomId}`,
          });
        } else {
          triggerPushNotification({
            roomId,
            targetMemberIds: [debtorId],
            title: `${payerName} vừa thêm ${itemCount} khoản chi mới`,
            body: `${previewTitles} • Tổng phần bạn cần trả: ${formatVND(totalOwed)}`,
            url: `/room/${roomId}/settle?tab=pay`,
            tag: `expense-batch-${roomId}`,
          });
        }
      }

      if (paidBy !== currentMemberId) {
        triggerPushNotification({
          roomId,
          targetMemberIds: [paidBy],
          title:
            itemCount === 1
              ? `${currentMember.display_name} vừa ghi hộ khoản bạn đã ứng`
              : `${currentMember.display_name} vừa ghi hộ ${itemCount} khoản bạn đã ứng`,
          body:
            itemCount === 1
              ? `${succeededItems[0].title} (${formatVND(totalSuccessAmount)}) — Đã thêm vào sổ phòng`
              : `${previewTitles} (${formatVND(totalSuccessAmount)}) — Đã thêm vào sổ phòng`,
          url: `/room/${roomId}`,
          tag: `expense-payer-${roomId}`,
        });
      }

      if (isViewingPastCycle && openCycle) {
        await selectCycle(openCycle.id);
      }
      await refreshRoomData();
      notifyRoomUpdated("expense_created");

      const failedCount = validItems.length - succeededItems.length;
      if (failedCount > 0) {
        setError(
          `Đã lưu ${succeededItems.length}/${validItems.length} khoản. Có ${failedCount} khoản bị lỗi.`,
        );
        return;
      }

      onClose();
    } catch {
      setError("Có lỗi kết nối xảy ra. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="liquid-glass-sheet w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-4xl px-5 pb-8 pt-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Grabber */}
        <div className="mb-3 flex items-center justify-between">
          <div className="w-8" />
          <div className="h-1.5 w-10 rounded-full bg-slate-400/40" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 transition-all hover:bg-slate-900/10 active:scale-[0.97]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 className="mb-4 text-center text-base font-bold text-slate-900">
          Ghi khoản chi mới
        </h2>

        {isViewingPastCycle && openCycle && (
          <div className="mb-4 flex items-center justify-between gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/85 px-3.5 py-2.5 text-xs text-amber-900">
            <p className="min-w-0 leading-relaxed">
              Bạn đang xem lại <strong>{selectedCycleLabel}</strong>. Khoản chi
              mới sẽ được ghi vào kỳ hiện tại{" "}
              <strong>({openCycleLabel})</strong>.
            </p>
            <button
              type="button"
              onClick={() => void selectCycle(openCycle.id)}
              className="shrink-0 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:from-blue-700 hover:to-indigo-700 active:scale-[0.97]"
            >
              Về {openCycleLabel}
            </button>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-2xl border border-orange-200 bg-orange-50/90 px-3.5 py-2.5 text-sm text-orange-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Dynamic Expense Rows */}
          <div className="space-y-2.5">
            {items.map((item, idx) => {
              const isFocused = item.id === activeFocusedId;
              const groupDef = getExpenseGroupById(item.groupId);
              const showGroupPicker = groupPickerItemId === item.id;
              const amountNum = parseDigits(item.amountText);

              return (
                <div
                  key={item.id}
                  onClick={() => setFocusedItemId(item.id)}
                  className={`rounded-2xl border p-3 transition-all ${
                    isFocused
                      ? "border-sky-300/90 bg-slate-100/90 shadow-xs"
                      : "border-slate-200/70 bg-slate-100/65"
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {isMultiMode && (
                        <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-500 tabular-nums">
                          #{idx + 1}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setFocusedItemId(item.id);
                          setGroupPickerItemId((prev) =>
                            prev === item.id ? null : item.id,
                          );
                        }}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-all active:scale-[0.97] ${groupDef.pillClass}`}
                      >
                        <Tag className="h-2.5 w-2.5" />
                        <span>{groupDef.label}</span>
                      </button>
                    </div>

                    {isMultiMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveRow(item.id);
                        }}
                        aria-label={`Xóa khoản ${idx + 1}`}
                        className="flex h-6 w-6 items-center justify-center rounded-full bg-white/80 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {showGroupPicker && (
                    <div
                      className="mb-2.5 flex flex-wrap gap-1.5 rounded-xl border border-white bg-white/85 p-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {EXPENSE_GROUPS.map((g) => {
                        const selected = item.groupId === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => {
                              updateItem(item.id, (curr) => ({
                                ...curr,
                                groupId: g.id,
                                manualGroup: true,
                              }));
                              setGroupPickerItemId(null);
                            }}
                            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-all ${
                              selected
                                ? `${g.pillClass} ring-1 ring-current/30`
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {g.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      ref={(el) => {
                        titleInputRefs.current[item.id] = el;
                      }}
                      type="text"
                      autoFocus={idx === 0}
                      value={item.title}
                      onFocus={() => setFocusedItemId(item.id)}
                      onChange={(e) =>
                        handleTitleChange(item.id, e.target.value)
                      }
                      placeholder={
                        idx === 0
                          ? "VD: Đi chợ rau thịt..."
                          : "Tên món tiếp theo..."
                      }
                      className="glass-input min-w-0 flex-1 rounded-xl px-3 py-2 text-sm placeholder:text-slate-400"
                    />

                    <div className="relative w-28 shrink-0">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={item.amountText}
                        onFocus={() => setFocusedItemId(item.id)}
                        onChange={(e) =>
                          handleAmountChange(item.id, e.target.value)
                        }
                        placeholder="0"
                        className="glass-input w-full rounded-xl py-2 pl-2.5 pr-5 text-right text-sm font-bold text-slate-900 tabular-nums placeholder:text-slate-300"
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                        đ
                      </span>
                    </div>
                  </div>

                  {isFocused && (
                    <div className="mt-2 flex items-center gap-1.5">
                      {QUICK_AMOUNTS.map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddQuickAmount(btn.value);
                          }}
                          className="rounded-lg border border-sky-200/80 bg-sky-50/85 px-2.5 py-1 text-[11px] font-semibold text-[#0066D6] transition-all hover:bg-sky-100/85 active:scale-[0.97]"
                        >
                          {btn.label}
                        </button>
                      ))}
                      {amountNum > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateItem(item.id, (curr) => ({
                              ...curr,
                              amountText: "",
                            }));
                          }}
                          className="ml-auto text-[11px] font-medium text-slate-400 hover:text-slate-700"
                        >
                          Xóa tiền
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleAddRow}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-300 bg-sky-50/60 py-2 text-xs font-semibold text-[#0066D6] transition-all hover:bg-sky-50 active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm khoản nữa</span>
            </button>
          </div>

          {/* 1-Tap Category Chips (targets focused row) */}
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Gợi ý nhanh {isMultiMode ? "(áp dụng cho dòng đang chọn)" : ""}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CATEGORY_CHIPS.map((chip) => {
                const isSelected = focusedItem.title === chip.label;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => handleSelectChip(chip.label, chip.groupId)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-all duration-200 active:scale-[0.97] ${
                      isSelected
                        ? "border-[#007AFF] bg-sky-50 text-[#0066D6]"
                        : "border-white/80 bg-white/70 text-slate-600 hover:bg-white"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payer 1-Tap Chips */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Người ứng tiền
            </span>
            <div className="flex flex-wrap gap-2">
              {activeMembers.map((m) => {
                const isSelected = paidBy === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaidBy(m.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
                      isSelected
                        ? "border-transparent bg-linear-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-sm shadow-blue-500/25"
                        : "border-white/80 bg-white/75 text-slate-600 hover:bg-white"
                    }`}
                  >
                    <span>
                      {m.display_name}
                      {m.id === currentMemberId ? " (Bạn)" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Smart Member Chips */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Chia cho ({selectedIds.length} người)
              </span>
              {!isMultiMode ? (
                <div className="liquid-glass-pill flex rounded-xl p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode("equal")}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 transition-all ${
                      effectiveSplitMode === "equal"
                        ? "bg-white text-[#007AFF] shadow-2xs"
                        : "text-slate-500"
                    }`}
                  >
                    <Users className="h-3 w-3" />
                    Chia đều
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode("custom")}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 transition-all ${
                      effectiveSplitMode === "custom"
                        ? "bg-white text-[#007AFF] shadow-2xs"
                        : "text-slate-500"
                    }`}
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    Tùy chỉnh
                  </button>
                </div>
              ) : (
                <span className="text-[11px] font-medium text-[#0066D6]">
                  Chia đều từng món
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {activeMembers.map((member) => {
                const isSelected = selectedIds.includes(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => toggleMember(member.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
                      isSelected
                        ? "border-sky-400/60 bg-sky-50/90 text-[#0066D6]"
                        : "border-white/80 bg-white/70 text-slate-500 hover:bg-white"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full ${
                        isSelected
                          ? "bg-[#007AFF] text-white"
                          : "border border-slate-300 bg-white"
                      }`}
                    >
                      {isSelected && <Check className="h-2.5 w-2.5 stroke-3" />}
                    </span>
                    <span>{member.display_name}</span>
                    {member.is_away && (
                      <span className="rounded-md bg-orange-100 px-1.5 py-0.5 text-[10px] font-medium text-orange-600">
                        Đang vắng
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {!isMultiMode &&
              selectedIds.length > 0 &&
              singleItemAmount > 0 && (
                <div className="mt-3 rounded-2xl border border-white/80 bg-white/75 p-3">
                  {effectiveSplitMode === "equal" ? (
                    <div className="space-y-1.5">
                      {selectedIds.map((id) => {
                        const member = activeMembers.find((m) => m.id === id);
                        if (!member) return null;
                        return (
                          <div
                            key={id}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="text-slate-600">
                              {member.display_name}
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {formatVND(equalSplits[id] ?? 0)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedIds.map((id) => {
                        const member = activeMembers.find((m) => m.id === id);
                        if (!member) return null;
                        return (
                          <div
                            key={id}
                            className="flex items-center justify-between gap-3"
                          >
                            <span className="text-xs font-medium text-slate-700">
                              {member.display_name}
                            </span>
                            <div className="relative w-32">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={formatDotNumber(customAmounts[id] ?? 0)}
                                onChange={(e) =>
                                  setCustomAmounts((prev) => ({
                                    ...prev,
                                    [id]: parseDigits(e.target.value),
                                  }))
                                }
                                placeholder="0"
                                className="w-full rounded-lg border border-slate-200 bg-white py-1 pl-2.5 pr-6 text-right text-xs font-bold text-slate-900 tabular-nums focus:border-[#007AFF] focus:outline-none"
                              />
                              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                                đ
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex items-center justify-between border-t border-slate-200/70 pt-2 text-xs font-semibold">
                        <span className="text-slate-500">Chênh lệch</span>
                        <span
                          className={`tabular-nums ${
                            customDiff === 0
                              ? "text-emerald-600"
                              : "text-orange-500"
                          }`}
                        >
                          {customDiff === 0
                            ? "Khớp 0đ"
                            : `Còn lệch ${formatVND(customDiff)}`}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition-all duration-200 active:scale-[0.98] ${
              canSubmit
                ? "bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25 ring-1 ring-inset ring-white/25 hover:brightness-105"
                : "cursor-not-allowed bg-slate-200 text-slate-400 shadow-none"
            }`}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang lưu...
              </>
            ) : validItems.length === 0 ? (
              "Lưu khoản chi"
            ) : validItems.length === 1 ? (
              `Lưu khoản chi • ${formatVND(totalBatchAmount)}`
            ) : (
              `Lưu ${validItems.length} khoản chi • ${formatVND(totalBatchAmount)}`
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
