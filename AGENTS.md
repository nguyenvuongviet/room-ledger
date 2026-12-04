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
  │   ├── room.ts                       # Domain types: RoomInfo, MyRoomSummary, RoomMember, ExpenseItem, ExpenseSplit, ExpenseGroupId, PaySplitItem, UnpaidGroupByReceiver, ReceivableGroupByDebtor, PaymentMethod, PaymentUiMethod, BankInfo, YearMonth, RoomInitialData
  │   └── index.ts
  ├── lib/
  │   ├── banks.ts                      # VIETNAM_BANKS (MoMo 971025, ZaloPay 971101 + 17 ngân hàng), SENDER_BANK_APPS, isMoMoBin, isZaloPayBin, isWalletBin, resolveVietQrBin, getBankByBinOrCode
  │   ├── categories.ts                 # Single Source of Truth phân loại 4 nhóm chi tiêu: EXPENSE_GROUPS (food, supplies, utilities, other), QUICK_CATEGORY_CHIPS, getExpenseGroupById, classifyExpenseGroup
  │   ├── cookies.ts                    # LAST_ROOM_COOKIE_NAME ("sotro_last_room_id"), setLastRoomCookie, clearLastRoomCookie
  │   ├── format.ts                     # formatVND, formatCompactVND, formatDotNumber, parseDigits, formatShortDateTime, normalizeVietnameseText, formatPaymentMethod
  │   ├── push-client.ts                # Service Worker registration, VAPID push subscribe/unsubscribe, tryAutoSubscribePush, triggerPushNotification
  │   ├── settlement.ts                 # Pure functions: splitAmountEqually, computeRoomBalances, computeSettleOverview, groupUnpaidSplitsByReceiver, groupReceivablesByDebtor, groupExpensesByMonth, computeMonthlyStats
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
  │   ├── globals.css                   # Safe-area backdrop (#dde8f8) & Fintech Liquid Glass classes (.glass-card, .glass-input, .glass-dock, .liquid-glass-pill, .liquid-glass-sheet)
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
      ├── room-bottom-nav.tsx           # Liquid Glass dock 4 tab (Ocean-Indigo active pill)
      ├── room-data-provider.tsx        # Context state + optimistic updates (single & multi-debtor batch RPC) + Web Push cho claim/confirm/reset + useRoomRealtime
      ├── room-switcher-sheet.tsx       # Sheet chuyển nhanh nhiều phòng
      ├── expense/
      │   ├── expense-sheet.tsx         # Sheet ghi 1 hoặc nhiều khoản chi cùng lúc + "+ Thêm khoản nữa" + chip/nhãn nhóm từ categories.ts + Web Push gộp theo người nợ
      │   └── expense-detail-modal.tsx  # Chi tiết khoản chi, split status, audit log & xóa mềm
      ├── payment/
      │   ├── payment-sheet.tsx         # Hỗ trợ lẻ & gộp nhiều khoản (splits: PaySplitItem[]); 4 tab Ngân hàng / MoMo / ZaloPay / Tiền mặt
      │   ├── qr-info-card.tsx          # Toggle Xem/Ẩn QR + fallback QRCodeCanvas + copy từng dòng
      │   └── bank-app-grid.tsx         # Grid 12 app ngân hàng
      └── room/
          ├── room-dashboard.tsx        # Sổ chợ, balance banner, feed chi tiêu (header căn giữa dọc + Sky/Slate badges + thanh xác nhận Obsidian/icon gọn 1 dòng)
          ├── settle-view.tsx           # Chốt sổ 3 tab (?tab=pay | receive | done): gom theo đối tác, nút xác nhận Obsidian Slate + số tiền căn giữa dọc cùng cụm icon tròn `Check`/`RotateCcw`
          ├── category-detail-sheet.tsx # Liquid Glass Bottom Sheet hiển thị chi tiết từng khoản thuộc nhóm chi tiêu ở trang Thống kê
          ├── stats-view.tsx            # Biểu đồ xu hướng 6 tháng, phân bổ nhóm chi tiêu có thể bấm xem chi tiết & đóng góp thành viên
          └── settings/
              ├── room-settings-view.tsx
              ├── room-invite-card.tsx  # Đổi tên phòng, mã mời & link mời
              ├── room-members-card.tsx
              ├── profile-settings-form.tsx # Form hồ sơ keyed theo dữ liệu member + chế độ tạm vắng + Ví MoMo/ZaloPay
              ├── push-settings-card.tsx
              └── leave-room-modal.tsx
