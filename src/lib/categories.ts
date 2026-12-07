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

const VALID_GROUP_IDS = new Set<ExpenseGroupId>(
  EXPENSE_GROUPS.map((g) => g.id),
);

// Map trực tiếp từ tên nhóm chuẩn ("Đi chợ & Ăn uống", "Ăn uống"...) sang groupId
const GROUP_LABEL_TO_ID = new Map<string, ExpenseGroupId>(
  EXPENSE_GROUPS.flatMap((g) => [
    [normalizeVietnameseText(g.label), g.id],
    [normalizeVietnameseText(g.shortLabel), g.id],
  ]),
);

// Giữ lại bộ từ khóa gọn để tự động nhận diện các khoản chi cũ chưa gắn tag `category:<id>`
const LEGACY_GROUP_KEYWORDS: Record<
  Exclude<ExpenseGroupId, "other">,
  string[]
> = {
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
    "tui rac",
    "bong den",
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
    "di cho",
    "do an",
    "an sang",
    "an trua",
    "an toi",
    "cafe",
    "ca phe",
    "tra sua",
    "nuoc ngot",
  ],
};

const SORTED_KEYWORD_RULES = (
  Object.entries(LEGACY_GROUP_KEYWORDS) as Array<
    [Exclude<ExpenseGroupId, "other">, string[]]
  >
)
  .flatMap(([groupId, keywords]) =>
    keywords.map((keyword) => ({
      keyword,
      groupId,
      regex:
        keyword.length <= 3 ? new RegExp(`(?:^|\\s)${keyword}(?:$|\\s)`) : null,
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
 * Phân loại khoản chi vào 1 trong 4 nhóm chuẩn (`food`, `supplies`, `utilities`, `other`).
 * Ưu tiên đọc tag `category:<id>` trong `receipt_url` hoặc trường `category`,
 * sau đó mới dùng từ khóa để phân loại các khoản cũ chưa gắn tag.
 */
export function classifyExpenseGroup(expense: {
  title: string;
  category?: string | null;
  receipt_url?: string | null;
}): ExpenseGroupId {
  // 1. Đọc tag chuẩn `category:<id>` lưu trong `receipt_url`
  if (expense.receipt_url?.startsWith("category:")) {
    const tagged = expense.receipt_url.slice("category:".length).trim();
    if (VALID_GROUP_IDS.has(tagged as ExpenseGroupId)) {
      return tagged as ExpenseGroupId;
    }
  }

  // 2. Kiểm tra trường `category` (nếu có truyền trực tiếp)
  if (expense.category) {
    const normalizedCat = normalizeVietnameseText(expense.category);
    if (VALID_GROUP_IDS.has(normalizedCat as ExpenseGroupId)) {
      return normalizedCat as ExpenseGroupId;
    }
    const labelMatch = GROUP_LABEL_TO_ID.get(normalizedCat);
    if (labelMatch) return labelMatch;
  }

  // 3. Fallback phân loại bằng từ khóa cho các khoản chi cũ chưa có tag
  const haystack = normalizeVietnameseText(
    `${expense.title || ""} ${expense.category || ""}`,
  );
  if (!haystack) return "other";

  for (const rule of SORTED_KEYWORD_RULES) {
    if (
      rule.regex ? rule.regex.test(haystack) : haystack.includes(rule.keyword)
    ) {
      return rule.groupId;
    }
  }

  return "other";
}
