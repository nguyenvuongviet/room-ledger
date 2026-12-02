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
  - Không dùng `export const runtime = "nodejs"` hay `export const dynamic = "force-dynamic"` trong Route Handler khi bật `cacheComponents: true`; thay vào đó gọi `await connection()` trong handler (kèm `Cache-Control: no-store`).
  - Không gọi `new Date()` trực tiếp trong lần render khởi tạo của Client Component; phải khởi tạo trong `useEffect`.
  - Hỗ trợ cả `NEXT_PUBLIC_SUPABASE_ANON_KEY` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` trong `client.ts`, `server.ts`, `proxy.ts`, `api/keep-alive/route.ts`.

---

## 2. Hạ tầng Vercel, Singapore (`sin1`) & Keep-Alive Supabase
- **`vercel.json`:** Đặt `"regions": ["sin1"]` và cron `"0 2 * * *"` gọi `GET /api/keep-alive`.
- **`src/app/api/keep-alive/route.ts`:** Gọi `await connection()`, trả `Cache-Control: no-store`, kiểm tra `CRON_SECRET` nếu có, truy vấn nhẹ `rooms` giữ Supabase Free không bị pause sau 7 ngày.

---

## 3. Cấu hình Safe-Area iOS & Liquid Glass (`globals.css`, `layout.tsx`, `manifest.ts`)
- **Tràn viền Dynamic Island không vệt mờ:** `viewportFit: "cover"`, `themeColor: "#dde8f8"`, `appleWebApp.statusBarStyle: "default"`, `.app-backdrop` fixed `inset: 0; height: 100dvh; z-index: -1`, chỉ áp dụng `pt-[env(safe-area-inset-top)]` và `pb-32` cho `<main>`.
- **Vật liệu Liquid Glass:** `.glass-card`, `.glass-input`, `.glass-dock` (`z-40`, 4 tab `h-13.5 rounded-[22px]`), `.liquid-glass-sheet` (`z-50 bg-slate-900/35 backdrop-blur-md`). Primary `#007AFF`, Positive `#10B981`, Pending/Debt `#F97316`, MoMo `#D82D8B`, số tiền `tabular-nums font-bold tracking-tight`.

---

## 4. Kiến trúc hiệu năng & Đa phòng (`Multi-Room Switcher`)
- **Tải song song 1 lần tại `src/app/room/[roomId]/layout.tsx`:** `getUser()` + `Promise.all` tải `rooms`, `room_members`, `expenses` + `expense_splits`, và `myRooms` (tất cả phòng đang hoạt động `left_at IS NULL` của user). Bọc trong `<RoomDataProvider key={roomId} initialData={...}>`.
- **1 kênh Realtime duy nhất (`room-realtime-${roomId}`):** 4 listener (`expenses`, `expense_splits` không filter `room_id`, `room_members`, `rooms`), debounce ~150ms, reconnect/retry 2s, auto-sync `visibilitychange`/`focus`/`online`, và `PUSH_NAVIGATE` từ `public/sw.js`.
- **Optimistic UI:** `optimisticUpdateRoom` (đồng bộ cả `room` lẫn `myRooms`), `optimisticUpdateSplitStatus`, `optimisticUpdateMember`, `optimisticDeleteExpense`, `refreshRoomData`.
- **Ghi nhớ phòng gần nhất (`sotro_last_room_id`):**
  - `RoomDataProvider` lưu cookie `sotro_last_room_id=${room.id}` (`max-age=31536000`).
  - `src/app/page.tsx` đọc `sotro_last_room_id` qua `await cookies()`: nếu khớp phòng đang hoạt động thì vào phòng đó, ngược lại vào `activeRooms[0]` hoặc `/onboarding`.
- **Chuyển phòng nhanh (`src/components/room-switcher-sheet.tsx`):**
  - Mở từ nút Tên phòng (`Phòng 302 ▾`) ở Header Sổ chợ và thẻ **"Chuyển phòng / Tham gia phòng khác"** ở tab Phòng.
  - Hiển thị danh sách `myRooms` + 2 nút **"Tạo phòng mới"** (`/onboarding?tab=create`) và **"Vào phòng bằng mã"** (`/onboarding?tab=join`).
- **Onboarding đa phòng (`src/app/onboarding/page.tsx`):** Hỗ trợ `?tab=create|join` và `?code=...`; nếu user đã có phòng đang hoạt động thì hiện nút **"Quay lại phòng hiện tại"** (`/`), tự động điền sẵn `display_name` & thông tin ngân hàng từ hồ sơ `room_members` gần nhất, và cập nhật cookie `sotro_last_room_id` khi tạo/vào phòng mới.
- **Rời phòng (`leave_room`):** Xóa cookie `sotro_last_room_id` (`max-age=0`) và chuyển về `/` để tự điều hướng sang phòng còn lại hoặc `/onboarding`.

---

## 5. Web Push Notification, Auth (`/join/[code]`) & Schema Supabase
- **Deep-Link 3 sự kiện:** Thêm chi tiêu → `/room/[roomId]`; Báo đã trả (`claim`) → `/room/[roomId]/settle?tab=receive`; Xác nhận đã nhận (`confirm`) → `/room/[roomId]/settle?tab=done`.
- **Bảng & RPCs:** `rooms`, `room_members` (`left_at`), `settlement_cycles`, `expenses` (`deleted_at`), `expense_splits` (`status`, `payment_method`, `paid_at`, `confirmed_at`), `expense_audit_logs`, `push_subscriptions`; RPCs `create_room_with_owner`, `join_room_by_code`, `create_expense_with_splits`, `update_split_payment_status`, `leave_room`, `get_room_push_subscriptions`, `remove_expired_push_subscription`.
