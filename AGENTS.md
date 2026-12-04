<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Sổ trọ (`room-ledger`) — Project & Agent Specification

> **QUY TẮC BẮT BUỘC CHO MỌI PHIÊN LÀM VIỆC SAU:**
> 1. Trước khi sửa code, PHẢI đọc duy nhất file `AGENTS.md` ở thư mục gốc dự án (không tạo thêm `AGENT.md`).
> 2. Sau khi hoàn thành thay đổi và kiểm tra `npx tsc --noEmit` + `npm run build` thành công, BẮT BUỘC viết đè (overwrite) toàn bộ file `AGENTS.md` để phản ánh đúng trạng thái mới nhất của dự án.

---

## 1. Tổng quan & Quy chuẩn kỹ thuật Next.js 16
- **Sản phẩm:** PWA quản lý chi tiêu phòng trọ **"Sổ trọ"** (Mobile-First, khung tối đa `max-w-md mx-auto`, toàn bộ UI tiếng Việt).
- **Stack:** Next.js 16 (`16.4.6`, App Router, Turbopack, `cacheComponents: true`), React 19 (kèm React Compiler / ESLint rules `react-hooks/set-state-in-effect` & `preserve-manual-memoization`), TypeScript, Tailwind CSS v4, `@supabase/ssr`, `lucide-react`, `qrcode.react`, `web-push` (v4 named exports).
- **Next.js 16 + `cacheComponents: true` Rules:**
  - Dùng `src/proxy.ts` (`export async function proxy(...)`) thay cho `middleware.ts`; matcher loại trừ `api/`, `sw.js`, `manifest.webmanifest`, static assets và bỏ qua prefetch requests.
  - Vì `next.config.ts` bật `cacheComponents: true` (không cho phép `export const dynamic = "force-dynamic"`), mọi Server Component đọc `cookies()` / Supabase đều gọi `await connection()` từ `next/server`, bọc trong `<Suspense>`, và đặt `export const instant = false;` (`src/app/page.tsx`, `src/app/room/[roomId]/layout.tsx`).
  - Route Handler động (`/api/keep-alive`, `/api/vietqr-image`, `/api/push/send`) đều gọi `await connection()` trong handler (không dùng `export const runtime` hay `export const dynamic`).
  - **Không** gọi `new Date()`, đọc `window.localStorage`, hay gọi `setState` đồng bộ trong `useEffect` cho giá trị khởi tạo phụ thuộc client/SSR; dùng hook `useIsClient()` (`useSyncExternalStore`) hoặc component wrapper truyền `key` để reset state sạch khi mở modal/đổi member.
  - Hỗ trợ cả `NEXT_PUBLIC_SUPABASE_ANON_KEY` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` trong `src/lib/supabase/{client,server}.ts`, `src/proxy.ts`, `src/app/api/keep-alive/route.ts`.

---

## 2. Kiến trúc thư mục phân lớp (`src/`, `public/`, `vercel.json`)

```text
vercel.json                             # Vercel Singapore (sin1) + cron /api/keep-alive (0 2 */5 * *)
public/
  ├── sw.js                             # Web Push listener + notificationclick (POST_MESSAGE PUSH_NAVIGATE)
  ├── icon-192.png, icon-512.png
  └── apple-touch-icon.png
