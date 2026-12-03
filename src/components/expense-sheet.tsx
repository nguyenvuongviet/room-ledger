"use client";

import { useRoomData } from "@/components/room-data-provider";
import { formatDotNumber, formatVND, parseDigits } from "@/lib/format";
import { triggerPushNotification } from "@/lib/push-client";
import { splitAmountEqually } from "@/lib/settlement";
import { createClient } from "@/lib/supabase/client";
import { Check, Loader2, SlidersHorizontal, Users, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

interface ExpenseSheetProps {
  open: boolean;
  onClose: () => void;
}

const QUICK_AMOUNTS = [
  { label: "+10k", value: 10_000 },
  { label: "+50k", value: 50_000 },
  { label: "+100k", value: 100_000 },
];

const SUGGESTED_TITLES = [
  "Rau",
  "Gạo",
  "Trứng",
  "Gia vị",
  "Ăn uống",
  "Đồ dùng",
  "Siêu thị",
  "Điện nước",
  "Khác",
];

type SplitMode = "equal" | "custom";

export function ExpenseSheet({ open, onClose }: ExpenseSheetProps) {
  const {
    room,
    activeMembers,
    currentMember,
    refreshRoomData,
    notifyRoomUpdated,
  } = useRoomData();
  const roomId = room.id;
  const currentMemberId = currentMember.id;
  const [totalAmount, setTotalAmount] = useState(0);
  const [title, setTitle] = useState("");
  const [paidBy, setPaidBy] = useState(currentMemberId);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [splitMode, setSplitMode] = useState<SplitMode>("equal");
  const [customAmounts, setCustomAmounts] = useState<Record<string, number>>(
    {},
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTotalAmount(0);
    setTitle("");
    setPaidBy(currentMemberId);
    const availableIds = activeMembers
      .filter((m) => !m.is_away)
      .map((m) => m.id);
    setSelectedIds(
      availableIds.length > 0 ? availableIds : activeMembers.map((m) => m.id),
    );
    setSplitMode("equal");
    setCustomAmounts({});
    setError(null);
  }, [open, currentMemberId, activeMembers]);

  const equalSplits = useMemo(
    () => splitAmountEqually(totalAmount, selectedIds),
    [totalAmount, selectedIds],
  );

  function handleSwitchMode(mode: SplitMode) {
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

  const customDiff = totalAmount - customSum;

  const canSubmit =
    !submitting &&
    totalAmount > 0 &&
    title.trim().length > 0 &&
    selectedIds.length > 0 &&
    (splitMode === "equal" || customDiff === 0);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit) return;

    setError(null);
    setSubmitting(true);

    try {
      const splitsMap = splitMode === "equal" ? equalSplits : customAmounts;
      const pSplits = selectedIds.map((memberId) => ({
        member_id: memberId,
        amount: Math.round(splitsMap[memberId] ?? 0),
      }));

      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc(
        "create_expense_with_splits",
        {
          p_room_id: roomId,
          p_paid_by: paidBy,
          p_title: title.trim(),
          p_total_amount: Math.round(totalAmount),
          p_splits: pSplits,
          p_receipt_url: null,
          p_spent_at: new Date().toISOString(),
        },
      );

      if (rpcError) {
        setError(
          rpcError.message || "Không thể lưu khoản chi. Vui lòng thử lại.",
        );
        return;
      }

      const debtorMemberIds = pSplits
        .filter(
          (s) =>
            s.amount > 0 &&
            s.member_id !== paidBy &&
            s.member_id !== currentMemberId,
        )
        .map((s) => s.member_id);

      const formattedTotal = formatVND(Math.round(totalAmount));
      const cleanTitle = title.trim();

      if (debtorMemberIds.length > 0) {
        triggerPushNotification({
          roomId,
          targetMemberIds: debtorMemberIds,
          title: `${currentMember.display_name} vừa ghi khoản chi mới`,
          body: `${cleanTitle} (${formattedTotal}) — Bấm xem phần chia của bạn`,
          url: `/room/${roomId}`,
          tag: `expense-new-${roomId}`,
        });
      }

      if (paidBy !== currentMemberId) {
        triggerPushNotification({
          roomId,
          targetMemberIds: [paidBy],
          title: `${currentMember.display_name} vừa ghi hộ khoản bạn đã ứng`,
          body: `${cleanTitle} (${formattedTotal}) — Đã thêm vào sổ phòng`,
          url: `/room/${roomId}`,
          tag: `expense-payer-${roomId}`,
        });
      }

      await refreshRoomData();
      notifyRoomUpdated("expense_created");
      onClose();
    } catch {
      setError("Có lỗi kết nối xảy ra. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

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

        {error && (
          <div className="mb-3 rounded-2xl border border-orange-200 bg-orange-50/90 px-3.5 py-2.5 text-sm text-orange-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Big Amount Input */}
          <div className="rounded-2xl border border-slate-200/70 bg-slate-100/80 p-3.5">
            <label
              htmlFor="expense-amount"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400"
            >
              Số tiền (VNĐ)
            </label>
            <div className="flex items-baseline gap-1.5">
              <input
                id="expense-amount"
                type="text"
                inputMode="numeric"
                autoFocus
                value={formatDotNumber(totalAmount)}
                onChange={(e) => setTotalAmount(parseDigits(e.target.value))}
                placeholder="0"
                className="w-full bg-transparent text-3xl font-bold tracking-tight text-slate-900 tabular-nums placeholder:text-slate-300 focus:outline-none"
              />
              <span className="text-lg font-semibold text-slate-400">đ</span>
            </div>

            <div className="mt-3 flex items-center gap-2">
              {QUICK_AMOUNTS.map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => setTotalAmount((prev) => prev + btn.value)}
                  className="rounded-xl border border-sky-200/80 bg-sky-50/80 px-3 py-1.5 text-xs font-semibold text-[#0066D6] transition-all duration-200 hover:bg-sky-100/80 active:scale-[0.97]"
                >
                  {btn.label}
                </button>
              ))}
              {totalAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setTotalAmount(0)}
                  className="ml-auto text-xs font-medium text-slate-400 hover:text-slate-700"
                >
                  Xóa
                </button>
              )}
            </div>
          </div>

          {/* Title & 1-Tap Suggestion Chips */}
          <div>
            <label
              htmlFor="expense-title"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
            >
              Nội dung chi
            </label>
            <input
              id="expense-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Đi chợ rau thịt..."
              className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-slate-400"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SUGGESTED_TITLES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTitle(item)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-all duration-200 active:scale-[0.97] ${
                    title === item
                      ? "border-[#007AFF] bg-sky-50 text-[#0066D6]"
                      : "border-white/80 bg-white/70 text-slate-600 hover:bg-white"
                  }`}
                >
                  {item}
                </button>
              ))}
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
              <div className="liquid-glass-pill flex rounded-xl p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => handleSwitchMode("equal")}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 transition-all ${
                    splitMode === "equal"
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
                    splitMode === "custom"
                      ? "bg-white text-[#007AFF] shadow-2xs"
                      : "text-slate-500"
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  Tùy chỉnh
                </button>
              </div>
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

            {selectedIds.length > 0 && totalAmount > 0 && (
              <div className="mt-3 rounded-2xl border border-white/80 bg-white/75 p-3">
                {splitMode === "equal" ? (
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
            className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] ${
              canSubmit
                ? "bg-[#007AFF] text-white shadow-lg shadow-blue-500/30 hover:brightness-105"
                : "cursor-not-allowed bg-slate-200 text-slate-400 shadow-none"
            }`}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang lưu...
              </>
            ) : (
              "Lưu khoản chi"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
