"use client";

import { useRoomData } from "@/components/room-data-provider";
import {
  SENDER_BANK_APPS,
  getBankByBinOrCode,
  isMoMoBin,
  isPhoneNumber,
} from "@/lib/banks";
import { formatVND } from "@/lib/format";
import type { ExpenseSplit, PaymentMethod, RoomMember } from "@/lib/types";
import {
  buildBankDeepLink,
  buildMomoLink,
  buildVietQrImageUrl,
  buildVietQrProxyUrl,
  generateVietQRString,
  sanitizeTransferText,
  saveQRImageFromUrl,
} from "@/lib/vietqr";
import {
  AlertCircle,
  Banknote,
  Check,
  Copy,
  Download,
  ExternalLink,
  Landmark,
  Loader2,
  QrCode,
  Wallet,
  X,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useEffect, useMemo, useRef, useState } from "react";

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
  const hiddenQrRef = useRef<HTMLDivElement>(null);
  const [method, setMethod] = useState<PaymentMethod>("bank");
  const [senderAppCode, setSenderAppCode] = useState<string>("mb");
  const [showQR, setShowQR] = useState(false);
  const [qrImgFailed, setQrImgFailed] = useState(false);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const [savingQR, setSavingQR] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(FAVORITE_BANK_KEY);
      if (saved && SENDER_BANK_APPS.some((b) => b.vietqrCode === saved)) {
        setSenderAppCode(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setShowQR(false);
    setQrImgFailed(false);
    setToast(null);
    setError(null);
    if (isMoMoBin(toMember?.bank_bin)) {
      setMethod("momo");
    } else {
      setMethod("bank");
    }
  }, [open, toMember?.bank_bin]);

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
    [toMember?.bank_bin],
  );

  const receiverIsMoMo = isMoMoBin(toMember?.bank_bin);
  const hasBankOrWalletAccount = Boolean(
    toMember?.bank_bin && toMember?.bank_account_no,
  );

  const hasMoMoDirect = Boolean(
    toMember?.bank_account_no &&
    (receiverIsMoMo || isPhoneNumber(toMember.bank_account_no)),
  );

  const bankDeepLinkUrl = useMemo(() => {
    if (!split) return null;
    return buildBankDeepLink({
      senderAppCode: selectedSenderBank.appId,
      receiverBankBin: toMember?.bank_bin,
      receiverAccountNo: toMember?.bank_account_no,
      receiverAccountName: toMember?.bank_account_name,
      amount: split.amount,
      description: transferDesc,
      callbackUrl:
        typeof window !== "undefined" ? window.location.href : undefined,
    });
  }, [
    split,
    selectedSenderBank.appId,
    toMember?.bank_bin,
    toMember?.bank_account_no,
    toMember?.bank_account_name,
    transferDesc,
  ]);

  const momoLinkUrl = useMemo(() => {
    if (!split) return null;
    return buildMomoLink({
      receiverBankBin: toMember?.bank_bin,
      receiverAccountNo: toMember?.bank_account_no,
      receiverAccountName: toMember?.bank_account_name,
      amount: split.amount,
      description: transferDesc,
    });
  }, [
    split,
    toMember?.bank_bin,
    toMember?.bank_account_no,
    toMember?.bank_account_name,
    transferDesc,
  ]);

  const qrValue = useMemo(() => {
    if (!split || !recipientBank || !toMember?.bank_account_no) {
      return "";
    }
    return generateVietQRString({
      bankBin: recipientBank.bin,
      accountNo: toMember.bank_account_no,
      amount: split.amount,
      description: transferDesc,
    });
  }, [split, recipientBank, toMember?.bank_account_no, transferDesc]);

  const vietQrSvgUrl = useMemo(() => {
    if (!split || !toMember?.bank_bin || !toMember?.bank_account_no) {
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
  }, [
    split,
    toMember?.bank_bin,
    toMember?.bank_account_no,
    toMember?.bank_account_name,
    transferDesc,
  ]);

  const vietQrProxyUrl = useMemo(() => {
    if (!split || !toMember?.bank_bin || !toMember?.bank_account_no) {
      return null;
    }
    return buildVietQrProxyUrl({
      bankBin: toMember.bank_bin,
      accountNo: toMember.bank_account_no,
      accountName: toMember.bank_account_name,
      amount: split.amount,
      description: transferDesc,
    });
  }, [
    split,
    toMember?.bank_bin,
    toMember?.bank_account_no,
    toMember?.bank_account_name,
    transferDesc,
  ]);

  function showCopiedToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  }

  function copyNonBlocking(text: string, label: string) {
    navigator.clipboard?.writeText(text).then(
      () => showCopiedToast(label),
      () => {},
    );
  }

  function handleSelectSenderApp(vietqrCode: string) {
    setSenderAppCode(vietqrCode);
    try {
      window.localStorage.setItem(FAVORITE_BANK_KEY, vietqrCode);
    } catch {
      // Ignore storage errors
    }
  }

  async function handleSaveQRImage() {
    const canvas = hiddenQrRef.current?.querySelector("canvas") ?? null;
    if (!vietQrProxyUrl && !canvas) return;
    setSavingQR(true);
    try {
      const filename = `vietqr-${transferDesc.replace(/\s+/g, "-").toLowerCase()}.png`;
      await saveQRImageFromUrl(vietQrProxyUrl, canvas, filename);
    } finally {
      setSavingQR(false);
    }
  }

  async function handleClaimPayment(selectedMethod: PaymentMethod) {
    if (!split) return;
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

  function renderQrActionsBar() {
    if (!vietQrSvgUrl && !qrValue) return null;
    return (
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowQR((prev) => !prev)}
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white/90 px-3 py-2.5 text-xs font-semibold text-slate-700 transition-all hover:bg-white active:scale-[0.97]"
        >
          <QrCode className="h-4 w-4 text-slate-600" />
          <span>{showQR ? "Ẩn mã QR" : "Xem QR"}</span>
        </button>

        <button
          type="button"
          disabled={savingQR}
          onClick={() => void handleSaveQRImage()}
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-sky-200/90 bg-sky-500/15 px-3 py-2.5 text-xs font-semibold text-[#0066D6] transition-all hover:bg-sky-500/20 active:scale-[0.97] disabled:opacity-60"
        >
          {savingQR ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang tải...</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              <span>Tải ảnh QR</span>
            </>
          )}
        </button>
      </div>
    );
  }

  function renderQrExpandedCard() {
    if (!showQR || (!vietQrSvgUrl && !qrValue)) return null;
    return (
      <div className="space-y-3 rounded-3xl border border-white/90 bg-white/90 p-3.5 text-center shadow-sm">
        <div className="flex flex-col items-center">
          {vietQrSvgUrl && !qrImgFailed ? (
            <img
              src={vietQrSvgUrl}
              alt={`Mã VietQR chuyển cho ${toMember?.display_name ?? "người nhận"}`}
              onError={() => setQrImgFailed(true)}
              className="h-auto w-full max-w-65 rounded-2xl border border-slate-100 bg-white"
            />
          ) : (
            <div className="inline-block rounded-2xl border border-slate-100 bg-white p-3 shadow-xs">
              <QRCodeCanvas
                value={qrValue}
                size={196}
                level="M"
                includeMargin={false}
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => copyNonBlocking(transferDesc, "Đã copy nội dung CK")}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 active:scale-[0.97]"
          >
            <Copy className="h-3.5 w-3.5 text-slate-500" />
            <span>Copy nội dung</span>
          </button>

          <button
            type="button"
            disabled={savingQR}
            onClick={() => void handleSaveQRImage()}
            className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/12 px-4 py-2 text-xs font-semibold text-[#0066D6] transition-colors hover:bg-sky-500/20 active:scale-[0.97] disabled:opacity-60"
          >
            {savingQR ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Đang tải...</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Tải ảnh QR</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  if (!open || !split) return null;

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

        {/* Hidden high-res QR canvas for instant 1-tap Save QR Image */}
        {qrValue && (
          <div ref={hiddenQrRef} className="hidden" aria-hidden="true">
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

                {/* Recipient Info Strip */}
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/70 bg-slate-100/80 px-3.5 py-2.5 text-xs">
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

                {/* Sender Bank App Grid */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Chọn app ngân hàng trên máy bạn
                    </p>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Tự điền sẵn
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SENDER_BANK_APPS.slice(0, 12).map((app) => {
                      const active = senderAppCode === app.vietqrCode;
                      const showLogo =
                        Boolean(app.logo) && !failedLogos[app.vietqrCode];
                      return (
                        <button
                          key={app.vietqrCode}
                          type="button"
                          onClick={() => handleSelectSenderApp(app.vietqrCode)}
                          className={`relative flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition-all duration-200 active:scale-[0.97] ${
                            active
                              ? "border-[#007AFF] bg-sky-500/15 text-[#0066D6] shadow-2xs"
                              : "border-white/80 bg-white/70 text-slate-600 hover:bg-white"
                          }`}
                        >
                          {app.autofillSupported && (
                            <span
                              title="Hỗ trợ tự điền thông tin"
                              className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500"
                            />
                          )}
                          {showLogo ? (
                            <img
                              src={app.logo}
                              alt={app.shortName}
                              loading="lazy"
                              onError={() =>
                                setFailedLogos((prev) => ({
                                  ...prev,
                                  [app.vietqrCode]: true,
                                }))
                              }
                              className="h-5 w-auto max-w-full object-contain"
                            />
                          ) : (
                            <p className="text-[11px] font-bold">{app.code}</p>
                          )}
                          <p className="mt-1 w-full truncate text-[10px] font-medium opacity-85">
                            {app.shortName}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Prominent "Xem QR" & "Tải ảnh QR" buttons right above deep-link CTA */}
                {renderQrActionsBar()}
                {renderQrExpandedCard()}

                {/* Synchronous Universal Link Anchor (target="_blank" exits iOS PWA webview) */}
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
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-b from-[#0A84FF] to-[#0066D6] px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
                >
                  <ExternalLink className="h-4 w-4" />
                  Mở app {selectedSenderBank.shortName} để chuyển
                </a>

                <p className="px-1 text-center text-[11px] leading-relaxed text-slate-500">
                  {selectedSenderBank.autofillSupported
                    ? `${selectedSenderBank.shortName} hỗ trợ tự điền sẵn qua VietQR (nếu bị FaceID làm mất thông tin, hãy bấm `
                    : `${selectedSenderBank.shortName} chưa hỗ trợ tự điền qua link web — hãy bấm `}
                  <strong>Tải ảnh QR</strong>
                  {selectedSenderBank.autofillSupported
                    ? " rồi quét từ thư viện ảnh)."
                    : " rồi chọn Quét QR từ thư viện ảnh để tự điền đủ 100%."}
                </p>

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
            {hasBankOrWalletAccount && momoLinkUrl ? (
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

                {renderQrActionsBar()}
                {renderQrExpandedCard()}

                <a
                  href={momoLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    copyNonBlocking(
                      transferDesc,
                      `Đã copy nội dung "${transferDesc}"`,
                    )
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#D82D8B] px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition-all duration-200 hover:brightness-105 active:scale-[0.97]"
                >
                  <ExternalLink className="h-4 w-4" />
                  Mở ví MoMo thanh toán
                </a>

                <p className="px-1 text-center text-[11px] leading-relaxed text-slate-500">
                  {selectedSenderBank.autofillSupported
                    ? `${selectedSenderBank.shortName} hỗ trợ tự điền sẵn qua VietQR (nếu bị FaceID làm mất thông tin, hãy bấm `
                    : `${selectedSenderBank.shortName} chưa hỗ trợ tự điền qua link web — hãy bấm `}
                  <strong>Tải ảnh QR</strong>
                  {selectedSenderBank.autofillSupported
                    ? " rồi quét từ thư viện ảnh)."
                    : " rồi chọn Quét QR từ thư viện ảnh để tự điền đủ 100%."}
                </p>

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