src/
  ├── proxy.ts                          # Auth guard, 1-year session cookie tolerance, exclude /api/* & assets
  ├── types/
  │   ├── room.ts                       # Domain types: RoomInfo, MyRoomSummary, RoomMember, ExpenseItem, ExpenseSplit, PaySplitItem, UnpaidGroupByReceiver, ClaimedGroupByPayer, PaymentMethod, PaymentUiMethod, BankInfo, YearMonth, RoomInitialData
  │   └── index.ts
  ├── lib/
  │   ├── banks.ts                      # VIETNAM_BANKS (MoMo 971025, ZaloPay 971101 + 17 ngân hàng), SENDER_BANK_APPS, isMoMoBin, isZaloPayBin, isWalletBin, resolveVietQrBin, getBankByBinOrCode
  │   ├── cookies.ts                    # LAST_ROOM_COOKIE_NAME ("sotro_last_room_id"), setLastRoomCookie, clearLastRoomCookie
  │   ├── format.ts                     # formatVND, formatCompactVND, formatDotNumber, parseDigits, formatShortDateTime, formatPaymentMethod
  │   ├── push-client.ts                # Service Worker registration, VAPID push subscribe/unsubscribe, tryAutoSubscribePush, triggerPushNotification
  │   ├── settlement.ts                 # Pure functions: splitAmountEqually, computeRoomBalances, computeSettleOverview, groupUnpaidSplitsByReceiver, groupClaimedSplitsByPayer, classifyExpense, groupExpensesByMonth, computeMonthlyStats
  │   ├── vietqr.ts                     # sanitizeTransferText, CRC16, generateVietQRString, buildVietQrImageUrl, buildVietQrProxyUrl, buildBankDeepLink, buildMomoLink, buildZaloPayLink, rasterizeProxyImageToPngBlob, saveQRImageFromUrl
  │   └── supabase/
  │       ├── client.ts                 # Browser singleton client (persistSession + autoRefreshToken + cookie 1 năm)
  │       ├── server.ts                 # Server cookies() Supabase client
  │       └── room-service.ts           # Tập trung query/RPC Supabase: fetchRoomSnapshot, fetchMyActiveRooms, createExpenseWithSplits, updateSplitPaymentStatus, softDeleteExpenseRecord, fetchExpenseAuditLogs, updateRoomName, updateMemberProfile, leaveRoomById, signOutAndRedirect
  ├── hooks/
  │   ├── index.ts
  │   ├── use-copy-feedback.ts          # Copy state feedback kèm dọn timer khi unmount
  │   ├── use-is-client.ts              # SSR-safe client hydration hook (useSyncExternalStore)
  │   ├── use-push-notifications.ts     # Trạng thái quyền Web Push, iOS A2HS notice, bật/tắt & test push
  │   └── use-room-realtime.ts          # Channel 2 lớp room-sync-${roomId}, setAuth, reconnect, visibility sync, SW PUSH_NAVIGATE
  ├── app/
  │   ├── globals.css                   # Safe-area backdrop (#dde8f8) & Liquid Glass classes (.glass-card, .glass-input, .glass-dock, .liquid-glass-pill, .liquid-glass-sheet)
  │   ├── layout.tsx, manifest.ts
  │   ├── page.tsx                      # Điều hướng sotro_last_room_id / activeRooms[0] / /onboarding
  │   ├── login/page.tsx                # Đăng nhập / Đăng ký (hard reload window.location.replace)
  │   ├── onboarding/page.tsx           # Tạo phòng / Nhập mã 6 ký tự (hỗ trợ STK / SĐT MoMo, ZaloPay)
  │   ├── join/[code]/page.tsx          # Join / tái kích hoạt qua invite_code
  │   ├── api/
  │   │   ├── keep-alive/route.ts       # Cron ping Supabase tránh pause (CRON_SECRET)
  │   │   ├── push/send/route.ts        # Gửi Web Push qua web-push (validate input, dọn subscription 404/410)
  │   │   └── vietqr-image/route.ts     # Proxy ảnh VietQR CORS-safe + ?download=1
  │   └── room/[roomId]/
  │       ├── layout.tsx                # Server fetch song song via room-service + <RoomDataProvider key={`${roomId}:${user.id}`}>
  │       ├── loading.tsx
  │       ├── page.tsx                  # -> RoomDashboard
  │       ├── settle/page.tsx           # -> SettleView
  │       ├── stats/page.tsx            # -> StatsView
  │       └── settings/page.tsx         # -> RoomSettingsView
  └── components/
      ├── bank-picker.tsx               # Sheet tìm & chọn ngân hàng / Ví MoMo / Ví ZaloPay
      ├── room-bottom-nav.tsx           # Liquid Glass dock 4 tab
      ├── room-data-provider.tsx        # Context state + optimistic updates (single & batch RPC) + useRoomRealtime
      ├── room-switcher-sheet.tsx       # Sheet chuyển nhanh nhiều phòng
      ├── expense/
      │   ├── expense-sheet.tsx         # Sheet ghi chi tiêu 3 giây + 2 luồng Web Push (người nợ & ghi hộ)
      │   └── expense-detail-modal.tsx  # Chi tiết khoản chi, split status, audit log & xóa mềm
      ├── payment/
      │   ├── payment-sheet.tsx         # Hỗ trợ lẻ & gộp nhiều khoản (splits: PaySplitItem[]); 4 tab Ngân hàng / MoMo / ZaloPay / Tiền mặt
      │   ├── qr-info-card.tsx          # Toggle Xem/Ẩn QR + fallback QRCodeCanvas + copy từng dòng
      │   └── bank-app-grid.tsx         # Grid 12 app ngân hàng
      └── room/
          ├── room-dashboard.tsx        # Sổ chợ, balance banner, feed chi tiêu & quick pay/confirm
          ├── settle-view.tsx           # Chốt sổ 3 tab (?tab=pay | receive | done): gom theo đối tác, chọn linh hoạt & Thanh toán gộp / Xác nhận tất cả
          ├── stats-view.tsx            # Biểu đồ xu hướng 6 tháng, nhóm chi tiêu & đóng góp thành viên
          └── settings/
              ├── room-settings-view.tsx
              ├── room-invite-card.tsx  # Đổi tên phòng, mã mời & link mời
              ├── room-members-card.tsx
              ├── profile-settings-form.tsx # Form hồ sơ keyed theo dữ liệu member + chế độ tạm vắng + Ví MoMo/ZaloPay
              ├── push-settings-card.tsx
              └── leave-room-modal.tsx
