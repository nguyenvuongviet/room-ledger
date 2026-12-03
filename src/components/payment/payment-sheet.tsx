"use client";

import { BankAppGrid } from "@/components/payment/bank-app-grid";
import { QrInfoCard } from "@/components/payment/qr-info-card";
import { useRoomData } from "@/components/room-data-provider";
import { useIsClient } from "@/hooks";
import {
  SENDER_BANK_APPS,
  getBankByBinOrCode,
  isMoMoBin,
} from "@/lib/banks";
import { formatVND } from "@/lib/format";
import {
  buildBankDeepLink,
  buildMomoLink,
  buildVietQrImageUrl,
  buildVietQrProxyUrl,
  generateVietQRString,
  rasterizeProxyImageToPngBlob,
  sanitizeTransferText,
  saveQRImageFromUrl,
} from "@/lib/vietqr";
import type { ExpenseSplit, PaymentMethod, RoomMember } from "@/types";
import {
  AlertCircle,
  Banknote,
  Check,
  Copy,
  Download,
  ExternalLink,
  Landmark,
  Loader2,
  Wallet,
  X,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
  if (!open || !split) return null;

  return (
    <PaymentSheetContent
      key={`${split.id}:${toMember?.id ?? ""}:${toMember?.bank_bin ?? ""}`}
      onClose={onClose}
      split={split}
      expenseTitle={expenseTitle}
      toMember={toMember}
    />
  );
}

