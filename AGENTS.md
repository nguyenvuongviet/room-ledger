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
- **Stack:** Next.js 16 (App Router, Turbopack, `cacheComponents: true`), TypeScript, Tailwind CSS v4, `@supabase/ssr`, `lucide-react`, `qrcode.react`, `web-push` (v4 named exports).
- **Next.js 16 Rules:**
  - Dùng `src/proxy.ts` (`export async function proxy(...)`) thay cho `middleware.ts` đã deprecated; loại trừ `api/`, `sw.js`, `manifest.webmanifest`, static assets và bỏ qua request `next-router-prefetch` / `purpose: prefetch`.
  - Các Server Component động đọc `cookies()` / Supabase phải gọi `await connection()` từ `next/server` và bọc trong `<Suspense>`; `src/app/room/[roomId]/layout.tsx` đặt `export const instant = false;`.
  - Không dùng `export const runtime = "nodejs"` trong Route Handler khi bật `cacheComponents: true`.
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
    - `optimisticUpdateSplitStatus(splitId, action, paymentMethod)`: cập nhật trạng thái ngay trên UI rồi gọi RPC `update_split_payment_status` (rollback nếu lỗi), đồng thời kích hoạt Web Push nền cho `claim` / `confirm`.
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

## 3. Hệ thống Web Push Notification (PWA)
- **Biến môi trường:** `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (client + server) và `VAPID_PRIVATE_KEY` (server-only trong `.env.local`).
- **Service Worker (`public/sw.js`) & Icons:**
  - Xử lý `install` (`skipWaiting`), `activate` (`clients.claim`), `push` (`showNotification` với `/icon-192.png`), và `notificationclick` (focus/navigate cửa sổ app cùng origin hoặc `openWindow`).
  - Icons PWA: `public/icon-192.png`, `public/icon-512.png`, `public/apple-touch-icon.png`, `src/app/favicon.ico`.
- **API Route (`src/app/api/push/send/route.ts`):**
  - Xác thực `supabase.auth.getUser()` (401 nếu chưa đăng nhập; 503 nếu thiếu VAPID keys).
  - Dùng `import * as webpush from "web-push"`, gọi RPC `get_room_push_subscriptions`, gửi song song qua `Promise.allSettled`, tự dọn subscription hết hạn (`404`/`410`) bằng RPC `remove_expired_push_subscription`.
- **Client Helper (`src/lib/push-client.ts`):**
  - `isPushSupported()`, `isIosBrowserNotStandalone()`, `urlBase64ToUint8Array()`, `getCurrentSubscription()`, `subscribePushNotification(userId)` (upsert `push_subscriptions`), `unsubscribePushNotification(userId)`, `triggerPushNotification(payload)` (fire-and-forget không chặn Optimistic UI).
- **Cài đặt & 3 sự kiện tự động:**
  - Tab **Phòng** (`src/components/room-settings-view.tsx`) có thẻ `.glass-card` **"Thông báo trực tiếp"** với công tắc bật/tắt, hướng dẫn cài PWA trên iOS nếu chưa standalone, cảnh báo nếu quyền bị chặn, và nút **"Gửi thử thông báo ngay"**.
  - Tự động bắn thông báo nền tại: (1) Thêm khoản chi mới (`expense-sheet.tsx`), (2) Người nợ báo đã thanh toán (`claim` trong `room-data-provider.tsx`), (3) Người ứng tiền xác nhận đã nhận (`confirm` trong `room-data-provider.tsx`).

---

## 4. Hệ thống CSS Liquid Glass Tương Phản Cao (`src/app/globals.css`)
- **`.app-backdrop`:** Nền `#DDE8F8` kết hợp mesh aurora cố định (`background-attachment: fixed`).
- **`.glass-card`:** Gradient kính chéo (`rgba(255,255,255,0.72)` → `0.48`), `blur(24px) saturate(190%)`, viền sáng specular `rgba(255,255,255,0.85)`, bo góc `26px`.
- **`.glass-input`:** Bắt buộc cho mọi `<input>`, `<select>`, `<textarea>`. Khối con trong `.glass-card` dùng `bg-slate-100/80 border border-slate-200/90 rounded-2xl`.
- **`.glass-dock`:** Floating Bottom Dock (`z-40 w-[calc(100%-24px)] max-w-[420px]`), 4 tab chiều cao cố định `h-13.5 rounded-[22px]`; tab active dùng gradient `#007AFF -> #0EA5E9`.
- **`.liquid-glass-sheet`:** High-opacity Frosted Glass (`rgba(255, 255, 255, 0.9)`, `blur(40px)`) trong overlay `z-50 bg-slate-900/35 backdrop-blur-md`.
- **Spacing & Bảng màu:** `<main className="pb-32">`; Primary `#007AFF`, Positive `#10B981`, Pending/Debt `#F97316`, MoMo `#D82D8B`, số tiền `tabular-nums font-bold tracking-tight`.

---

## 5. Luồng Auth, Mời Link (`/join/[code]`) & Nghiệp vụ
- **`next` Redirect (`src/proxy.ts` & `src/app/login/page.tsx`):** Bảo toàn đích đến (`/join/[code]`) qua query `?next=...`, validate đường dẫn nội bộ hợp lệ. Tab Đăng ký tối giản chỉ dùng **Email** và **Mật khẩu**.
- **Auto-Join & Onboarding (`src/app/join/[code]/page.tsx` & `src/app/onboarding/page.tsx`):**
  - Chuẩn hóa `inviteCode`, kiểm tra `room_members` join `rooms!inner(invite_code)`: đang ở (`left_at IS NULL`) → `/room/[id]`; từng rời (`left_at IS NOT NULL`) → `join_room_by_code` kích hoạt lại → `/room/[id]`; người mới → `/onboarding?code=...`.

---

## 6. Schema Database Supabase & RPC
- `rooms` (`id`, `name`, `invite_code`, `created_at`)
- `room_members` (`id`, `room_id`, `user_id`, `display_name`, `role`, `bank_bin`, `bank_account_no`, `bank_account_name`, `is_away`, `away_until`, `left_at`, `created_at`)
- `settlement_cycles` (`id`, `room_id`, `name`, `status` `['open'|'settling'|'closed']`, `closed_at`, `created_at`)
- `expenses` (`id`, `room_id`, `cycle_id`, `paid_by`, `title`, `total_amount`, `receipt_url`, `spent_at`, `deleted_at`, `created_at`)
- `expense_splits` (`id`, `expense_id`, `member_id`, `amount`, `status` `['unpaid'|'claimed'|'confirmed']`, `payment_method` `['bank'|'momo'|'cash'|null]`, `paid_at`, `confirmed_at`)
- `expense_audit_logs` (`id`, `expense_id`, `actor_member_id`, `action`, `old_data`, `new_data`, `created_at`)
- `push_subscriptions` (`id`, `user_id`, `endpoint`, `p256dh`, `auth`, `user_agent`, `created_at`)
- **RPCs:**
  - `create_room_with_owner(...)`, `join_room_by_code(...)`, `create_expense_with_splits(...)`, `update_split_payment_status(...)`, `leave_room(p_room_id)`
  - `get_room_push_subscriptions(p_room_id, p_target_member_ids, p_include_self)`
  - `remove_expired_push_subscription(p_endpoint)`
