import { normalizeVietnameseText } from "@/lib/format";
import type { ExpenseGroupId } from "@/types";

export interface ExpenseGroupDef {
  id: ExpenseGroupId;
  label: string;
  shortLabel: string;
  colorClass: string;
  bgClass: string;
  barClass: string;
  pillClass: string;
}

export interface QuickCategoryChip {
  label: string;
  groupId: ExpenseGroupId;
}

export const EXPENSE_GROUPS: ExpenseGroupDef[] = [
  {
    id: "food",
    label: "Đi chợ & Ăn uống",
    shortLabel: "Ăn uống",
    colorClass: "text-emerald-600",
    bgClass: "bg-emerald-500/15",
    barClass: "bg-emerald-500",
    pillClass: "border-emerald-200 bg-emerald-50/90 text-emerald-700",
  },
  {
    id: "supplies",
    label: "Siêu thị & Đồ dùng",
    shortLabel: "Đồ dùng",
    colorClass: "text-amber-600",
    bgClass: "bg-amber-500/15",
    barClass: "bg-amber-500",
    pillClass: "border-amber-200 bg-amber-50/90 text-amber-700",
  },
  {
    id: "utilities",
    label: "Phòng + Điện nước",
    shortLabel: "Phòng + Điện nước",
    colorClass: "text-[#007AFF]",
    bgClass: "bg-sky-500/15",
    barClass: "bg-[#007AFF]",
    pillClass: "border-sky-200 bg-sky-50/90 text-[#0066D6]",
  },
  {
    id: "other",
    label: "Chi tiêu khác",
    shortLabel: "Khác",
    colorClass: "text-slate-600",
    bgClass: "bg-slate-500/15",
    barClass: "bg-slate-400",
    pillClass: "border-slate-200 bg-slate-100/90 text-slate-600",
  },
];

export const QUICK_CATEGORY_CHIPS: QuickCategoryChip[] = [
  { label: "Rau", groupId: "food" },
  { label: "Gạo", groupId: "food" },
  { label: "Trứng", groupId: "food" },
  { label: "Gia vị", groupId: "food" },
  { label: "Ăn uống", groupId: "food" },
  { label: "Đồ dùng", groupId: "supplies" },
  { label: "Siêu thị", groupId: "supplies" },
  { label: "Phòng + Điện nước", groupId: "utilities" },
  { label: "Khác", groupId: "other" },
];

const VALID_GROUP_IDS = new Set<ExpenseGroupId>([
  "food",
  "supplies",
  "utilities",
  "other",
]);

const CHIP_LABEL_TO_GROUP = new Map<string, ExpenseGroupId>(
  QUICK_CATEGORY_CHIPS.map((c) => [
    normalizeVietnameseText(c.label),
    c.groupId,
  ]),
);

const GROUP_KEYWORDS: Record<Exclude<ExpenseGroupId, "other">, string[]> = {
  utilities: [
    "dien",
    "nuoc",
    "wifi",
    "internet",
    "mang",
    "rac",
    "tien phong",
    "tien nha",
    "tien tro",
    "gui xe",
    "giu xe",
    "dich vu",
    "quan ly",
    "gas",
    "binh nuoc",
    "ve sinh chung",
  ],
  supplies: [
    "sieu thi",
    "bach hoa xanh",
    "bhx",
    "winmart",
    "coop",
    "bigc",
    "emart",
    "do dung",
    "gia dung",
    "giay ve sinh",
    "khan giay",
    "nuoc rua chen",
    "bot giat",
    "nuoc giat",
    "xa phong",
    "dau goi",
    "sua tam",
    "kem danh rang",
    "ban chai",
    "tui rac",
    "choi",
    "bong den",
    "moc ao",
  ],
  food: [
    "rau",
    "gao",
    "trung",
    "gia vi",
    "an uong",
    "thit",
    "ca",
    "tom",
    "muc",
    "ga",
    "bo",
    "heo",
    "suon",
    "dau hu",
    "cu",
    "qua",
    "trai cay",
    "mi",
    "bun",
    "pho",
    "chao",
    "com",
    "banh",
    "sua",
    "yaourt",
    "sua chua",
    "nuoc mam",
    "dau an",
    "muoi",
    "duong",
    "hanh",
    "toi",
    "ot",
    "ca chua",
    "bap cai",
    "cai thao",
    "chuoi",
    "di cho",
    "do an",
    "an sang",
    "an trua",
    "an toi",
    "cafe",
    "ca phe",
    "tra sua",
    "nuoc ngot",
    "bia",
    "tra da",
  ],
};