```

---

## 3. Hệ thống giao diện & Bảng màu Fintech Liquid Glass
1. **Nút hành động chính:**
   - **Obsidian / Midnight Slate CTA (Duyệt tất cả / Xác nhận đã nhận trong Sổ chợ & Chốt sổ):** `bg-slate-900 text-white hover:bg-slate-800 active:scale-[0.98] shadow-md shadow-slate-900/15 ring-1 ring-inset ring-white/15 transition-all`, kèm icon tick xanh ngọc sáng `text-emerald-400`. Thanh tóm tắt `"N người chờ duyệt"` dùng nền kem hổ phách đồng nhất `bg-amber-50/75 ring-1 ring-amber-200/70`.
   - **Primary Ocean-Indigo CTA (Thanh toán / Thêm mới / Tab active):** `bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25 ring-1 ring-inset ring-white/25 hover:brightness-105 active:scale-[0.98] transition-all`.
2. **Số tiền & Bảng màu Sky + Slate cho nhãn phụ (`tabular-nums`):**
   - Tiền dương / sắp thu (`+`): `text-teal-600 font-bold tabular-nums`; tiền nợ / cần trả: `text-rose-600 font-bold tabular-nums`; tổng khoản chi: `text-slate-900 font-bold tabular-nums`.
   - Tên người dùng hiện tại (`(Bạn)`): `text-sky-600 font-semibold`; tiến độ chưa đủ (`Đã trả 1/4`): `bg-sky-500/10 text-sky-700 ring-1 ring-sky-500/20`; hoàn tất (`Đã xong`): `bg-emerald-500/10 text-emerald-700 ring-1 ring-emerald-500/20`.
   - Nhãn chia thành viên (`Chia đều N người`): `bg-slate-100/90 text-slate-600 ring-1 ring-slate-200/80`; nhãn đếm số khoản (`N khoản`): `bg-slate-900/[0.06] text-slate-700 ring-1 ring-slate-900/10`.
   - `claimed`: `bg-amber-500/12 text-amber-700 ring-1 ring-amber-500/20` kèm chấm tròn cam `h-1.5 w-1.5 rounded-full bg-amber-500`; `unpaid`: `bg-slate-500/10 text-slate-600 ring-1 ring-slate-400/20`.
3. **Tinted Glass Icon Buttons & Căn giữa số tiền theo chiều dọc:**
   - Tại tab `Chờ thu` (`settle-view.tsx`): đầu thẻ đối tác và từng dòng khoản chi dùng `flex items-center justify-between gap-3`; bên trái chỉ chứa tiêu đề + pill phương thức, bên phải đặt số tiền `+...đ` căn giữa thẳng trục ngang cạnh 2 nút icon tròn `h-9 w-9` (`Check` emerald cho `confirm`, `RotateCcw` rose cho `reset` trên `claimed`).
   - Tại thẻ chi tiêu (`room-dashboard.tsx`): phần đầu thẻ dùng `items-center` để tổng tiền cân đối dọc với khối thông tin bên trái; phía dưới luôn chỉ render **1 thanh thao tác gọn** (`claimedSplits.length === 1` → 1 dòng + 2 icon `h-8 w-8`; `claimedSplits.length >= 2` → 1 thanh tóm tắt `bg-amber-50/75` + nút pill Obsidian `"Duyệt tất cả"`, chạm để mở/thu gọn từng người).

---

## 4. Cơ chế cốt lõi BẤT KHẢ XÂM PHẠM
1. **Realtime 2 lớp (`src/hooks/use-room-realtime.ts`):**
   - Trước khi subscribe luôn gọi `await supabase.auth.getSession()` và `await supabase.realtime.setAuth(session.access_token)`; đồng thời đồng bộ lại trong `onAuthStateChange` và khi app quay lại foreground (`visibilitychange`/`focus`/`online`).
   - Channel thống nhất `room-sync-${roomId}` (`{ config: { broadcast: { self: false } } }`): Lớp 1 `broadcast` event `room_sync` (<50ms) + Lớp 2 `postgres_changes` cho `expenses`, `expense_splits` (**không** gắn filter `room_id=eq...`), `room_members`, `rooms` (`UPDATE`).
2. **Cô lập phiên đăng nhập & Cache:**
   - `<RoomDataProvider key={`${roomId}:${user.id}`} currentUserId={user.id}>` + `onAuthStateChange` kiểm tra lệch `user.id` → reload.
   - Đăng nhập / Đăng ký / Đăng xuất luôn dùng `window.location.replace(...)`; khi Đăng xuất gọi `clearLastRoomCookie()`, `removeAllChannels()`, `signOut()`.
   - `src/proxy.ts` luôn sao chép `supabaseResponse.cookies` sang mọi `NextResponse.redirect(...)` (tránh mất refresh token vừa xoay vòng khi redirect khỏi `/login`), bỏ qua fallback `getSession()` với lỗi token chết (`400/401/403`, `refresh_token_not_found`), và hết hạn toàn bộ cookie `sb-*` (`Max-Age=0`) ngay khi phiên không còn hợp lệ.
3. **Phân loại nhóm chi tiêu chuẩn hóa, Nhập nhiều khoản & Xem chi tiết nhóm (`src/lib/categories.ts`, `src/components/expense/expense-sheet.tsx`, `src/components/room/stats-view.tsx`, `src/components/room/category-detail-sheet.tsx`):**
   - `src/lib/categories.ts` là Single Source of Truth định nghĩa 4 nhóm (`food`, `supplies`, `utilities`, `other`), 9 chip `QUICK_CATEGORY_CHIPS`, và hàm `classifyExpenseGroup({ title, category, receipt_url })` sắp xếp từ khóa dài xuống ngắn + biên từ cho từ ngắn.
   - Không sửa schema Database `expenses`: `createExpenseWithSplits` lưu nhóm chi tiêu đã chọn (`category:<groupId>`) qua `p_receipt_url`; dữ liệu cũ (`receipt_url = null`) tự động phân loại qua từ khóa tiêu đề.
   - `ExpenseSheet` hỗ trợ mặc định 1 dòng nhập nhanh hoặc bấm **"+ Thêm khoản nữa"** để nhập nhiều món liên tiếp; khi lưu nhiều món chỉ gọi `refreshRoomData()` & `notifyRoomUpdated('expense_created')` **1 lần** và cộng dồn tổng nợ gửi **1 Web Push duy nhất** cho từng người phải trả (`/room/[roomId]/settle?tab=pay`).
   - Tại `StatsView`, bấm vào bất kỳ hàng nhóm nào trong thẻ *"Phân bổ theo nhóm chi tiêu"* sẽ mở `CategoryDetailSheet` liệt kê toàn bộ khoản chi thuộc nhóm đó (hoặc trạng thái trống khi `0đ`).
4. **VietQR, Ví MoMo & Ví ZaloPay (`src/lib/banks.ts`, `src/lib/vietqr.ts`, `src/components/payment/`):**
   - **MoMo BIN `971025`** & **ZaloPay BIN `971101`** (cùng tương thích ngược `'MOMO'` / `'ZALOPAY'`): cả hai ví đều có BIN Napas chính thức, hỗ trợ tạo ảnh VietQR từ `img.vietqr.io` + fallback EMVCo `QRCodeCanvas` ở vai trò tài khoản nhận tiền.
   - `buildMomoLink()` trả `momo://` và `buildZaloPayLink()` trả `zalopay://` (do `dl.vietqr.io` trả HTTP 404 với hai ví này trên mobile UA).
   - Ràng buộc DB `expense_splits.payment_method CHECK (payment_method IN ('bank', 'momo', 'cash'))`: khi thanh toán qua tab `zalopay`, app lưu `'bank'` xuống DB và hiển thị `'ZaloPay'` trong Push notification ngay lúc gửi.
