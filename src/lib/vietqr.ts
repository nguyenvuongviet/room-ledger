import { resolveVietQrBin } from "@/lib/banks";

export interface VietQRParams {
  bankBin: string;
  accountNo: string;
  amount?: number;
  description?: string;
}

export interface BankDeepLinkParams {
  senderAppCode: string;
  receiverBankBin: string | null | undefined;
  receiverAccountNo: string | null | undefined;
  receiverAccountName?: string | null;
  amount: number;
  description: string;
  callbackUrl?: string;
}

export interface MomoLinkParams {
  receiverBankBin: string | null | undefined;
  receiverAccountNo: string | null | undefined;
  receiverAccountName?: string | null;
  amount: number;
  description: string;
}

export interface VietQrImageParams {
  bankBin: string | null | undefined;
  accountNo: string | null | undefined;
  accountName?: string | null;
  amount?: number;
  description?: string;
  template?: "print" | "compact2" | "compact" | "qr_only";
  format?: "svg" | "png";
}

function formatTLV(tag: string, value: string): string {
  const length = String(value.length).padStart(2, "0");
  return `${tag}${length}${value}`;
}

export function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9\s._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips Vietnamese diacritics and keeps only [A-Za-z0-9 ] up to maxLength.
 */
export function sanitizeTransferText(text: string, maxLength = 25): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/**
 * CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF).
 */
