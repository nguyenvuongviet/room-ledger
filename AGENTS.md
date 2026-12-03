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
  - Các Server Component động đọc `cookies()` / Supabase phải gọi `await connection()` từ `next/server` và bọc trong `<Suspense>`; cả `src/app/page.tsx` và `src/app/room/[roomId]/layout.tsx` đều đặt `export const instant = false;` (lưu ý: `cacheComponents: true` không tương thích `export const dynamic = "force-dynamic"`, thay bằng `await connection()` + `<Suspense>`).
  - Không dùng `export const runtime = "nodejs"` hay `export const dynamic = "force-dynamic"` trong Route Handler khi bật `cacheComponents: true`; thay vào đó gọi `await connection()` trong handler (kèm `Cache-Control: no-store` hoặc `public, max-age=300` tùy endpoint).
  - Không gọi `new Date()` trực tiếp trong lần render khởi tạo của Client Component; phải khởi tạo trong `useEffect`.
  - Hỗ trợ cả `NEXT_PUBLIC_SUPABASE_ANON_KEY` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` trong `client.ts`, `server.ts`, `proxy.ts`, `api/keep-alive/route.ts`.

---

## 2. Hạ tầng Vercel, Singapore (`sin1`) & Keep-Alive Supabase
- **`vercel.json`:** Đặt `"regions": ["sin1"]` và cron `"0 2 */5 * *"` (5 ngày 1 lần lúc 02:00 UTC / 09:00 VN) gọi `GET /api/keep-alive`.
- **`src/app/api/keep-alive/route.ts`:** Gọi `await connection()`, trả `Cache-Control: no-store`, kiểm tra `CRON_SECRET` nếu có, truy vấn nhẹ `rooms` giữ Supabase Free không bị pause sau 7 ngày.

---

## 3. Cấu hình Safe-Area iOS & Liquid Glass (`globals.css`, `layout.tsx`, `manifest.ts`)
- **Tràn viền Dynamic Island không vệt mờ:** `viewportFit: "cover"`, `themeColor: "#dde8f8"`, `appleWebApp.statusBarStyle: "default"`, `.app-backdrop` fixed `inset: 0; height: 100dvh; z-index: -1`, chỉ áp dụng `pt-[env(safe-area-inset-top)]` và `pb-32` cho `<main>`.
- **Vật liệu Liquid Glass:** `.glass-card`, `.glass-input`, `.glass-dock` (`z-40`, 4 tab `h-13.5 rounded-[22px]`), `.liquid-glass-sheet` (`z-50 bg-slate-900/35 backdrop-blur-md`). Primary `#007AFF`, Positive `#10B981`, Pending/Debt `#F97316`, MoMo `#D82D8B`, số tiền `tabular-nums font-bold tracking-tight`.

---