5. **Thanh toán gộp, Duyệt nhanh theo người & Web Push (`src/lib/settlement.ts`, `src/components/room-data-provider.tsx`, `src/components/room/settle-view.tsx`, `src/components/room/room-dashboard.tsx`, `supabase/schema.sql`):**
   - RPC `update_split_payment_status` cho phép chính người ứng tiền (`v_actor_member_id = v_split.paid_by`) gọi `action = 'confirm'` trực tiếp từ cả `'unpaid'` lẫn `'claimed'` sang `'confirmed'`.
   - `optimisticBatchUpdateSplitStatus` hỗ trợ duyệt gộp theo 1 đối tác (ở `SettleView`) hoặc duyệt gộp nhiều đối tác trên cùng 1 khoản chi (nút `"Duyệt tất cả"` ở `RoomDashboard`), tự nhóm thông báo theo `member_id` để mỗi người chỉ nhận 1 Web Push, chỉ gọi `refreshRoomData()` **1 lần** và `notifyRoomUpdated(...)` **1 lần**.
6. **Hạ tầng Vercel & Safe-Area iOS:**
   - `vercel.json` đặt `regions: ["sin1"]` + cron `GET /api/keep-alive` (`0 2 */5 * *`).
   - `globals.css` giữ `.app-backdrop` fixed `inset: 0; height: 100dvh; z-index: -1` và `viewportFit: "cover"` trong `src/app/layout.tsx`.