```

---

## 3. Cơ chế cốt lõi BẤT KHẢ XÂM PHẠM
1. **Realtime 2 lớp (`src/hooks/use-room-realtime.ts`):**
   - Trước khi subscribe luôn gọi `await supabase.auth.getSession()` và `await supabase.realtime.setAuth(session.access_token)`; đồng thời đồng bộ lại trong `onAuthStateChange` và khi app quay lại foreground (`visibilitychange`/`focus`/`online`).
   - Channel thống nhất `room-sync-${roomId}` (`{ config: { broadcast: { self: false } } }`): Lớp 1 `broadcast` event `room_sync` (<50ms) + Lớp 2 `postgres_changes` cho `expenses`, `expense_splits` (**không** gắn filter `room_id=eq...`), `room_members`, `rooms` (`UPDATE`).
2. **Cô lập phiên đăng nhập & Cache:**
   - `<RoomDataProvider key={`${roomId}:${user.id}`} currentUserId={user.id}>` + `onAuthStateChange` kiểm tra lệch `user.id` → reload.
   - Đăng nhập / Đăng ký / Đăng xuất luôn dùng `window.location.replace(...)`; khi Đăng xuất gọi `clearLastRoomCookie()`, `removeAllChannels()`, `signOut()`.
   - `src/proxy.ts` luôn sao chép `supabaseResponse.cookies` sang mọi `NextResponse.redirect(...)` (tránh mất refresh token vừa xoay vòng khi redirect khỏi `/login`), bỏ qua fallback `getSession()` với lỗi token chết (`400/401/403`, `refresh_token_not_found`), và hết hạn toàn bộ cookie `sb-*` (`Max-Age=0`) ngay khi phiên không còn hợp lệ.
3. **VietQR, Ví MoMo & Ví ZaloPay (`src/lib/banks.ts`, `src/lib/vietqr.ts`, `src/components/payment/`):**
   - **MoMo BIN `971025`** & **ZaloPay BIN `971101`** (cùng tương thích ngược `'MOMO'` / `'ZALOPAY'`): cả hai ví đều có BIN Napas chính thức, hỗ trợ tạo ảnh VietQR từ `img.vietqr.io` + fallback EMVCo `QRCodeCanvas` ở vai trò tài khoản nhận tiền.
   - Với `dl.vietqr.io`: không hỗ trợ `app=momo` hay `app=zalopay` (trả HTTP 404 trên mobile UA), nên `buildMomoLink()` trả `momo://` và `buildZaloPayLink()` trả `zalopay://` (dùng `<a rel="noopener noreferrer">`, chỉ đặt `target="_blank"` với `http(s)://`, không `await` trước khi bấm mở app).
   - Lưu ý DB Constraint: `expense_splits.payment_method` trong `supabase/schema.sql` có `CHECK (payment_method IN ('bank', 'momo', 'cash'))`; khi thanh toán qua tab UI `zalopay`, app ghi nhận phương thức DB là `'bank'` và hiển thị `'ZaloPay'` trong Push notification ngay lúc gửi.