function PaymentSheetContent({
  onClose,
  split,
  expenseTitle,
  toMember,
}: {
  onClose: () => void;
  split: ExpenseSplit;
  expenseTitle: string;
  toMember: RoomMember | undefined;
}) {
  const isClient = useIsClient();
  const { optimisticUpdateSplitStatus } = useRoomData();
  const hiddenQrRef = useRef<HTMLDivElement>(null);
  const preloadedBlobRef = useRef<Blob | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [method, setMethod] = useState<PaymentMethod>(() =>
    isMoMoBin(toMember?.bank_bin) ? "momo" : "bank",
  );
  const [chosenAppCode, setChosenAppCode] = useState<string | null>(null);
  const [showQR, setShowQR] = useState(false);
  const [qrSaved, setQrSaved] = useState(false);
  const [qrImgFailed, setQrImgFailed] = useState(false);
  const [savingQR, setSavingQR] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const storedAppCode = useMemo(() => {
    if (!isClient) return null;
    try {
      const saved = window.localStorage.getItem(FAVORITE_BANK_KEY);
      return saved && SENDER_BANK_APPS.some((b) => b.vietqrCode === saved)
        ? saved
        : null;
    } catch {
      return null;
    }
  }, [isClient]);

  const senderAppCode = chosenAppCode ?? storedAppCode ?? "mb";

  const transferDesc = useMemo(
    () => sanitizeTransferText(`SOTRO ${expenseTitle}`, 25),
    [expenseTitle],
  );

  const selectedSenderBank = useMemo(
    () =>
      SENDER_BANK_APPS.find((b) => b.vietqrCode === senderAppCode) ??
      SENDER_BANK_APPS[0],
    [senderAppCode],
  );

  const recipientBank = useMemo(
    () => getBankByBinOrCode(toMember?.bank_bin),
    [toMember],
  );

  const receiverIsMoMo = isMoMoBin(toMember?.bank_bin);
  const hasBankOrWalletAccount = Boolean(
    toMember?.bank_bin && toMember?.bank_account_no,
  );

  const bankDeepLinkUrl = useMemo(() => {
    return buildBankDeepLink({
      senderAppCode: selectedSenderBank.appId,
      receiverBankBin: toMember?.bank_bin,
      receiverAccountNo: toMember?.bank_account_no,
      receiverAccountName: toMember?.bank_account_name,
      amount: split.amount,
      description: transferDesc,
      callbackUrl: isClient ? window.location.href : undefined,
    });
  }, [split, selectedSenderBank.appId, toMember, transferDesc, isClient]);

  const momoLinkUrl = useMemo(() => {
    return buildMomoLink({
      receiverBankBin: toMember?.bank_bin,
      receiverAccountNo: toMember?.bank_account_no,
      receiverAccountName: toMember?.bank_account_name,
      amount: split.amount,
      description: transferDesc,
    });
  }, [split, toMember, transferDesc]);

  const qrValue = useMemo(() => {
    if (!recipientBank || !toMember?.bank_account_no) {
      return "";
    }
    return generateVietQRString({
      bankBin: recipientBank.bin,
      accountNo: toMember.bank_account_no,
      amount: split.amount,
      description: transferDesc,
    });
  }, [split, recipientBank, toMember, transferDesc]);

  const vietQrSvgUrl = useMemo(() => {
    if (!toMember?.bank_bin || !toMember?.bank_account_no) {
      return null;
    }
    return buildVietQrImageUrl({
      bankBin: toMember.bank_bin,
      accountNo: toMember.bank_account_no,
      accountName: toMember.bank_account_name,
      amount: split.amount,
      description: transferDesc,
      template: "print",
      format: "svg",
    });
  }, [split, toMember, transferDesc]);

  const vietQrProxyUrl = useMemo(() => {
    if (!toMember?.bank_bin || !toMember?.bank_account_no) {
      return null;
    }
    return buildVietQrProxyUrl({
      bankBin: toMember.bank_bin,
      accountNo: toMember.bank_account_no,
      accountName: toMember.bank_account_name,
      amount: split.amount,
      description: transferDesc,
    });
  }, [split, toMember, transferDesc]);

  const showCopiedToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => setToast(null), 2400);
  }, []);

  const copyNonBlocking = useCallback(
    (text: string, label: string) => {
      navigator.clipboard?.writeText(text).then(
        () => showCopiedToast(label),
        () => {},
      );
    },
    [showCopiedToast],
  );

  function handleSelectSenderApp(vietqrCode: string) {
    setChosenAppCode(vietqrCode);
    try {
      window.localStorage.setItem(FAVORITE_BANK_KEY, vietqrCode);
    } catch {
      // Ignore storage errors
    }
  }

  // Preload & rasterize VietQR PNG in background so iOS Share Sheet gets a true image/png File at 0ms
  useEffect(() => {
    if (!vietQrProxyUrl) {
      preloadedBlobRef.current = null;
      return;
    }
    let cancelled = false;
    preloadedBlobRef.current = null;
    void rasterizeProxyImageToPngBlob(vietQrProxyUrl).then((pngBlob) => {
      if (!cancelled && pngBlob) {
        preloadedBlobRef.current = pngBlob;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [vietQrProxyUrl]);

  async function handleSaveQRImage() {
    const canvas = hiddenQrRef.current?.querySelector("canvas") ?? null;
    if (!vietQrProxyUrl && !canvas) return;
    setSavingQR(true);
    try {
      const filename = `vietqr-${transferDesc.replace(/\s+/g, "-").toLowerCase()}.png`;
      const result = await saveQRImageFromUrl(
        vietQrProxyUrl,
        canvas,
        filename,
        preloadedBlobRef.current,
      );
      if (result === "shared" || result === "downloaded") {
        setQrSaved(true);
        showCopiedToast(
          result === "downloaded"
            ? "Đã tải ảnh QR về máy"
            : "Đã lưu ảnh QR vào Ảnh",
        );
      }
    } finally {
      setSavingQR(false);
    }
  }

  async function handleClaimPayment(selectedMethod: PaymentMethod) {
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    const { error: rpcErr } = await optimisticUpdateSplitStatus(
      split.id,
      "claim",
      selectedMethod,
    );

    setSubmitting(false);

    if (rpcErr) {
      setError(rpcErr);
      return;
    }

    onClose();
  }

  function renderSaveQrButton() {
    if (!vietQrProxyUrl && !qrValue) return null;
    const baseStyle = qrSaved
      ? "border border-emerald-200 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/18"
      : "bg-linear-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-lg shadow-blue-500/25 hover:brightness-105";

    return (
      <button
        type="button"
        disabled={savingQR}
        onClick={() => void handleSaveQRImage()}
        className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] disabled:opacity-60 ${baseStyle}`}
      >
        {savingQR ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Đang tạo ảnh QR...</span>
          </>
        ) : qrSaved ? (
          <>
            <Check className="h-4 w-4" />
            <span>Đã lưu ảnh QR</span>
          </>
        ) : (
          <>
            <Download className="h-4 w-4" />
            <span>Lưu ảnh QR (đủ số tiền & nội dung)</span>
          </>
        )}
      </button>
    );
  }

  const qrDisplaySrc = vietQrProxyUrl ?? vietQrSvgUrl;
  const bankLabel =
    recipientBank?.shortName ?? toMember?.bank_bin ?? "Ngân hàng";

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

        {/* 3 Payment Method Tabs */}
        <div className="liquid-glass-pill mb-4 grid grid-cols-3 rounded-2xl p-1">
          <button
            type="button"
            onClick={() => setMethod("bank")}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] ${
              method === "bank"
                ? "bg-linear-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-sm shadow-blue-500/25"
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

        {/* Offscreen high-res QR canvas for instant 1-tap Save QR Image */}
        {qrValue && (
          <div
            ref={hiddenQrRef}
            className="pointer-events-none fixed left-[-9999px] top-0 opacity-0"
            aria-hidden="true"
          >
            <QRCodeCanvas value={qrValue} size={360} level="M" />
          </div>
        )}

        {/* TAB 1: BANK TRANSFER */}
        {method === "bank" && (
          <div className="space-y-3.5">
            {hasBankOrWalletAccount && bankDeepLinkUrl ? (
              <>
                {receiverIsMoMo && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-pink-200/80 bg-pink-50/75 px-3.5 py-2.5 text-xs text-slate-700">
                    <span className="truncate">
                      Người nhận dùng <strong>Ví MoMo (971025)</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setMethod("momo")}
                      className="shrink-0 rounded-xl bg-[#D82D8B] px-2.5 py-1 text-[11px] font-semibold text-white active:scale-[0.97]"
                    >
                      Mở tab MoMo
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/70 bg-slate-100/80 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800">
                      {bankLabel} •{" "}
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
                      copyNonBlocking(
                        toMember?.bank_account_no ?? "",
                        "Đã copy số tài khoản",
                      )
                    }
                    aria-label="Copy số tài khoản"
                    className="shrink-0 rounded-xl bg-slate-900/5 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-900/10"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>

                <BankAppGrid
                  selectedCode={senderAppCode}
                  onSelect={handleSelectSenderApp}
                />

                {(vietQrSvgUrl || qrValue) && (
                  <QrInfoCard
                    showQR={showQR}
                    onToggleQR={() => setShowQR((prev) => !prev)}
                    qrDisplaySrc={qrDisplaySrc}
                    qrValue={qrValue}
                    qrImgFailed={qrImgFailed}
                    onQrImgError={() => setQrImgFailed(true)}
                    recipientDisplayName={toMember?.display_name}
                    bankLabel={bankLabel}
                    receiverIsMoMo={receiverIsMoMo}
                    accountNo={toMember?.bank_account_no ?? ""}
                    accountName={toMember?.bank_account_name}
                    amount={split.amount}
                    transferDesc={transferDesc}
                    onCopyText={copyNonBlocking}
                  />
                )}

                <div className="space-y-2">
                  {renderSaveQrButton()}

                  <a
                    href={bankDeepLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      copyNonBlocking(
                        transferDesc,
                        `Đã copy nội dung "${transferDesc}"`,
                      )
                    }
                    className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] ${
                      qrSaved
                        ? "bg-linear-to-b from-[#0A84FF] to-[#0066D6] text-white shadow-lg shadow-blue-500/25 ring-2 ring-sky-400/35 hover:brightness-105"
                        : "border border-slate-200/80 bg-white/90 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <ExternalLink className="h-4 w-4" />
                    Mở nhanh app {selectedSenderBank.shortName}
                  </a>

                  <p className="px-1 text-center text-xs leading-relaxed text-slate-500">
                    Mẹo nhanh: Lưu ảnh QR → Mở app ngân hàng → Chọn Quét QR từ
                    thư viện ảnh để tự điền đủ 100% số tiền và nội dung.
                  </p>
                </div>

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
            {hasBankOrWalletAccount && momoLinkUrl ? (
              <>
                {(vietQrSvgUrl || qrValue) && (
                  <QrInfoCard
                    showQR={showQR}
                    onToggleQR={() => setShowQR((prev) => !prev)}
                    qrDisplaySrc={qrDisplaySrc}
                    qrValue={qrValue}
                    qrImgFailed={qrImgFailed}
                    onQrImgError={() => setQrImgFailed(true)}
                    recipientDisplayName={toMember?.display_name}
                    bankLabel={bankLabel}
                    receiverIsMoMo={receiverIsMoMo}
                    accountNo={toMember?.bank_account_no ?? ""}
                    accountName={toMember?.bank_account_name}
                    amount={split.amount}
                    transferDesc={transferDesc}
                    onCopyText={copyNonBlocking}
                  />
                )}

                <div className="space-y-2">
                  {renderSaveQrButton()}

                  <a
                    href={momoLinkUrl}
                    target={
                      momoLinkUrl.startsWith("http") ? "_blank" : undefined
                    }
                    rel="noopener noreferrer"
                    onClick={() =>
                      copyNonBlocking(
                        transferDesc,
                        `Đã copy nội dung "${transferDesc}"`,
                      )
                    }
                    className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] ${
                      qrSaved
                        ? "bg-[#D82D8B] text-white shadow-lg shadow-pink-500/25 ring-2 ring-pink-400/35 hover:brightness-105"
                        : "border border-slate-200/80 bg-white/90 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <ExternalLink className="h-4 w-4" />
                    Mở ứng dụng MoMo
                  </a>

                  <p className="px-1 text-center text-xs leading-relaxed text-slate-500">
                    MoMo không hỗ trợ điền sẵn thông tin chuyển tiền từ link
                    web — hãy bấm Lưu ảnh QR rồi chọn Quét QR từ thư viện trong
                    MoMo.
                  </p>
                </div>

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
                  cài số MoMo hoặc STK ngân hàng trong mục{" "}
                  <strong>Phòng</strong>.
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
