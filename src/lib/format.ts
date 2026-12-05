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

const MATH_OP_REGEX = /[+\-*×/÷()kK]/;

/** Checks whether an amount input string contains arithmetic operators, parentheses, or `k` shorthand. */
export function hasAmountExpression(raw: string): boolean {
  return MATH_OP_REGEX.test(raw);
}

function parseNumericToken(token: string): number | null {
  if (!token) return null;
  const hasK = /[kK]$/.test(token);
  const base = hasK ? token.slice(0, -1) : token;
  if (!base) return null;

  const normalizedCommas = base.replace(/,/g, ".");
  const dotParts = normalizedCommas.split(".");
  if (dotParts.some((p, i) => (i === 0 ? p.length === 0 : p.length === 0))) {
    return null;
  }

  let value: number;
  if (!hasK && !base.includes(",")) {
    value = Number.parseInt(dotParts.join(""), 10);
  } else if (dotParts.length <= 2) {
    value = Number.parseFloat(normalizedCommas);
  } else {
    return null;
  }

  if (!Number.isFinite(value)) return null;
  return hasK ? value * 1000 : value;
}

/**
 * Safely evaluates a Vietnamese currency arithmetic expression (`+`, `-`, `*`/`×`, `/`/`÷`, `()`, `k`).
 * Returns a non-negative rounded integer in VND, or `null` if invalid / division by zero.
 */
export function evaluateAmountExpression(
  raw: string,
  options?: { allowIncompleteTrailingOp?: boolean },
): number | null {
  let cleaned = raw
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\s+/g, "");
  if (!cleaned) return null;

  if (options?.allowIncompleteTrailingOp) {
    cleaned = cleaned.replace(/[+\-*/(]+$/g, "");
    if (!cleaned) return null;
  }

  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if ("+-*/()".includes(ch)) {
      tokens.push(ch);
      i += 1;
    } else if (/[\d.,]/.test(ch)) {
      let j = i;
      while (j < cleaned.length && /[\d.,]/.test(cleaned[j])) {
        j += 1;
      }
      if (j < cleaned.length && (cleaned[j] === "k" || cleaned[j] === "K")) {
        j += 1;
      }
      tokens.push(cleaned.slice(i, j));
      i = j;
    } else {
      return null;
    }
  }

  if (tokens.length === 0) return null;
  let pos = 0;

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < tokens.length && (tokens[pos] === "+" || tokens[pos] === "-")) {
      const op = tokens[pos++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;
    while (pos < tokens.length && (tokens[pos] === "*" || tokens[pos] === "/")) {
      const op = tokens[pos++];
      const right = parseFactor();
      if (right === null) return null;
      if (op === "/") {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    if (pos >= tokens.length) return null;
    const tok = tokens[pos];
    if (tok === "+" || tok === "-") {
      pos += 1;
      const val = parseFactor();
      if (val === null) return null;
      return tok === "-" ? -val : val;
    }
    if (tok === "(") {
      pos += 1;
      const inner = parseExpression();
      if (inner === null || tokens[pos] !== ")") return null;
      pos += 1;
      return inner;
    }
    pos += 1;
    return parseNumericToken(tok);
  }

  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  if (Math.abs(result) > 1_000_000_000_000) return null;
  return Math.max(0, Math.round(result));
}

function formatThousandIntegerString(digits: string): string {
  const normalized = digits.replace(/^0+(?=\d)/, "");
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Formats plain digit segments inside an expression with Vietnamese thousand dots (`25000 + 15000` -> `25.000 + 15.000`). */
export function formatCalculatorExpression(raw: string): string {
  const hasTrailingSpace = /\s$/.test(raw);
  const compact = raw
    .replace(/\*/g, "×")
    .replace(/\//g, "÷")
    .replace(/[^0-9.,kK+\-×÷()]/g, "");

  const parts = compact.match(/(\d+(?:[.,]\d+)*[.,]?[kK]?|[+\-×÷()])/g);
  if (!parts) return "";

  let out = "";
  for (const part of parts) {
    if (/^[+\-×÷]$/.test(part)) {
      out += ` ${part} `;
    } else if (part === "(" || part === ")") {
      out += part;
    } else if (!/[kK,]/.test(part)) {
      const pureDigits = part.replace(/\./g, "");
      out += pureDigits ? formatThousandIntegerString(pureDigits) : "";
    } else {
      out += part;
    }
  }

  const normalized = out.replace(/\s{2,}/g, " ").replace(/^\s+/, "");
  return hasTrailingSpace ? normalized : normalized.trimEnd();
}

/** Appends or replaces an arithmetic operator (`+`, `-`, `×`, `÷`) on the current calculator expression. */
export function appendCalculatorOperator(
  current: string,
  op: "+" | "-" | "×" | "÷",
): string {
  const trimmed = current.trimEnd();
  if (!trimmed) return "";
  if (/[+\-×÷]$/.test(trimmed)) {
    return `${trimmed.slice(0, -1).trimEnd()} ${op} `;
  }
  if (trimmed.endsWith(".") || trimmed.endsWith(",")) {
    return `${trimmed.slice(0, -1)} ${op} `;
  }
  return `${trimmed} ${op} `;
}

/** Appends digits (`0`-`9`, `00`) onto the current calculator expression with live thousand grouping. */
export function appendCalculatorToken(current: string, token: string): string {
  const trimmed = current.trimEnd();
  if (trimmed && /[kK)]$/.test(trimmed)) {
    return current;
  }

  const tailMatch = trimmed.match(/([0-9.]+)$/);
  const rawDigits = tailMatch ? tailMatch[1].replace(/\./g, "") : "";
  if (rawDigits.length + token.length > 12) {
    return current;
  }
  if (rawDigits === "" && (token === "0" || token === "00")) {
    return current;
  }

  return formatCalculatorExpression(`${current}${token}`);
}

/** Removes the last entered digit or operator from a calculator expression cleanly. */
export function backspaceCalculatorExpression(current: string): string {
  const trimmed = current.trimEnd();
  if (!trimmed) return "";

  const tailMatch = trimmed.match(/(\d+(?:\.\d+)*)$/);
  if (tailMatch) {
    const rawDigits = tailMatch[1].replace(/\./g, "");
    const nextDigits = rawDigits.slice(0, -1);
    const prefix = trimmed.slice(0, trimmed.length - tailMatch[1].length);
    return formatCalculatorExpression(`${prefix}${nextDigits}`);
  }

  const popped = trimmed.slice(0, -1).trimEnd();
  return popped ? formatCalculatorExpression(popped) : "";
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
