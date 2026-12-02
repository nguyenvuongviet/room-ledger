<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Sổ trọ (`room-ledger`) — Project & Agent Specification

> **QUY TẮC BẮT BUỘC CHO MỌI PHIÊN LÀM VIỆC SAU:**
> 1. Trước khi sửa code, PHẢI đọc duy nhất file `AGENTS.md` ở thư mục gốc dự án (không tạo thêm `AGENT.md`).
> 2. Sau khi hoàn thành thay đổi và kiểm tra `npx tsc --noEmit` + `npm run build` thành công, BẮT BUỘC viết đè (overwrite) toàn bộ `AGENTS.md` để cập nhật đúng trạng thái mới nhất của dự án.

---

## 1. Role, Kiến trúc & Quy chuẩn kỹ thuật
- **Sản phẩm:** PWA quản lý chi tiêu phòng trọ **"Sổ trọ"** (Mobile-First, khung tối đa `max-w-md mx-auto`, toàn bộ UI tiếng Việt).
- **Stack:** Next.js 16 (App Router, Turbopack, `cacheComponents: true`), TypeScript, Tailwind CSS v4, `@supabase/ssr`, `lucide-react`, `qrcode.react`.
- **Next.js 16 Rules:**
  - Dùng `src/proxy.ts` (`export async function proxy(...)`) thay cho `middleware.ts` đã deprecated; bỏ qua các request `next-router-prefetch` / `purpose: prefetch` để không gọi thừa `getUser()`.
  - Các Server Component động đọc `cookies()` / Supabase phải gọi `await connection()` từ `next/server` và bọc trong `<Suspense>`.
  - Không gọi `new Date()` trực tiếp trong lần render khởi tạo của Client Component; phải khởi tạo trong `useEffect`.
  - Hỗ trợ cả `NEXT_PUBLIC_SUPABASE_ANON_KEY` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` trong `client.ts`, `server.ts`, `proxy.ts`.

---

## 2. Kiến trúc hiệu năng: `RoomDataProvider`, Parallel Fetch & Optimistic UI
- **Tải dữ liệu song song 1 lần tại `src/app/room/[roomId]/layout.tsx`:**
  - Gọi `supabase.auth.getUser()` 1 lần duy nhất, sau đó dùng `Promise.all` tải đồng thời `rooms`, `room_members` và `expenses` (`deleted_at IS NULL`) kèm lồng `expense_splits(*)`. Không tải `expense_audit_logs` ở layout (chỉ tải lazy khi user mở chi tiết 1 khoản chi).
  - Bọc toàn bộ nội dung phòng trong `<RoomDataProvider key={roomId} initialData={...}>`.
- **State & 1 kênh Realtime duy nhất (`src/components/room-data-provider.tsx`):**
  - Cung cấp `room`, `members`, `activeMembers` (`left_at === null`), `currentMember`, `expenses` qua hook `useRoomData()`.
  - Mở **1 kênh Supabase Realtime duy nhất** lắng nghe `expenses`, `room_members`, `expense_splits` và gọi `refreshRoomData()` nền có debounce ~200ms.
  - **Optimistic UI (không dùng `router.refresh()`):**
    - `optimisticUpdateSplitStatus(splitId, action, paymentMethod)`: cập nhật trạng thái ngay trên UI rồi gọi RPC `update_split_payment_status` (rollback nếu lỗi).
    - `optimisticUpdateMember(patch)`: cập nhật ngay tên / STK / `is_away` sau khi lưu ở tab Phòng.
    - `optimisticDeleteExpense(expenseId)`: ẩn ngay khoản chi vừa xóa mềm (rollback nếu lỗi).
    - `refreshRoomData()`: fetch lại nhẹ bằng `Promise.all` từ browser Supabase client sau khi thêm khoản chi mới.
- **4 trang Tab đọc trực tiếp từ `useRoomData()` (0 Network Request khi chuyển tab):**
  - `src/app/room/[roomId]/page.tsx` → `<RoomDashboard />`
  - `src/app/room/[roomId]/settle/page.tsx` → `<SettleView />`
  - `src/app/room/[roomId]/stats/page.tsx` → `<StatsView />`
  - `src/app/room/[roomId]/settings/page.tsx` → `<RoomSettingsView />`
- **Chuyển tab tức thì & Skeleton:**
  - `src/components/room-bottom-nav.tsx` bật `prefetch={true}` cho cả 4 `<Link>` với `active:scale-95`.
  - `src/app/room/[roomId]/loading.tsx` hiển thị Skeleton Loading phong cách Liquid Glass (`.glass-card` + `animate-pulse`).

---

## 3. Hệ thống CSS Liquid Glass Tương Phản Cao (`src/app/globals.css`)
- **`.app-backdrop`:** Nền `#DDE8F8` kết hợp mesh aurora cố định (`background-attachment: fixed`).
- **`.glass-card`:** Gradient kính chéo (`rgba(255,255,255,0.72)` → `0.48`), `blur(24px) saturate(190%)`, viền sáng specular `rgba(255,255,255,0.85)`, bo góc `26px`.
- **`.glass-input`:** Bắt buộc cho mọi `<input>`, `<select>`, `<textarea>`. Khối con trong `.glass-card` dùng `bg-slate-100/80 border border-slate-200/90 rounded-2xl`.
- **`.glass-dock`:** Floating Bottom Dock (`z-40 w-[calc(100%-24px)] max-w-[420px]`), 4 tab chiều cao cố định `h-13.5 rounded-[22px]`; tab active dùng gradient `#007AFF -> #0EA5E9`.
- **`.liquid-glass-sheet`:** High-opacity Frosted Glass (`rgba(255, 255, 255, 0.9)`, `blur(40px)`) trong overlay `z-50 bg-slate-900/35 backdrop-blur-md`.
- **Spacing & Bảng màu:** `<main className="pb-32">`; Primary `#007AFF`, Positive `#10B981`, Pending/Debt `#F97316`, MoMo `#D82D8B`, số tiền `tabular-nums font-bold tracking-tight`.

