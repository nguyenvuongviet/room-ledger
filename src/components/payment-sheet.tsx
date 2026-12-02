"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { useRoomData } from "@/components/room-data-provider";
import {
  SENDER_BANK_APPS,
  getBankByBin,
  isPhoneNumber,
} from "@/lib/banks";
import {
  generateVietQRString,
  stripVietnameseDiacritics,
} from "@/lib/vietqr";
import { formatVND } from "@/lib/format";
import type {
  ExpenseSplit,
  PaymentMethod,
  RoomMember,
} from "@/lib/types";
import {
  X,
  Landmark,
  Wallet,
  Banknote,
  ExternalLink,
  QrCode,
  Download,
  Copy,
  Check,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface PaymentSheetProps {
  open: boolean;
  onClose: () => void;
  split: ExpenseSplit | null;
  expenseTitle: string;
  toMember: RoomMember | undefined;
}

const FAVORITE_BANK_KEY = "so-tro-favorite-bank-app";

export function PaymentSheet({
  open,
  onClose,
  split,
  expenseTitle,
  toMember,
}: PaymentSheetProps) {
  const { optimisticUpdateSplitStatus } = useRoomData();
  const qrWrapperRef = useRef<HTMLDivElement>(null);
  const [method, setMethod] = useState<PaymentMethod>("bank");
  const [senderAppId, setSenderAppId] = useState<string>("mb");
  const [showQR, setShowQR] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load favorite sender bank app from localStorage
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(FAVORITE_BANK_KEY);
      if (saved && SENDER_BANK_APPS.some((b) => b.appId === saved)) {
        setSenderAppId(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setShowQR(false);
    setToast(null);
    setError(null);
    if (toMember?.bank_bin === "971025") {
      setMethod("momo");
    } else {
      setMethod("bank");
    }
  }, [open, toMember?.bank_bin]);

  const transferDesc = useMemo(() => {
    const clean = stripVietnameseDiacritics(expenseTitle).toUpperCase();
    return `SOTRO ${clean}`.trim().slice(0, 40);
  }, [expenseTitle]);

  const selectedSenderBank = useMemo(
    () =>
      SENDER_BANK_APPS.find((b) => b.appId === senderAppId) ??
      SENDER_BANK_APPS[0],
    [senderAppId]
  );

  const recipientBank = useMemo(
    () => getBankByBin(toMember?.bank_bin),
    [toMember?.bank_bin]
  );

  const hasBankAccount = Boolean(
    toMember?.bank_bin && toMember?.bank_account_no
  );

  const hasMoMoDirect = Boolean(
    toMember?.bank_account_no &&
      (toMember?.bank_bin === "971025" ||
        isPhoneNumber(toMember.bank_account_no))
  );

  const qrValue = useMemo(() => {
    if (!split || !toMember?.bank_bin || !toMember?.bank_account_no) {
      return "";
    }
    return generateVietQRString({
      bankBin: toMember.bank_bin,
      accountNo: toMember.bank_account_no,
      amount: split.amount,
      description: transferDesc,
    });
  }, [split, toMember?.bank_bin, toMember?.bank_account_no, transferDesc]);

  function showCopiedToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  }

  async function copyToClipboard(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      showCopiedToast(label);
    } catch {
      // Ignore clipboard errors
    }
  }

  function handleSelectSenderApp(appId: string) {
    setSenderAppId(appId);
    try {
      window.localStorage.setItem(FAVORITE_BANK_KEY, appId);
    } catch {
      // Ignore storage errors
    }
  }

  async function handleOpenBankDeepLink() {
    if (!split || !toMember?.bank_bin || !toMember?.bank_account_no) return;

    await copyToClipboard(
      `${toMember.bank_account_no}`,
      `Đã copy STK ${toMember.bank_account_no} & nội dung "${transferDesc}"`
    );

    const amount = Math.round(split.amount);
    const ba = `${toMember.bank_account_no.trim()}@${toMember.bank_bin.trim()}`;
    const bn = toMember.bank_account_name ?? toMember.display_name;
    const url = `https://dl.vietqr.io/pay?app=${selectedSenderBank.appId}&ba=${encodeURIComponent(
      ba
    )}&am=${amount}&tn=${encodeURIComponent(transferDesc)}&bn=${encodeURIComponent(bn)}`;

    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function handleOpenMoMo() {
    if (!split || !toMember?.bank_account_no) return;

    const amount = Math.round(split.amount);
    const cleanAcc = toMember.bank_account_no.trim();

    await copyToClipboard(
      cleanAcc,
      `Đã copy ${hasMoMoDirect ? "SĐT MoMo" : "STK"} & nội dung "${transferDesc}"`
    );

    if (hasMoMoDirect) {
      window.open(
        `https://nhantien.momo.vn/${cleanAcc}/${amount}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }

    if (toMember.bank_bin) {
      const ba = `${cleanAcc}@${toMember.bank_bin.trim()}`;
      window.open(
        `https://dl.vietqr.io/pay?app=momo&ba=${encodeURIComponent(
          ba
        )}&am=${amount}&tn=${encodeURIComponent(transferDesc)}`,
        "_blank",
        "noopener,noreferrer"
      );
    }
  }

  function handleDownloadQR() {
    const canvas = qrWrapperRef.current?.querySelector("canvas");
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `vietqr-${transferDesc.replace(/\s+/g, "-").toLowerCase()}.png`;
    a.click();
  }

  async function handleClaimPayment(selectedMethod: PaymentMethod) {
    if (!split) return;
    setError(null);
    setSubmitting(true);

    const { error: rpcErr } = await optimisticUpdateSplitStatus(
      split.id,
      "claim",
      selectedMethod
    );

    setSubmitting(false);

    if (rpcErr) {
      setError(rpcErr);
      return;
    }

    onClose();
  }

  if (!open || !split) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="liquid-glass-sheet w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-[32px] px-5 pb-8 pt-3.5"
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

        {/* Summary Header */}
        <div className="mb-4 text-center">
          <p className="text-xs font-medium text-slate-500">
            Thanh toán cho{" "}
            <strong className="font-semibold text-slate-800">
              {toMember?.display_name ?? "người ứng tiền"}
            </strong>
          </p>
          <p className="mt-0.5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatVND(split.amount)}
          </p>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {expenseTitle}
          </p>
        </div>

        {/* Toast */}
        {toast && (
          <div className="mb-3 flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-700">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{toast}</span>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-2xl border border-orange-200 bg-orange-50/90 px-3.5 py-2.5 text-xs text-orange-700">
            {error}
          </div>
        )}

        {/* 3 Payment Method Tabs (Liquid Glass Pill) */}
        <div className="liquid-glass-pill mb-4 grid grid-cols-3 rounded-2xl p-1">
          <button
            type="button"
            onClick={() => setMethod("bank")}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
              method === "bank"
                ? "bg-gradient-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-sm shadow-blue-500/25"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Landmark className="h-3.5 w-3.5" />
            <span>Ngân hàng</span>
          </button>

          <button
            type="button"
            onClick={() => setMethod("momo")}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
              method === "momo"
                ? "bg-[#D82D8B] text-white shadow-sm shadow-pink-500/25"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Ví MoMo</span>
          </button>

          <button
            type="button"
            onClick={() => setMethod("cash")}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
              method === "cash"
                ? "bg-emerald-500 text-white shadow-sm shadow-emerald-500/25"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Banknote className="h-3.5 w-3.5" />
            <span>Tiền mặt</span>
          </button>
        </div>

        {/* TAB 1: BANK TRANSFER */}
        {method === "bank" && (
          <div className="space-y-3.5">
            {hasBankAccount ? (
              <>
                {/* Recipient Info Strip */}
                <div className="flex items-center justify-between rounded-2xl border border-slate-200/70 bg-slate-100/80 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800">
                      {recipientBank?.shortName ?? toMember?.bank_bin} •{" "}
                      <span className="font-mono">
                        {toMember?.bank_account_no}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      ND: <span className="font-mono">{transferDesc}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        toMember?.bank_account_no ?? "",
                        "Đã copy số tài khoản"
                      )
                    }
                    className="shrink-0 rounded-xl bg-slate-900/5 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-900/10"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Sender Bank App Grid */}
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Chọn app ngân hàng trên máy bạn
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SENDER_BANK_APPS.slice(0, 12).map((app) => {
                      const active = senderAppId === app.appId;
                      return (
                        <button
                          key={app.appId}
                          type="button"
                          onClick={() => handleSelectSenderApp(app.appId)}
                          className={`rounded-xl border px-2 py-2 text-center transition-all duration-200 active:scale-[0.97] ${
                            active
                              ? "border-[#007AFF] bg-sky-500/15 text-[#0066D6] shadow-2xs"
                              : "border-white/80 bg-white/65 text-slate-600 hover:bg-white"
                          }`}
                        >
                          <p className="text-[11px] font-bold">{app.code}</p>
                          <p className="truncate text-[10px] opacity-80">
                            {app.shortName}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary Deep Link CTA */}
                <button
                  type="button"
                  onClick={handleOpenBankDeepLink}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#0A84FF] to-[#0066D6] px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
                >
                  <ExternalLink className="h-4 w-4" />
                  Mở app {selectedSenderBank.shortName} để chuyển
                </button>

                {/* Fallback QR Toggle */}
                <button
                  type="button"
                  onClick={() => setShowQR((prev) => !prev)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/80 bg-white/65 px-4 py-2.5 text-xs font-semibold text-slate-700 transition-all hover:bg-white active:scale-[0.97]"
                >
                  <QrCode className="h-4 w-4 text-[#007AFF]" />
                  {showQR
                    ? "Ẩn mã VietQR"
                    : "Xem mã VietQR để quét / tải ảnh"}
                </button>

                {showQR && qrValue && (
                  <div className="rounded-2xl border border-white/80 bg-white/80 p-3.5 text-center">
                    <div
                      ref={qrWrapperRef}
                      className="inline-block rounded-2xl border border-slate-100 bg-white p-2.5 shadow-xs"
                    >
                      <QRCodeCanvas
                        value={qrValue}
                        size={168}
                        level="M"
                        includeMargin={false}
                      />
                    </div>
                    <div className="mt-2.5 flex justify-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(transferDesc, "Đã copy nội dung CK")
                        }
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy nội dung
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadQR}
                        className="inline-flex items-center gap-1 rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#007AFF]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Tải ảnh QR
                      </button>
                    </div>
                  </div>
                )}

                {/* Claim Status */}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleClaimPayment("bank")}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-500/20 transition-all duration-200 hover:bg-emerald-600 active:scale-[0.97] disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Đang gửi xác nhận...
                    </>
                  ) : (
                    "Tôi đã chuyển khoản"
                  )}
                </button>
              </>
            ) : (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/80 p-3.5 text-xs text-amber-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <p>
                  <strong>{toMember?.display_name ?? "Người nhận"}</strong> chưa
                  cài đặt STK ngân hàng. Bạn có thể chuyển sang tab{" "}
                  <strong>Tiền mặt</strong> hoặc nhắc bạn ấy cập nhật STK trong
                  mục <strong>Phòng</strong>.
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MOMO */}
        {method === "momo" && (
          <div className="space-y-3.5">
            {hasBankAccount ? (
              <>
                <div className="rounded-2xl border border-pink-200/70 bg-pink-50/70 p-3.5 text-xs text-slate-700">
                  <p className="font-semibold text-[#D82D8B]">
                    {hasMoMoDirect
                      ? `Ví MoMo: ${toMember?.bank_account_no}`
                      : `Chuyển từ MoMo → ${recipientBank?.shortName ?? "Ngân hàng"} (${toMember?.bank_account_no})`}
                  </p>
                  <p className="mt-1 text-slate-500">
                    Nội dung: <span className="font-mono">{transferDesc}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenMoMo}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#D82D8B] px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
                >
                  <ExternalLink className="h-4 w-4" />
                  Mở ví MoMo thanh toán
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleClaimPayment("momo")}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-500/20 transition-all duration-200 hover:bg-emerald-600 active:scale-[0.97] disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Đang gửi xác nhận...
                    </>
                  ) : (
                    "Tôi đã chuyển qua MoMo"
                  )}
                </button>
              </>
            ) : (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/80 p-3.5 text-xs text-amber-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <p>
                  <strong>{toMember?.display_name ?? "Người nhận"}</strong> chưa
                  cài số MoMo hoặc STK ngân hàng trong mục <strong>Phòng</strong>.
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: CASH */}
        {method === "cash" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/70 p-4 text-center">
              <Banknote className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
              <p className="text-sm font-semibold text-slate-800">
                Đưa tận tay cho {toMember?.display_name ?? "người ứng tiền"}
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                {formatVND(split.amount)}
              </p>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleClaimPayment("cash")}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/25 transition-all duration-200 hover:bg-emerald-600 active:scale-[0.97] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang gửi xác nhận...
                </>
              ) : (
                "Xác nhận đã đưa tiền mặt"
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