// Sort all keyword rules by phrase length descending so specific phrases like
// "nuoc rua chen", "nuoc giat", "nuoc mam", "sua tam", "xa phong", "binh nuoc"
// always take precedence over shorter root tokens like "nuoc", "sua", or "rac".
const SORTED_KEYWORD_RULES: Array<{
  keyword: string;
  groupId: ExpenseGroupId;
  regex: RegExp | null;
}> = (
  Object.entries(GROUP_KEYWORDS) as Array<
    [Exclude<ExpenseGroupId, "other">, string[]]
  >
)
  .flatMap(([groupId, keywords]) =>
    keywords.map((keyword) => ({
      keyword,
      groupId,
      // Use whole-word boundaries on short tokens (<= 3 chars) to prevent false positives
      regex:
        keyword.length <= 3
          ? new RegExp(`(?:^|\\s)${keyword}(?:$|\\s)`)
          : null,
    })),
  )
  .sort((a, b) => b.keyword.length - a.keyword.length);

export function getExpenseGroupById(groupId: ExpenseGroupId): ExpenseGroupDef {
  return (
    EXPENSE_GROUPS.find((g) => g.id === groupId) ??
    EXPENSE_GROUPS[EXPENSE_GROUPS.length - 1]
  );
}

/**
 * Classifies an expense into one of the 4 standard ExpenseGroupIds (`food`, `supplies`, `utilities`, `other`).
 * Reads explicit category metadata (`category` or `receipt_url` prefixed with `category:`) first,
 * then classifies old/untagged titles accurately via normalized Vietnamese keyword matching.
 */
export function classifyExpenseGroup(expense: {
  title: string;
  category?: string | null;
  receipt_url?: string | null;
}): ExpenseGroupId {
  // 1. Check persisted `receipt_url` marker (`category:<id>`) if present
  if (expense.receipt_url?.startsWith("category:")) {
    const tagged = expense.receipt_url.slice("category:".length).trim();
    if (VALID_GROUP_IDS.has(tagged as ExpenseGroupId)) {
      return tagged as ExpenseGroupId;
    }
  }

  // 2. Check explicit `category` field against canonical group IDs or chip labels
  if (expense.category) {
    const normalizedCat = normalizeVietnameseText(expense.category);
    if (VALID_GROUP_IDS.has(normalizedCat as ExpenseGroupId)) {
      return normalizedCat as ExpenseGroupId;
    }
    const chipMatch = CHIP_LABEL_TO_GROUP.get(normalizedCat);
    if (chipMatch) {
      return chipMatch;
    }
  }

  // Direct match against exact chip title (e.g. "Khac" -> other, "Dien nuoc" -> utilities)
  const normalizedTitle = normalizeVietnameseText(expense.title || "");
  const exactTitleChip = CHIP_LABEL_TO_GROUP.get(normalizedTitle);
  if (exactTitleChip) {
    return exactTitleChip;
  }

  // 3. Normalized keyword search across combined title + category
  const haystack = normalizeVietnameseText(
    `${expense.title || ""} ${expense.category || ""}`,
  );
  if (!haystack) return "other";

  for (const rule of SORTED_KEYWORD_RULES) {
    if (rule.regex) {
      if (rule.regex.test(haystack)) {
        return rule.groupId;
      }
    } else if (haystack.includes(rule.keyword)) {
      return rule.groupId;
    }
  }

  return "other";
}
