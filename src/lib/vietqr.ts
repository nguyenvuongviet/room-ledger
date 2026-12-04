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

export interface WalletLinkParams {
  receiverBankBin: string | null | undefined;
  receiverAccountNo: string | null | undefined;
  receiverAccountName?: string | null;
  amount: number;
  description: string;
}

export type MomoLinkParams = WalletLinkParams;
export type ZaloPayLinkParams = WalletLinkParams;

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
      ? window.location.href
      : process.env.NEXT_PUBLIC_SITE_URL || "");
  if (resolvedCallback) {
    params.set("url", resolvedCallback);
  }

  return `https://dl.vietqr.io/pay?${params.toString()}`;
}

/**
 * Builds MoMo app shortcut link.
 * Returns momo:// directly because nhantien.momo.vn serves a Firebase Dynamic Links interstitial
 * (page.momoapp.vn) that drops P2P transfer params on iOS PWA, and dl.vietqr.io?app=momo returns 404.
 */
export function buildMomoLink({
  receiverAccountNo,
}: MomoLinkParams): string | null {
  if (!receiverAccountNo) return null;
  const cleanAccountNo = receiverAccountNo.replace(/\s+/g, "");
  if (!cleanAccountNo) return null;

  return "momo://";
}

/**
 * Builds ZaloPay app shortcut link.
 * Verified via api.vietqr.io/v2/ios-app-deeplinks, android-app-deeplinks, and dl.vietqr.io:
 * dl.vietqr.io/pay?app=zalopay returns HTTP 404 on mobile UA, so falls back cleanly to zalopay://.
 */
export function buildZaloPayLink({
  receiverAccountNo,
}: ZaloPayLinkParams): string | null {
  if (!receiverAccountNo) return null;
  const cleanAccountNo = receiverAccountNo.replace(/\s+/g, "");
  if (!cleanAccountNo) return null;

  return "zalopay://";
}

export type SaveQrResult = "shared" | "downloaded" | "cancelled";

function triggerDirectAnchorDownload(href: string, filename: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function isIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1)
  );
}

/**
 * Fetches /api/vietqr-image and guarantees a real `image/png` Blob
 * by rasterizing VietQR's self-contained print.svg onto a 2x white canvas when needed.
 */
export async function rasterizeProxyImageToPngBlob(
  proxyUrl: string,
): Promise<Blob | null> {
  try {
    const response = await fetch(proxyUrl);
    if (!response.ok) return null;

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("image/png")) {
      return await response.blob();
    }

    if (!contentType.includes("svg")) {
      return null;
    }

    const svgText = await response.text();
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;

    const img = new Image();
    img.decoding = "sync";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("SVG load failed"));
      img.src = svgDataUrl;
    });
    if (typeof img.decode === "function") {
      await img.decode().catch(() => {});
    }

    const w = img.naturalWidth || 600;
    const h = img.naturalHeight || 776;
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png"),
    );
  } catch {
    return null;
  }
}

function canvasToPngFile(
  sourceCanvas: HTMLCanvasElement,
  filename: string,
): File {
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

  const dataUrl = outCanvas.toDataURL("image/png");
  const base64 = dataUrl.split(",")[1] || "";
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: "image/png" });
}

/**
 * Exports a high-res white-padded PNG from QRCodeCanvas and saves/downloads directly.
 */
export async function saveQRCanvasAsPng(
  sourceCanvas: HTMLCanvasElement,
  filename: string,
): Promise<SaveQrResult> {
  if (isIosDevice() && typeof navigator !== "undefined" && typeof File !== "undefined") {
    const file = canvasToPngFile(sourceCanvas, filename);
    if (
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({ files: [file] });
        return "shared";
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return "cancelled";
        }
      }
    }
  }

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

  if (blob) {
    const blobUrl = URL.createObjectURL(blob);
    triggerDirectAnchorDownload(blobUrl, filename);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    return "downloaded";
  }

  const dataUrl = outCanvas.toDataURL("image/png");
  triggerDirectAnchorDownload(dataUrl, filename);
  return "downloaded";
}

/**
 * Downloads real PNG on Android/Desktop (no Share Sheet),
 * and on iOS opens Save Image directly using a real preloaded PNG File (never SVG).
 */
export async function saveQRImageFromUrl(
  proxyUrl: string | null,
  fallbackCanvas: HTMLCanvasElement | null,
  filename: string,
  preloadedBlob?: Blob | null,
): Promise<SaveQrResult> {
  if (
    isIosDevice() &&
    preloadedBlob &&
    typeof navigator !== "undefined" &&
    typeof File !== "undefined"
  ) {
    const file = new File([preloadedBlob], filename, { type: "image/png" });
    if (
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({ files: [file] });
        return "shared";
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return "cancelled";
        }
      }
    }
  }

  if (preloadedBlob) {
    const blobUrl = URL.createObjectURL(preloadedBlob);
    triggerDirectAnchorDownload(blobUrl, filename);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    return "downloaded";
  }

  if (proxyUrl && !isIosDevice()) {
    const pngBlob = await rasterizeProxyImageToPngBlob(proxyUrl);
    if (pngBlob) {
      const blobUrl = URL.createObjectURL(pngBlob);
      triggerDirectAnchorDownload(blobUrl, filename);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      return "downloaded";
    }
  }

  if (fallbackCanvas) {
    return saveQRCanvasAsPng(fallbackCanvas, filename);
  }

  if (proxyUrl) {
    const pngBlob = await rasterizeProxyImageToPngBlob(proxyUrl);
    if (pngBlob) {
      const blobUrl = URL.createObjectURL(pngBlob);
      triggerDirectAnchorDownload(blobUrl, filename);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      return "downloaded";
    }
  }

  return "cancelled";
}
