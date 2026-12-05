"use client";

import { AmountCalculatorDock } from "@/components/expense/amount-calculator-dock";
import { useRoomData } from "@/components/room-data-provider";
import {
  EXPENSE_GROUPS,
  getExpenseGroupById,
} from "@/lib/categories";
import { formatMonthLabelPadded, parseCycleYearMonth } from "@/lib/date";
import { splitAmountEqually } from "@/lib/finance";
import {
  appendCalculatorOperator,
  appendCalculatorToken,
  backspaceCalculatorExpression,
  evaluateAmountExpression,
  formatDotNumber,
  formatVND,
  hasAmountExpression,
  parseDigits,
} from "@/lib/format";
import { triggerPushNotification } from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import { createExpenseWithSplits } from "@/lib/supabase/room-service";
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
import {
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

interface ExpenseSheetProps {
  open: boolean;
  onClose: () => void;
}

interface DraftExpenseItem {
  id: string;
  title: string;
  amountText: string;
  groupId: ExpenseGroupId;
}

const QUICK_AMOUNTS = [
  { label: "+5k", value: 5_000 },
  { label: "+10k", value: 10_000 },
  { label: "+20k", value: 20_000 },
  { label: "+50k", value: 50_000 },
  { label: "+100k", value: 100_000 },
];

type SplitMode = "equal" | "custom";

function resolveAmountNumber(raw: string): number {
  if (hasAmountExpression(raw)) {
    return (
      evaluateAmountExpression(raw, { allowIncompleteTrailingOp: true }) ??
      parseDigits(raw)
    );
  }
  return parseDigits(raw);
}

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
    },
  ]);
  const [focusedItemId, setFocusedItemId] = useState<string>("item-1");
  const [calculatorItemId, setCalculatorItemId] = useState<string | null>(null);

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
  const activeCalculatorItem = calculatorItemId
    ? (items.find((i) => i.id === calculatorItemId) ?? null)
    : null;

  const validItems = useMemo(
    () =>
      items
        .map((item) => ({
          ...item,
          cleanTitle: item.title.trim(),
          amount: resolveAmountNumber(item.amountText),
        }))
        .filter((item) => item.cleanTitle.length > 0 && item.amount > 0),
    [items],
  );

  const totalBatchAmount = useMemo(
    () => validItems.reduce((sum, item) => sum + item.amount, 0),
    [validItems],
  );

  const singleItemAmount = resolveAmountNumber(items[0]?.amountText ?? "");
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
    }));
  }

  function handleAmountKeyDown(
    id: string,
    e: KeyboardEvent<HTMLInputElement>,
  ) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      updateItem(id, (curr) => ({
        ...curr,
        amountText: appendCalculatorToken(curr.amountText, e.key),
      }));
      return;
    }

    if (e.key === "k" || e.key === "K") {
      e.preventDefault();
      updateItem(id, (curr) => ({
        ...curr,
        amountText: appendCalculatorToken(curr.amountText, "000"),
      }));
      return;
    }

    const opMap: Record<string, "+" | "-" | "×" | "÷"> = {
      "+": "+",
      "-": "-",
      "*": "×",
      "/": "÷",
    };
    const mappedOp = opMap[e.key];
    if (mappedOp) {
      e.preventDefault();
      updateItem(id, (curr) => ({
        ...curr,
        amountText: appendCalculatorOperator(curr.amountText, mappedOp),
      }));
      return;
    }

    if (e.key === "Backspace") {
      e.preventDefault();
      updateItem(id, (curr) => ({
        ...curr,
        amountText: backspaceCalculatorExpression(curr.amountText),
      }));
      return;
    }

    if (e.key === "Delete") {
      e.preventDefault();
      updateItem(id, (curr) => ({ ...curr, amountText: "" }));
      return;
    }

    if (e.key === "=" || e.key === "Enter") {
      const targetItem = items.find((it) => it.id === id);
      if (e.key === "=" || (targetItem && hasAmountExpression(targetItem.amountText))) {
        e.preventDefault();
        handleResolveExpression(id);
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      closeCalculator();
    }
  }

  function handleResolveExpression(id: string) {
    updateItem(id, (curr) => {
      if (!hasAmountExpression(curr.amountText)) return curr;
      const result = evaluateAmountExpression(curr.amountText, {
        allowIncompleteTrailingOp: true,
      });
      if (result === null) return curr;
      return {
        ...curr,
        amountText: formatDotNumber(result),
      };
    });
  }

  function closeCalculator() {
    if (calculatorItemId) {
      handleResolveExpression(calculatorItemId);
      setCalculatorItemId(null);
    }
  }

  function handleAddQuickAmount(delta: number) {
    updateItem(activeFocusedId, (curr) => {
      const nextVal = resolveAmountNumber(curr.amountText) + delta;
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
      },
    ]);
    setFocusedItemId(nextId);
    closeCalculator();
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
        className={`liquid-glass-sheet w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-4xl px-5 pt-3.5 transition-[padding] duration-200 ${
          activeCalculatorItem ? "pb-72" : "pb-8"
        }`}
        onClick={(e) => {
          e.stopPropagation();
          closeCalculator();
        }}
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
              className="shrink-0 rounded-xl bg-linear-to-r from-sky-500 to-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm shadow-blue-600/20 ring-1 ring-inset ring-white/20 transition-all hover:from-sky-600 hover:to-blue-700 active:scale-[0.97]"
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
              const amountNum = resolveAmountNumber(item.amountText);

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
                  {isMultiMode && (
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-500 tabular-nums">
                          #{idx + 1}
                        </span>
                        {!isFocused && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${groupDef.pillClass}`}
                          >
                            <Tag className="h-2.5 w-2.5" />
                            <span>{groupDef.label}</span>
                          </span>
                        )}
                      </div>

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
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor={`${item.id}-title`}
                        className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-500"
                      >
                        Tên khoản chi
                      </label>
                      <input
                        id={`${item.id}-title`}
                        ref={(el) => {
                          titleInputRefs.current[item.id] = el;
                        }}
                        type="text"
                        autoFocus={idx === 0}
                        value={item.title}
                        onFocus={() => {
                          setFocusedItemId(item.id);
                          closeCalculator();
                        }}
                        onChange={(e) =>
                          handleTitleChange(item.id, e.target.value)
                        }
                        placeholder={
                          idx === 0
                            ? "VD: Đi chợ rau thịt..."
                            : "Tên món tiếp theo..."
                        }
                        className="glass-input w-full rounded-xl px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                      />
                    </div>

                    {isFocused && (
                      <div>
                        <span className="mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-500">
                          Danh mục
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {EXPENSE_GROUPS.map((g) => {
                            const isSelected = item.groupId === g.id;
                            return (
                              <button
                                key={g.id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateItem(item.id, (curr) => ({
                                    ...curr,
                                    groupId: g.id,
                                  }));
                                }}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all duration-150 active:scale-[0.97] ${
                                  isSelected
                                    ? `${g.pillClass} ring-1 ring-current/25`
                                    : "border-white/90 bg-white/85 text-slate-600 hover:bg-white"
                                }`}
                              >
                                <Tag className="h-2.5 w-2.5" />
                                <span>{g.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label
                          htmlFor={`${item.id}-amount`}
                          className="text-[11px] font-semibold tracking-wide text-[#0066D6]"
                        >
                          Số tiền
                        </label>
                        {isFocused &&
                          (amountNum > 0 || item.amountText.length > 0) && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={(e) => {
                                e.stopPropagation();
                                updateItem(item.id, (curr) => ({
                                  ...curr,
                                  amountText: "",
                                }));
                              }}
                              className="text-[11px] font-medium text-slate-400 hover:text-slate-700"
                            >
                              Xóa tiền
                            </button>
                          )}
                      </div>

                      <div className="relative">
                        <input
                          id={`${item.id}-amount`}
                          type="text"
                          inputMode="none"
                          value={amountNum > 0 ? formatDotNumber(amountNum) : ""}
                          onFocus={(e) => {
                            setFocusedItemId(item.id);
                            setCalculatorItemId(item.id);
                            e.currentTarget
                              .closest(".rounded-2xl")
                              ?.scrollIntoView({
                                behavior: "smooth",
                                block: "nearest",
                              });
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setFocusedItemId(item.id);
                            setCalculatorItemId(item.id);
                          }}
                          onKeyDown={(e) => handleAmountKeyDown(item.id, e)}
                          onPaste={(e) => {
                            e.preventDefault();
                            const pasted = e.clipboardData.getData("text");
                            const resolved = resolveAmountNumber(pasted);
                            updateItem(item.id, (curr) => ({
                              ...curr,
                              amountText: formatDotNumber(resolved),
                            }));
                          }}
                          onChange={() => {}}
                          placeholder="0"
                          className={`glass-input w-full rounded-xl py-2 pl-3 pr-14 text-base font-bold text-slate-900 tabular-nums placeholder:text-slate-300 transition-all ${
                            calculatorItemId === item.id
                              ? "caret-transparent bg-white! border-[#007AFF]! ring-3 ring-sky-500/15"
                              : ""
                          }`}
                        />
                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-500">
                          VNĐ
                        </span>
                      </div>

                      {isFocused && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {QUICK_AMOUNTS.map((btn) => (
                            <button
                              key={btn.label}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddQuickAmount(btn.value);
                              }}
                              className="rounded-lg border border-sky-200/80 bg-sky-50/85 px-2.5 py-1 text-[11px] font-semibold text-[#0066D6] transition-all hover:bg-sky-100/85 active:scale-[0.97]"
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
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

            {!isMultiMode && selectedIds.length > 0 && singleItemAmount > 0 && (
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
                ? "bg-linear-to-r from-sky-500 via-blue-600 to-blue-700 text-white shadow-lg shadow-blue-600/25 ring-1 ring-inset ring-white/25 hover:brightness-105"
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

      {activeCalculatorItem && (
        <AmountCalculatorDock
          expressionText={activeCalculatorItem.amountText}
          hasExpression={hasAmountExpression(activeCalculatorItem.amountText)}
          onAppendDigit={(token) =>
            updateItem(activeCalculatorItem.id, (curr) => ({
              ...curr,
              amountText: appendCalculatorToken(curr.amountText, token),
            }))
          }
          onAppendOperator={(op) =>
            updateItem(activeCalculatorItem.id, (curr) => ({
              ...curr,
              amountText: appendCalculatorOperator(curr.amountText, op),
            }))
          }
          onBackspace={() =>
            updateItem(activeCalculatorItem.id, (curr) => ({
              ...curr,
              amountText: backspaceCalculatorExpression(curr.amountText),
            }))
          }
          onClear={() =>
            updateItem(activeCalculatorItem.id, (curr) => ({
              ...curr,
              amountText: "",
            }))
          }
          onOkOrEvaluate={() => {
            if (hasAmountExpression(activeCalculatorItem.amountText)) {
              handleResolveExpression(activeCalculatorItem.id);
            } else {
              setCalculatorItemId(null);
            }
          }}
          onClose={closeCalculator}
        />
      )}
    </div>
  );
}