4. **Thanh toán gộp & Xác nhận gộp (`src/lib/settlement.ts`, `src/components/room-data-provider.tsx`, `src/components/room/settle-view.tsx`, `src/components/payment/payment-sheet.tsx`):**
   - `groupUnpaidSplitsByReceiver()` và `groupClaimedSplitsByPayer()` gom khoản theo từng đối tác; ở tab `Cần trả` nếu nợ ≥2 khoản cùng người nhận cho phép tích chọn linh hoạt & **"Thanh toán gộp"**, còn ở tab `Chờ thu` nếu đối tác đã báo chuyển ≥2 khoản cho phép **"Xác nhận tất cả"** hoặc duyệt/từ chối (`reset`) từng dòng.
   - `optimisticBatchUpdateSplitStatus` gọi song song `update_split_payment_status` bằng `Promise.allSettled`, cập nhật optimistic một lượt, chỉ gọi `refreshRoomData()` **1 lần**, `notifyRoomUpdated('split_batch_claimed' | 'split_batch_confirmed')` **1 lần**, và gửi **1 Web Push gộp duy nhất**.
5. **Web Push Notification:**
   - `ExpenseSheet` tách Push tới người nợ (`amount > 0 && member_id !== paidBy && member_id !== currentMemberId`) và người ứng hộ (`paidBy !== currentMemberId`).
   - Deep-link tới `/room/[roomId]`, `/room/[roomId]/settle?tab=receive`, `/room/[roomId]/settle?tab=done`, đồng bộ với `PUSH_NAVIGATE` trong `public/sw.js`.
6. **Hạ tầng Vercel & Safe-Area iOS:**
   - `vercel.json` đặt `regions: ["sin1"]` + cron `GET /api/keep-alive` (`0 2 */5 * *`).
   - `globals.css` giữ `.app-backdrop` fixed `inset: 0; height: 100dvh; z-index: -1` và `viewportFit: "cover"` trong `src/app/layout.tsx` để tràn nền dưới Dynamic Island.

---

## 4. Hướng dẫn mở rộng tính năng mới theo kiến trúc chuẩn
- **Thêm trường dữ liệu / entity mới (VD: danh mục, ảnh hóa đơn, chi định kỳ):**
  1. Cập nhật interface/type trong `src/types/room.ts` (re-export tự động qua `src/types/index.ts`).
  2. Thêm/cập nhật query hoặc RPC trong `src/lib/supabase/room-service.ts` (giữ Server Component `layout.tsx` và `RoomDataProvider` gọi chung 1 nguồn service).
- **Thêm nghiệp vụ tính toán (VD: bộ lọc kỳ, thống kê, quy tắc chia):**
  - Viết pure function trong `src/lib/settlement.ts` hoặc `src/lib/format.ts` (không phụ thuộc React/DOM), sau đó gọi qua `useMemo` trong component.
- **Thêm UI / modal / tab mới:**
  - Đặt subcomponent theo domain (`src/components/expense/`, `src/components/payment/`, `src/components/room/`, `src/components/room/settings/`).
  - Nếu cần timer, clipboard, subscription, hoặc đọc giá trị client-only (`Date`, `localStorage`), dùng/tạo hook trong `src/hooks/` và dọn tài nguyên ở cleanup `useEffect`; tránh `setState` đồng bộ trong `useEffect` để giữ `npm run lint` sạch 0 error.
- **Sau khi hoàn tất thay đổi:** Chạy `npx next typegen && npx tsc --noEmit && npm run lint && npm run build`, đảm bảo mọi kiểm tra pass với exit code 0 rồi cập nhật lại `AGENTS.md`.
