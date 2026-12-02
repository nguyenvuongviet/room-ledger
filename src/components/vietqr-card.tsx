"use client";

import { getBankByBinOrCode, isMoMoBin } from "@/lib/banks";
import { formatVND } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { RoomMember, SettlementTransferRecord } from "@/lib/types";
import {
  buildVietQrImageUrl,
  buildVietQrProxyUrl,
  generateVietQRString,
  saveQRImageFromUrl,
} from "@/lib/vietqr";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useRef, useState } from "react";

interface VietQRCardProps {
  transfer: SettlementTransferRecord;
  fromMember?: RoomMember;
  toMember?: RoomMember;
  currentMemberId: string;
  onStatusUpdated?: () => void;
}

type CopyField = "stk" | "amount" | "code" | null;

export function VietQRCard({
  transfer,
  fromMember,
  toMember,
  currentMemberId,
  onStatusUpdated,
}: VietQRCardProps) {
  const qrWrapperRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<CopyField>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [savingQR, setSavingQR] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSender = currentMemberId === transfer.from_member_id;
  const isReceiver = currentMemberId === transfer.to_member_id;

  const receiverIsMoMo = isMoMoBin(toMember?.bank_bin);
  const bankInfo = getBankByBinOrCode(toMember?.bank_bin);
  const hasBankInfo = Boolean(bankInfo && toMember?.bank_account_no);

  const qrValue =
    hasBankInfo && bankInfo && toMember?.bank_account_no
      ? generateVietQRString({
          bankBin: bankInfo.bin,
          accountNo: toMember.bank_account_no,
          amount: transfer.amount,
          description: transfer.transfer_code,
        })
      : "";

  const vietQrSvgUrl =
    hasBankInfo && bankInfo && toMember?.bank_account_no
      ? buildVietQrImageUrl({
          bankBin: bankInfo.bin,
          accountNo: toMember.bank_account_no,
          accountName: toMember.bank_account_name,
          amount: transfer.amount,
          description: transfer.transfer_code,
          template: "print",
          format: "svg",
        })
      : null;

  const vietQrProxyUrl =
    hasBankInfo && bankInfo && toMember?.bank_account_no
      ? buildVietQrProxyUrl({
          bankBin: bankInfo.bin,
          accountNo: toMember.bank_account_no,
          accountName: toMember.bank_account_name,
          amount: transfer.amount,
          description: transfer.transfer_code,
        })
      : null;

  async function handleCopy(field: Exclude<CopyField, null>, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(field);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      // Clipboard might be blocked in non-HTTPS contexts
    }
  }

  async function handleDownloadQR() {
    const canvas = qrWrapperRef.current?.querySelector("canvas") ?? null;
    if (!vietQrProxyUrl && !canvas) return;
    setSavingQR(true);
    try {
      await saveQRImageFromUrl(
        vietQrProxyUrl,
        canvas,
        `vietqr-${transfer.transfer_code.replace(/\s+/g, "-").toLowerCase()}.png`,
      );
    } finally {
      setSavingQR(false);
    }
  }

  async function handleUpdateStatus(nextStatus: "claimed" | "confirmed") {
    setError(null);
    setUpdating(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase
        .from("settlement_transfers")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", transfer.id);

      if (updateError) {
        setError(updateError.message || "Không thể cập nhật trạng thái.");
        return;
      }

      onStatusUpdated?.();
    } catch {
      setError("Có lỗi kết nối xảy ra.");
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="glass-card rounded-3xl p-4">
      {/* Transfer Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-slate-900">
          <span className="truncate">
            {fromMember?.display_name ?? "Thành viên"}
            {isSender ? " (Bạn)" : ""}
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          <span className="truncate text-indigo-700">
            {toMember?.display_name ?? "Thành viên"}
            {isReceiver ? " (Bạn)" : ""}
          </span>
        </div>

        <span className="shrink-0 text-base font-bold text-slate-900">
          {formatVND(transfer.amount)}
        </span>
      </div>

      {/* Status Badge */}
      <div className="mt-2 flex items-center justify-between">
        {transfer.status === "pending" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            <Clock className="h-3 w-3" />
            Chưa chuyển
          </span>
        )}
        {transfer.status === "claimed" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
            <Clock className="h-3 w-3" />
            Chờ xác nhận
          </span>
        )}
        {transfer.status === "confirmed" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="h-3 w-3" />
            Đã hoàn tất
          </span>
        )}

        <span className="font-mono text-[11px] text-slate-400">
          {transfer.transfer_code}
        </span>
      </div>

      {/* QR & Quick Copy Section (hide QR if already confirmed to keep UI tidy) */}
      {transfer.status !== "confirmed" && (
        <div className="mt-3.5">
          {hasBankInfo && qrValue ? (
            <div className="space-y-3 rounded-2xl border border-white/80 bg-white/85 p-3.5">
              {/* Hidden high-res QR canvas for offline PNG fallback */}
              <div ref={qrWrapperRef} className="hidden" aria-hidden="true">
                <QRCodeCanvas value={qrValue} size={360} level="M" />
              </div>

              <div className="flex flex-col items-center">
                {vietQrSvgUrl && !imgFailed ? (
                  <img
                    src={vietQrSvgUrl}
                    alt={`Mã VietQR chuyển cho ${toMember?.display_name ?? "người nhận"}`}
                    onError={() => setImgFailed(true)}
                    className="h-auto w-full max-w-62.5 rounded-2xl border border-slate-100 bg-white"
                  />
                ) : (
                  <div className="rounded-2xl border border-slate-100 bg-white p-2.5 shadow-2xs">
                    <QRCodeCanvas
                      value={qrValue}
                      size={180}
                      level="M"
                      includeMargin={false}
                    />
                  </div>
                )}
              </div>

              {/* 1-Tap Copy & Download Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy("stk", toMember?.bank_account_no ?? "")
                  }
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  {copied === "stk" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-600">
                        {receiverIsMoMo ? "Đã copy SĐT" : "Đã copy STK"}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      <span>{receiverIsMoMo ? "Copy SĐT" : "Copy STK"}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleCopy("amount", String(Math.round(transfer.amount)))
                  }
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  {copied === "amount" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-600">Đã copy tiền</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      <span>Copy số tiền</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleCopy("code", transfer.transfer_code)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  {copied === "code" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-600">Đã copy ND</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      <span>Copy nội dung</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={savingQR}
                  onClick={() => void handleDownloadQR()}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/80 px-2.5 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100/80 disabled:opacity-60"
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
          ) : (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/80 p-3 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>
                <strong>{toMember?.display_name ?? "Người nhận"}</strong> chưa
                cài đặt tài khoản ngân hàng. Nhắc bạn ấy vào mục{" "}
                <strong>Phòng</strong> để cập nhật STK nhận VietQR nhé!
              </p>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
          {error}
        </div>
      )}

      {/* Action Buttons by Role & Status */}
      {transfer.status === "pending" && isSender && (
        <button
          type="button"
          disabled={updating}
          onClick={() => handleUpdateStatus("claimed")}
          className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
        >
          {updating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang cập nhật...
            </>
          ) : (
            "Tôi đã chuyển khoản"
          )}
        </button>
      )}

      {transfer.status === "claimed" && isReceiver && (
        <button
          type="button"
          disabled={updating}
          onClick={() => handleUpdateStatus("confirmed")}
          className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-600/20 transition-all hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60"
        >
          {updating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang xác nhận...
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4" />
              Xác nhận đã nhận tiền
            </>
          )}
        </button>
      )}
    </div>
  );
}
