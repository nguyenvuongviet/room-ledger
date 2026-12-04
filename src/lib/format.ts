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

export function formatShortDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const time = date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (isToday) {
    return `Hôm nay, ${time}`;
  }

  const dayMonth = date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  });
  return `${dayMonth}, ${time}`;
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
  if (method === "bank") return "Ngân hàng";
  if (method === "momo") return "MoMo";
  if (method === "cash") return "Tiền mặt";
  return "Chuyển khoản";
}