## 4. Cô lập phiên đăng nhập, Realtime 2 lớp & Đa phòng
- **Singleton & Session lâu dài (`src/lib/supabase/client.ts`, `server.ts`, `proxy.ts`):** Lưu instance vào `browserClient` ở module scope; cấu hình cookie `maxAge` 1 năm (`31536000s`) cùng `persistSession: true`, `autoRefreshToken: true`; trong `src/proxy.ts` giữ nguyên phiên qua `getSession()` nếu `getUser()` gặp lỗi mạng thoáng qua (khác 401/403), và trong `RoomDataProvider` gọi `getSession()` khi quay lại app để làm mới JWT tự động — người dùng chỉ cần đăng nhập 1 lần trừ khi bấm Đăng xuất.
- **Kiến trúc Realtime 2 lớp (`src/components/room-data-provider.tsx`):**
  - **Đồng bộ JWT cho Realtime:** Trước khi tạo & `.subscribe()` channel, gọi `await supabase.auth.getSession()` và `await supabase.realtime.setAuth(session.access_token)`; trong `onAuthStateChange` cũng gọi `supabase.realtime.setAuth` mỗi khi có `session?.access_token` mới (bao gồm `TOKEN_REFRESHED`).
  - **Channel thống nhất `room-sync-${roomId}` (`{ config: { broadcast: { self: false } } }`, lưu vào `channelRef`):**
    1. **Lớp 1 — Broadcast Signal (<50ms, không bị RLS chặn):** lắng nghe `broadcast` event `room_sync` và cung cấp `notifyRoomUpdated(reason?)` qua `useRoomData()`. Mọi thao tác ghi (thêm chi `ExpenseSheet`, xóa chi, `claim`/`confirm`/`reset` split, đổi tên phòng/hồ sơ/rời phòng trong `RoomSettingsView`, vào phòng mới trong `onboarding`) đều gọi `notifyRoomUpdated(...)` ngay sau khi ghi DB thành công.
    2. **Lớp 2 — Postgres Changes:** 4 listener (`expenses` lọc `room_id`, `expense_splits` không filter, `room_members` lọc `room_id`, `rooms` `UPDATE` lọc `id`).
  - **Chống stale closure & xếp hàng refresh:** Debounce `scheduleRefresh()` 120ms gọi qua `refreshRef.current`; `refreshRoomData()` truy vấn song song `rooms`, `room_members`, `settlement_cycles` (kỳ `open`), và `expenses` + `expense_splits` (`deleted_at IS NULL`), dùng `isRefreshingRef` + `pendingRefreshRef` để không bao giờ nuốt tín hiệu refresh đến khi đang tải dở. Hỗ trợ reconnect sau 2s, `visibilitychange`/`focus`/`online`, và `PUSH_NAVIGATE` từ `public/sw.js`.
- **Chống rò rỉ cache khi đổi tài khoản trên cùng 1 tab:**
  - **Đăng xuất** (`room-settings-view.tsx`, `onboarding/page.tsx`): xóa cookie `sotro_last_room_id`, `await supabase.removeAllChannels()`, `await supabase.auth.signOut()`, `window.location.replace('/login')`.
  - **Đăng nhập / Đăng ký** (`login/page.tsx`): `window.location.replace(target)`.
  - **Key Provider theo `${roomId}:${user.id}`** (`room/[roomId]/layout.tsx`) + `onAuthStateChange` guard + `key={currentMember?.id || "no-member"}` & `useEffect` đồng bộ form Hồ sơ cá nhân (`room-settings-view.tsx`).
- **Ghi nhớ phòng gần nhất (`sotro_last_room_id`) & Multi-Room Switcher:** `RoomDataProvider` lưu cookie `sotro_last_room_id`; `src/app/page.tsx` điều hướng vào phòng gần nhất hoặc `activeRooms[0]` hoặc `/onboarding`; `room-switcher-sheet.tsx` & `/onboarding` hỗ trợ chuyển/tạo/vào nhiều phòng.

---

## 5. Luồng thanh toán ưu tiên QR, Mã BIN MoMo `971025` & Deep Link động
- **`src/lib/banks.ts`:** `VIETNAM_BANKS` gồm Ví MoMo (`bin: "971025"`, `vietqrCode: "momo"`, `isWallet: true`) và 17 ngân hàng kèm URL `logo` từ VietQR CDN; `appId: "vib-2"` cho VIB, `deeplinkSupported: false` cho `stb`/`msb` (trả 404/422 trên `dl.vietqr.io`); `resolveVietQrBin` & `getBankByBinOrCode` ánh xạ ngược `"MOMO"` → `"971025"`.
- **`src/lib/vietqr.ts`:**
  - `sanitizeTransferText`, `buildVietQrImageUrl` (`print.svg`), `buildVietQrProxyUrl`, `generateVietQRString` (EMVCo offline cho cả ngân hàng & MoMo `971025`).
  - `buildBankDeepLink`: đặt `app`, `ba=${cleanAccountNo}@${resolvedBin}`, `am`, `tn`, `bn`, và tham số `url` callback động (`typeof window !== "undefined" ? window.location.href : process.env.NEXT_PUBLIC_SITE_URL || ""`, không hardcode localhost/domain giả).
  - `buildMomoLink`: trả về `momo://` trực tiếp (tránh trang trung gian `nhantien.momo.vn` / Firebase Dynamic Links `page.momoapp.vn` không còn truyền tham số P2P trên iOS PWA, và tránh lỗi 404 từ `dl.vietqr.io?app=momo`).
  - `rasterizeProxyImageToPngBlob` + `saveQRImageFromUrl` & `saveQRCanvasAsPng`: do `img.vietqr.io` 301 sang `print.svg`, rasterize SVG sang canvas trắng 2x để luôn tạo đúng file `image/png` thật (không bao giờ trả `.svg` vốn bị iOS Photos từ chối); trên Android/Desktop tải trực tiếp file PNG qua `<a download>`, trên iOS dùng blob PNG đã preload sẵn để gọi `navigator.share({ files })` đồng bộ 0ms mở nút **"Lưu hình ảnh"** vào Thư viện Ảnh — không bao giờ tự mở `showQR` khi bấm Lưu ảnh.