---

## 5. Hướng dẫn mở rộng tính năng mới theo kiến trúc chuẩn
- **Thêm trường dữ liệu / nhóm chi tiêu mới:**
  1. Cập nhật interface/type trong `src/types/room.ts` (re-export tự động qua `src/types/index.ts`) và bổ sung nhóm/từ khóa trong `src/lib/categories.ts`.
  2. Thêm/cập nhật query hoặc RPC trong `src/lib/supabase/room-service.ts` (giữ Server Component `layout.tsx` và `RoomDataProvider` gọi chung 1 nguồn service).
- **Thêm nghiệp vụ tính toán (VD: bộ lọc kỳ, thống kê, quy tắc chia):**
  - Viết pure function trong `src/lib/settlement.ts`, `src/lib/categories.ts` hoặc `src/lib/format.ts` (không phụ thuộc React/DOM), sau đó gọi qua `useMemo` trong component.
- **Thêm UI / modal / tab mới:**
  - Đặt subcomponent theo domain (`src/components/expense/`, `src/components/payment/`, `src/components/room/`, `src/components/room/settings/`).
  - Nếu cần timer, clipboard, subscription, hoặc đọc giá trị client-only (`Date`, `localStorage`), dùng/tạo hook trong `src/hooks/` và dọn tài nguyên ở cleanup `useEffect`; tránh `setState` đồng bộ trong `useEffect` để giữ `npm run lint` sạch 0 error.
- **Sau khi hoàn tất thay đổi:** Chạy `npx next typegen && npx tsc --noEmit && npm run lint && npm run build`, đảm bảo mọi kiểm tra pass với exit code 0 rồi cập nhật lại `AGENTS.md`.
