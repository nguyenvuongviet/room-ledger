"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";

type MathOp = "+" | "-" | "×" | "÷";

interface AmountCalculatorDockProps {
  expressionText: string;
  hasExpression: boolean;
  onAppendDigit: (token: string) => void;
  onAppendOperator: (op: MathOp) => void;
  onBackspace: () => void;
  onClear: () => void;
  onOkOrEvaluate: () => void;
  onClose: () => void;
}

const DIGIT_KEY_CLASS =
  "flex h-11 items-center justify-center rounded-xl bg-white text-[17px] font-bold text-slate-900 ring-1 ring-slate-200/80 shadow-2xs transition-all hover:bg-slate-50/80 active:scale-[0.95] active:bg-slate-100";

const OP_KEY_CLASS =
  "flex h-11 items-center justify-center rounded-xl bg-sky-50/95 text-lg font-bold text-[#0066D6] ring-1 ring-sky-200/80 transition-all hover:bg-sky-100/80 active:scale-[0.95]";

/**
 * Bottom-docked 5x4 calculator keyboard (`7-8-9 ÷ AC / 4-5-6 × Del / 1-2-3 − [=/OK] / 0 00 + [=/OK]`).
 */
export function AmountCalculatorDock({
  expressionText,
  hasExpression,
  onAppendDigit,
  onAppendOperator,
  onBackspace,
  onClear,
  onOkOrEvaluate,
  onClose,
}: AmountCalculatorDockProps) {
  const formulaScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = formulaScrollRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [expressionText]);

  function preventBlur(e: React.MouseEvent) {
    e.preventDefault();
  }

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="animate-dock-slide-up fixed inset-x-0 bottom-0 z-60 mx-auto w-full max-w-md rounded-t-3xl border-t border-x border-sky-100/90 bg-slate-100/95 px-3.5 pt-2 pb-[max(0.9rem,env(safe-area-inset-bottom))] shadow-[0_-12px_36px_rgba(15,23,42,0.14)] backdrop-blur-2xl"
    >
      {/* Top Handle & Auto-scrolling Formula Bar */}
      <div className="mb-1.5 flex justify-center">
        <span className="h-1 w-9 rounded-full bg-slate-300/90" />
      </div>

      <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
        <div
          ref={formulaScrollRef}
          className="no-scrollbar min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-xs font-medium text-slate-400 tabular-nums"
        >
          {hasExpression ? (
            <span className="font-semibold text-[#0066D6]">
              {expressionText}
            </span>
          ) : (
            <span>Nhập số hoặc phép tính (+ − × ÷)</span>
          )}
        </div>
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={onClose}
          aria-label="Thu gọn bàn phím"
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200/80 transition-all hover:text-slate-800 active:scale-[0.96]"
        >
          <span>Ẩn</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 5-Column x 4-Row Keypad */}
      <div className="grid grid-cols-5 gap-1.5 select-none">
        {/* Row 1: 7 8 9 ÷ AC */}
        {["7", "8", "9"].map((digit) => (
          <button
            key={digit}
            type="button"
            onMouseDown={preventBlur}
            onClick={() => onAppendDigit(digit)}
            className={DIGIT_KEY_CLASS}
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => onAppendOperator("÷")}
          className={OP_KEY_CLASS}
        >
          ÷
        </button>
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={onClear}
          className="flex h-11 items-center justify-center rounded-xl bg-slate-200/80 text-xs font-bold text-slate-700 transition-all hover:bg-slate-200 active:scale-[0.95]"
        >
          AC
        </button>

        {/* Row 2: 4 5 6 × Del */}
        {["4", "5", "6"].map((digit) => (
          <button
            key={digit}
            type="button"
            onMouseDown={preventBlur}
            onClick={() => onAppendDigit(digit)}
            className={DIGIT_KEY_CLASS}
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => onAppendOperator("×")}
          className={OP_KEY_CLASS}
        >
          ×
        </button>
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={onBackspace}
          className="flex h-11 items-center justify-center rounded-xl bg-rose-50/90 text-xs font-bold text-rose-600 ring-1 ring-rose-200/70 transition-all hover:bg-rose-100 active:scale-[0.95]"
        >
          Del
        </button>

        {/* Row 3 & 4: 1 2 3 − [=/OK]  |  0 [00] + [=/OK] */}
        {["1", "2", "3"].map((digit) => (
          <button
            key={digit}
            type="button"
            onMouseDown={preventBlur}
            onClick={() => onAppendDigit(digit)}
            className={DIGIT_KEY_CLASS}
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => onAppendOperator("-")}
          className={OP_KEY_CLASS}
        >
          −
        </button>
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={onOkOrEvaluate}
          aria-label={hasExpression ? "Tính kết quả" : "OK"}
          className="row-span-2 flex items-center justify-center rounded-xl bg-linear-to-b from-sky-500 to-blue-600 text-base font-bold text-white shadow-md shadow-blue-600/25 ring-1 ring-inset ring-white/25 transition-all hover:brightness-105 active:scale-[0.96]"
        >
          {hasExpression ? "=" : "OK"}
        </button>

        {/* Row 4 */}
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => onAppendDigit("0")}
          className={DIGIT_KEY_CLASS}
        >
          0
        </button>
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => onAppendDigit("00")}
          className={`col-span-2 ${DIGIT_KEY_CLASS}`}
        >
          00
        </button>
        <button
          type="button"
          onMouseDown={preventBlur}
          onClick={() => onAppendOperator("+")}
          className={OP_KEY_CLASS}
        >
          +
        </button>
      </div>
    </div>
  );
}
