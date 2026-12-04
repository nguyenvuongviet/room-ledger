"use client";

import { formatVND } from "@/lib/format";
import { Copy, QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";

interface QrInfoCardProps {
  showQR: boolean;
  onToggleQR: () => void;
  qrDisplaySrc: string | null;
  qrValue: string;
  qrImgFailed: boolean;
  onQrImgError: () => void;
  recipientDisplayName?: string;
  bankLabel: string;
  receiverIsWallet: boolean;
  accountNo: string;
  accountName: string | null | undefined;
  amount: number;
  transferDesc: string;
  onCopyText: (text: string, toastLabel: string) => void;
}

export function QrInfoCard({
  showQR,
  onToggleQR,
  qrDisplaySrc,
  qrValue,
  qrImgFailed,
  onQrImgError,
  recipientDisplayName,
  bankLabel,
  receiverIsWallet,
  accountNo,
  accountName,
  amount,
  transferDesc,
  onCopyText,
}: QrInfoCardProps) {
  return (
    <div className="space-y-3 rounded-3xl border border-white/90 bg-white/90 p-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-800">
          Thông tin chuyển khoản
        </p>
        <button
          type="button"
          onClick={onToggleQR}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0066D6] transition-all hover:bg-slate-50 active:scale-[0.97]"
        >
          <QrCode className="h-3.5 w-3.5" />
          <span>{showQR ? "Ẩn mã QR" : "Xem mã QR"}</span>
        </button>
      </div>

      {showQR && (
        <div className="flex flex-col items-center">
          {qrDisplaySrc && !qrImgFailed ? (
            /* Dynamic local VietQR image proxy */
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDisplaySrc}
              alt={`Mã VietQR chuyển cho ${recipientDisplayName ?? "người nhận"}`}
              onError={onQrImgError}
              className="h-auto w-full max-w-56 rounded-2xl border border-slate-100 bg-white"
            />
          ) : (
            <div className="inline-block rounded-2xl border border-slate-100 bg-white p-3 shadow-xs">
              <QRCodeCanvas
                value={qrValue}
                size={188}
                level="M"
                includeMargin={false}
              />
            </div>
          )}
        </div>
      )}

      {/* Transfer Info Table with 1-Tap Copy per row */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50/85 px-3 text-xs">
        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-slate-500">Ngân hàng / Ví</span>
          <span className="font-semibold text-slate-800">{bankLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-slate-500">
            {receiverIsWallet ? "Số điện thoại" : "Số tài khoản"}
          </span>
          <button
            type="button"
            onClick={() =>
              onCopyText(
                accountNo,
                receiverIsWallet
                  ? "Đã copy số điện thoại"
                  : "Đã copy số tài khoản",
              )
            }
            className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900 hover:text-[#007AFF]"
          >
            <span>{accountNo}</span>
            <Copy className="h-3 w-3 text-[#007AFF]" />
          </button>
        </div>
        {accountName && (
          <div className="flex items-center justify-between gap-2 py-2">
            <span className="text-slate-500">Chủ tài khoản</span>
            <span className="font-semibold uppercase text-slate-800">
              {accountName}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-slate-500">Số tiền</span>
          <button
            type="button"
            onClick={() =>
              onCopyText(String(Math.round(amount)), "Đã copy số tiền")
            }
            className="inline-flex items-center gap-1.5 font-bold text-[#0066D6] tabular-nums"
          >
            <span>{formatVND(amount)}</span>
            <Copy className="h-3 w-3" />
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-slate-500">Nội dung CK</span>
          <button
            type="button"
            onClick={() => onCopyText(transferDesc, "Đã copy nội dung CK")}
            className="inline-flex min-w-0 items-center gap-1.5 font-mono font-semibold text-slate-800 hover:text-[#007AFF]"
          >
            <span className="truncate">{transferDesc}</span>
            <Copy className="h-3 w-3 shrink-0 text-[#007AFF]" />
          </button>
        </div>
      </div>
    </div>
  );
}