- **`src/app/api/vietqr-image/route.ts`:** `await connection()`, validate chặt `bin` 6 chữ số & `accountNo`, proxy `print.png` (fallback `print.svg`), hỗ trợ `download=1` trả `Content-Disposition: attachment`, `Cache-Control: public, max-age=300`.
- **Luồng 2 bước ưu tiên QR (`src/components/payment-sheet.tsx`, `src/components/vietqr-card.tsx`):**
  - Gỡ bỏ hoàn toàn chấm xanh / nhãn "Tự điền sẵn" gây kỳ vọng sai trên danh sách ngân hàng.
  - Mặc định **ẩn ảnh mã QR** để giao diện gọn, hiển thị bảng **Thông tin chuyển khoản** kèm nút Copy từng dòng (STK/SĐT, Số tiền, Nội dung) và nút **"Xem mã QR" / "Ẩn mã QR"** khi cần xem.
  - **Bước 1 (Primary CTA):** Nút xanh `#007AFF` **"Lưu ảnh QR (đủ số tiền & nội dung)"**; khi tải về máy thành công chuyển sang **"Đã lưu ảnh QR"** và highlight nút mở app ngay bên dưới.
  - **Bước 2 (Lối tắt mở app):** Thẻ `<a href={...} rel="noopener noreferrer">` (chỉ đặt `target="_blank"` cho link `https://`, bỏ `target="_blank"` với custom scheme `momo://` để iOS PWA không chặn) **"Mở nhanh app [Tên ngân hàng]"** hoặc **"Mở ứng dụng MoMo"** (kèm ghi chú rõ MoMo không hỗ trợ điền sẵn thông tin chuyển tiền qua link web) → cuối sheet là **"Tôi đã chuyển khoản"** (`claim` + `notifyRoomUpdated` + `triggerPushNotification`).

---

## 6. Web Push Notification, Auth (`/join/[code]`) & Schema Supabase
- **Deep-Link 3 sự kiện:** Thêm chi tiêu (`ExpenseSheet` tách 2 luồng: gửi tới người nợ `amount > 0 && member_id !== paid_by && member_id !== currentMember.id`, và nếu ghi hộ `paid_by !== currentMember.id` thì gửi thông báo riêng cho `paid_by`) → `/room/[roomId]`; Báo đã trả (`claim`, gửi tới `paid_by`) → `/room/[roomId]/settle?tab=receive`; Xác nhận đã nhận (`confirm`, gửi tới `member_id` của split) → `/room/[roomId]/settle?tab=done`.
- **Bảng & RPCs:** `rooms`, `room_members` (`left_at`), `settlement_cycles`, `expenses` (`deleted_at`), `expense_splits` (`status`, `payment_method`, `paid_at`, `confirmed_at`), `expense_audit_logs`, `push_subscriptions`; RPCs `create_room_with_owner`, `join_room_by_code`, `create_expense_with_splits`, `update_split_payment_status`, `leave_room`, `get_room_push_subscriptions`, `remove_expired_push_subscription`.