---

## 4. Luồng Auth, Mời Link (`/join/[code]`) & Nghiệp vụ
- **`next` Redirect (`src/proxy.ts` & `src/app/login/page.tsx`):** Bảo toàn đích đến (`/join/[code]`) qua query `?next=...`, validate đường dẫn nội bộ hợp lệ; tab Đăng ký có ô **Tên hiển thị** lưu vào `user_metadata.display_name`.
- **Auto-Join (`src/app/join/[code]/page.tsx`):** Kiểm tra `room_members` (`.is("left_at", null)`) join `rooms!inner(invite_code)`; nếu chưa vào thì gọi `join_room_by_code` và `redirect(/room/${room_id})`.
- **Sổ chợ / Chốt sổ / Thống kê / Phòng:** Per-Item Settlement (`unpaid` -> `claimed` -> `confirmed`), Deep Link Ngân hàng (`dl.vietqr.io`) / MoMo (`nhantien.momo.vn`) / Tiền mặt, fallback `QRCodeCanvas`, Thống kê theo tháng, chia sẻ link mời Web Share API, và **Rời phòng** (`leave_room`).

---

## 5. Schema Database Supabase & RPC
- `rooms` (`id`, `name`, `invite_code`, `created_at`)
- `room_members` (`id`, `room_id`, `user_id`, `display_name`, `role`, `bank_bin`, `bank_account_no`, `bank_account_name`, `is_away`, `away_until`, `left_at`, `created_at`)
- `settlement_cycles` (`id`, `room_id`, `name`, `status` `['open'|'settling'|'closed']`, `closed_at`, `created_at`)
- `expenses` (`id`, `room_id`, `cycle_id`, `paid_by`, `title`, `total_amount`, `receipt_url`, `spent_at`, `deleted_at`, `created_at`)
- `expense_splits` (`id`, `expense_id`, `member_id`, `amount`, `status` `['unpaid'|'claimed'|'confirmed']`, `payment_method` `['bank'|'momo'|'cash'|null]`, `paid_at`, `confirmed_at`)
- `expense_audit_logs` (`id`, `expense_id`, `actor_member_id`, `action`, `old_data`, `new_data`, `created_at`)
- **RPCs:**
  - `create_room_with_owner(p_room_name, p_display_name, p_cycle_name, p_bank_bin, p_bank_account_no, p_bank_account_name)`
  - `join_room_by_code(p_invite_code, p_display_name, p_bank_bin, p_bank_account_no, p_bank_account_name)`
  - `create_expense_with_splits(p_room_id, p_paid_by, p_title, p_total_amount, p_splits, p_receipt_url, p_spent_at)`
  - `update_split_payment_status(p_split_id, p_action ['claim'|'confirm'|'reset'], p_payment_method ['bank'|'momo'|'cash'])`
  - `leave_room(p_room_id)`