export function computeCRC16CCITT(payload: string): string {
  let crc = 0xffff;

  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Generates an EMVCo / Napas 247 VietQR payload string without external API calls.
 */
export function generateVietQRString({
  bankBin,
  accountNo,
  amount,
  description,
}: VietQRParams): string {
  const cleanBin = resolveVietQrBin(bankBin) ?? bankBin.trim();
  const cleanAccountNo = accountNo.replace(/\s+/g, "");
  const roundedAmount = amount !== undefined ? Math.round(amount) : 0;

  const beneficiaryInfo =
    formatTLV("00", cleanBin) + formatTLV("01", cleanAccountNo);

  const merchantAccountInfo =
    formatTLV("00", "A000000727") +
    formatTLV("01", beneficiaryInfo) +
    formatTLV("02", "QRIBFTTA");

  const parts: string[] = [
    formatTLV("00", "01"),
    formatTLV("01", roundedAmount > 0 ? "12" : "11"),
    formatTLV("38", merchantAccountInfo),
    formatTLV("53", "704"),
  ];

  if (roundedAmount > 0) {
    parts.push(formatTLV("54", String(roundedAmount)));
  }

  parts.push(formatTLV("58", "VN"));

  if (description) {
    const cleanDescription = sanitizeTransferText(description, 25);
    if (cleanDescription.length > 0) {
      parts.push(formatTLV("62", formatTLV("08", cleanDescription)));
    }
  }

  const payloadWithoutCrc = `${parts.join("")}6304`;
  const crc = computeCRC16CCITT(payloadWithoutCrc);

  return `${payloadWithoutCrc}${crc}`;
}

/**
 * Builds VietQR Quick Link image URL (default print.svg with VietQR + Napas 247 + bank/MoMo logos).
 */
export function buildVietQrImageUrl({
  bankBin,
  accountNo,
  accountName,
  amount,
  description,
  template = "print",
  format = "svg",
}: VietQrImageParams): string | null {
  const resolvedBin = resolveVietQrBin(bankBin);
  if (!resolvedBin || !accountNo) return null;

  const cleanAccountNo = accountNo.replace(/\s+/g, "");
  if (!cleanAccountNo) return null;

  const params = new URLSearchParams();
  const roundedAmount = amount !== undefined ? Math.round(amount) : 0;
  if (roundedAmount > 0) {
    params.set("amount", String(roundedAmount));
  }

  if (description) {
    const cleanInfo = sanitizeTransferText(description, 50);
    if (cleanInfo) {
      params.set("addInfo", cleanInfo);
    }
  }

  if (accountName) {
    const cleanName = sanitizeTransferText(accountName, 50);
    if (cleanName) {
      params.set("accountName", cleanName);
    }
  }

  const query = params.toString();
  const baseUrl = `https://img.vietqr.io/image/${resolvedBin}-${encodeURIComponent(cleanAccountNo)}-${template}.${format}`;
  return query ? `${baseUrl}?${query}` : baseUrl;
}

/**
 * Builds same-origin proxy URL for downloading VietQR print.png without CORS issues.
 */
export function buildVietQrProxyUrl({
  bankBin,
  accountNo,
  accountName,
  amount,
  description,
}: Omit<VietQrImageParams, "template" | "format">): string | null {
  const resolvedBin = resolveVietQrBin(bankBin);
  if (!resolvedBin || !accountNo) return null;

  const cleanAccountNo = accountNo.replace(/\s+/g, "");
  if (!cleanAccountNo) return null;

  const params = new URLSearchParams();
  params.set("bin", resolvedBin);
  params.set("accountNo", cleanAccountNo);

  const roundedAmount = amount !== undefined ? Math.round(amount) : 0;
  if (roundedAmount > 0) {
    params.set("amount", String(roundedAmount));
  }

  if (description) {
    const cleanInfo = sanitizeTransferText(description, 50);
    if (cleanInfo) {
      params.set("addInfo", cleanInfo);
    }
  }

  if (accountName) {
    const cleanName = sanitizeTransferText(accountName, 50);
    if (cleanName) {
      params.set("accountName", cleanName);
    }
  }

  return `/api/vietqr-image?${params.toString()}`;
}

/**
 * Builds standard VietQR Deep Link using 6-digit Napas BIN (e.g. @970422, @970436, @971025).
 * Includes the required `url` callback parameter so dl.vietqr.io runs /pay/claim for autofill-supported apps (MB, ICB, BIDV, ACB, OCB).
 */
export function buildBankDeepLink({
  senderAppCode,
  receiverBankBin,
  receiverAccountNo,
  receiverAccountName,
  amount,
  description,
  callbackUrl,
}: BankDeepLinkParams): string | null {
  if (!receiverBankBin || !receiverAccountNo) {
    return null;
  }

  const cleanAccountNo = receiverAccountNo.replace(/\s+/g, "");
  if (!cleanAccountNo) return null;

  const resolvedBin = resolveVietQrBin(receiverBankBin);
  if (!resolvedBin) return null;

  const params = new URLSearchParams();
  params.set("app", senderAppCode);
  params.set("ba", `${cleanAccountNo}@${resolvedBin}`);
  params.set("am", String(Math.round(amount)));

  const cleanNote = sanitizeTransferText(description, 25);
  if (cleanNote) {
    params.set("tn", cleanNote);
  }

  const cleanName = sanitizeTransferText(receiverAccountName || "", 40);
  if (cleanName) {
    params.set("bn", cleanName);
  }

  const resolvedCallback =
    callbackUrl ||
    (typeof window !== "undefined"
      ? window.location.origin
      : "https://room-ledger.vercel.app");
  params.set("url", resolvedCallback);

  return `https://dl.vietqr.io/pay?${params.toString()}`;
}

/**
 * Builds MoMo payment link:
 * - Receiver uses MoMo (971025): https://nhantien.momo.vn/{phone}/{amount}
 * - Receiver uses another bank: momo:// (dl.vietqr.io returns HTTP 404 for app=momo)
 */
export function buildMomoLink({
  receiverBankBin,
  receiverAccountNo,
  amount,
}: MomoLinkParams): string | null {
  if (!receiverAccountNo) return null;
  const cleanAccountNo = receiverAccountNo.replace(/\s+/g, "");
  if (!cleanAccountNo) return null;

  const resolvedBin = resolveVietQrBin(receiverBankBin);
  if (resolvedBin === "971025") {
    return `https://nhantien.momo.vn/${cleanAccountNo}/${Math.round(amount)}`;
  }

  return "momo://";
}

/**
 * Exports a high-res white-padded PNG from QRCodeCanvas.
 * Uses navigator.share with File on mobile when supported, otherwise triggers direct PNG download.
 */
export async function saveQRCanvasAsPng(
  sourceCanvas: HTMLCanvasElement,
  filename: string,
): Promise<void> {
  const padding = 32;
  const outCanvas = document.createElement("canvas");
  outCanvas.width = sourceCanvas.width + padding * 2;
  outCanvas.height = sourceCanvas.height + padding * 2;

  const ctx = outCanvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    ctx.drawImage(sourceCanvas, padding, padding);
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    outCanvas.toBlob((b) => resolve(b), "image/png"),
  );

  if (blob && typeof navigator !== "undefined" && typeof File !== "undefined") {
    const file = new File([blob], filename, { type: "image/png" });
    if (
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: "Mã VietQR - Sổ trọ",
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        // Fallback to direct download on non-abort error
      }
    }
  }

  const url = outCanvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
}

/**
 * Downloads VietQR PNG via same-origin proxy (supports iOS/Android Share Sheet),
 * falling back to local QRCodeCanvas PNG if offline or proxy fails.
 */
export async function saveQRImageFromUrl(
  proxyUrl: string | null,
  fallbackCanvas: HTMLCanvasElement | null,
  filename: string,
): Promise<void> {
  if (proxyUrl) {
    try {
      const response = await fetch(proxyUrl);
      const contentType = response.headers.get("content-type") || "";
      if (response.ok && contentType.includes("image/png")) {
        const blob = await response.blob();
        if (typeof navigator !== "undefined" && typeof File !== "undefined") {
          const file = new File([blob], filename, { type: "image/png" });
          if (
            typeof navigator.canShare === "function" &&
            navigator.canShare({ files: [file] })
          ) {
            try {
              await navigator.share({
                files: [file],
                title: "Mã VietQR - Sổ trọ",
              });
              return;
            } catch (err) {
              if (err instanceof Error && err.name === "AbortError") {
                return;
              }
            }
          }
        }

        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
        return;
      }
    } catch {
      // Fall through to local canvas fallback
    }
  }

  if (fallbackCanvas) {
    await saveQRCanvasAsPng(fallbackCanvas, filename);
  }
}
