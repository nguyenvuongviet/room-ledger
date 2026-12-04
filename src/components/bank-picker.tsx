"use client";

import { VIETNAM_BANKS, getBankByBinOrCode } from "@/lib/banks";
import { Check, ChevronDown, Landmark, Search, X } from "lucide-react";
import { useMemo, useState } from "react";

interface BankPickerProps {
  value: string;
  onChange: (bin: string) => void;
  id?: string;
}

export function BankPicker({ value, onChange, id }: BankPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selectedBank = useMemo(() => getBankByBinOrCode(value), [value]);

  const filteredBanks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return VIETNAM_BANKS;
    return VIETNAM_BANKS.filter(
      (b) =>
        b.shortName.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.bin.includes(q),
    );
  }, [query]);

  return (
    <>
      <button
        id={id}
        type="button"
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
        className="flex w-full items-center justify-between rounded-xl border border-white/80 bg-white/75 py-2.5 pl-3 pr-3 text-left text-sm text-slate-900 shadow-2xs backdrop-blur-md transition-all duration-200 hover:bg-white focus:border-[#007AFF] focus:outline-none focus:ring-2 focus:ring-sky-500/20 active:scale-[0.99]"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Landmark className="h-4 w-4 shrink-0 text-slate-600" />
          {selectedBank ? (
            <span className="truncate font-medium text-slate-900">
              {selectedBank.shortName}{" "}
              <span className="text-xs font-normal text-slate-500">
                ({selectedBank.code})
              </span>
            </span>
          ) : (
            <span className="text-slate-400">
              -- Chọn ngân hàng / Ví MoMo, ZaloPay --
            </span>
          )}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-600" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="liquid-glass-sheet flex w-full max-w-md max-h-[80dvh] flex-col rounded-t-4xl p-4 sm:rounded-4xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Chọn ngân hàng / Ví điện tử
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/5 text-slate-500 hover:bg-slate-900/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="group relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-600 transition-colors group-focus-within:text-[#007AFF]" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm MoMo, ZaloPay, MBBank, Vietcombank..."
                className="glass-input w-full rounded-xl py-2.5 pl-9 pr-3 text-sm placeholder:text-slate-400"
              />
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
              {value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  className="w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-orange-600 hover:bg-orange-50/80"
                >
                  Bỏ chọn tài khoản
                </button>
              )}

              {filteredBanks.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">
                  Không tìm thấy ngân hàng phù hợp.
                </p>
              ) : (
                filteredBanks.map((bank) => {
                  const isSelected = selectedBank
                    ? bank.bin === selectedBank.bin
                    : bank.bin === value;
                  return (
                    <button
                      key={bank.bin}
                      type="button"
                      onClick={() => {
                        onChange(bank.bin);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 text-left transition-all duration-200 active:scale-[0.98] ${
                        isSelected
                          ? "border-[#007AFF]/40 bg-sky-500/10"
                          : "border-transparent bg-white/60 hover:bg-white"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-9 w-12 shrink-0 items-center justify-center rounded-xl px-1 text-[10px] font-bold tracking-tight ${
                            bank.bin === "971025"
                              ? "bg-[#D82D8B]/15 text-[#D82D8B]"
                              : bank.bin === "971101"
                                ? "bg-[#0068FF]/15 text-[#0068FF]"
                                : "bg-sky-500/10 text-[#0066D6]"
                          }`}
                        >
                          {bank.code === "ZALOPAY" ? "ZaloPay" : bank.code}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {bank.shortName}
                            </p>
                            {bank.isWallet && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                  bank.bin === "971101"
                                    ? "bg-sky-100 text-[#0068FF]"
                                    : "bg-pink-100 text-[#D82D8B]"
                                }`}
                              >
                                Ví điện tử
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {bank.name}
                          </p>
                        </div>
                      </div>

                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-[#007AFF]" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
