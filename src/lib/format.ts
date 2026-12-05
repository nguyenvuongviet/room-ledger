export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank: "Ngân hàng",
  momo: "MoMo",
  zalopay: "ZaloPay",
  cash: "Tiền mặt",
};

export function formatVND(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded);
  const formatted = abs.toLocaleString("vi-VN");
  return rounded < 0 ? `-${formatted}đ` : `${formatted}đ`;
}

export function formatDotNumber(value: number): string {
  if (!value || value <= 0) return "";
  return Math.round(value).toLocaleString("vi-VN");
}

export function parseDigits(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return 0;
  return Number.parseInt(digits, 10) || 0;
}

export function formatCompactVND(amount: number): string {
  if (amount <= 0) return "0";
  if (amount >= 1_000_000) {
    const val = amount / 1_000_000;
    return `${Number.isInteger(val) ? val : val.toFixed(1)}tr`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return `${amount}đ`;
}

export function normalizeVietnameseText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatPaymentMethod(method: string | null | undefined): string {
  if (!method) return "Chuyển khoản";
  return PAYMENT_METHOD_LABELS[method] ?? "Chuyển khoản";
}

export function formatMemberName(
  member:
    | {
        id?: string;
        display_name?: string | null;
        left_at?: string | null;
      }
    | null
    | undefined,
  currentMemberId?: string,
  options?: {
    fallback?: string;
    includeLeftBadge?: boolean;
  },
): string {
  const baseName =
    member?.display_name?.trim() || options?.fallback || "Thành viên";
  const isMe = Boolean(currentMemberId && member?.id === currentMemberId);
  const leftBadge =
    options?.includeLeftBadge !== false && member?.left_at ? " (Đã rời)" : "";
  return `${baseName}${isMe ? " (Bạn)" : ""}${leftBadge}`;
}
