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
- **Stack:** Next.js 16 (`16.4.6`, App Router, Turbopack, `cacheComponents: true`), React 19 (kèm React Compiler / ESLint rules `react-hooks/set-state-in-effect`, `react-hooks/purity` & `preserve-manual-memoization`), TypeScript, Tailwind CSS v4, `@supabase/ssr`, `lucide-react`, `qrcode.react`, `web-push` (v4 named exports).
- **Next.js 16 + `cacheComponents: true` Rules:**
  - Dùng `src/proxy.ts` (`export async function proxy(...)`) thay cho `middleware.ts`; matcher loại trừ `api/`, `sw.js`, `manifest.webmanifest`, static assets và bỏ qua prefetch requests.
  - Vì `next.config.ts` bật `cacheComponents: true` (không cho phép `export const dynamic = "force-dynamic"`), mọi Server Component đọc `cookies()` / Supabase đều gọi `await connection()` từ `next/server`, bọc trong `<Suspense>`, và đặt `export const instant = false;` (`src/app/page.tsx`, `src/app/room/[roomId]/layout.tsx`).
  - Route Handler động (`/api/keep-alive`, `/api/vietqr-image`, `/api/push/send`) đều gọi `await connection()` trong handler (không dùng `export const runtime` hay `export const dynamic`).
  - **Không** gọi `new Date()` / `Date.now()` trong render / `useRef` initializer, đọc `window.localStorage`, hay gọi `setState` đồng bộ trong `useEffect` cho giá trị khởi tạo phụ thuộc client/SSR; dùng hook `useIsClient()` (`useSyncExternalStore`) hoặc reset state phân trang theo key dẫn xuất `{ resetKey, count }`.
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
  │   ├── room.ts                       # Domain types: RoomInfo, MyRoomSummary, RoomMember, SettlementCycle, CyclePendingSummary, ExpenseItem, ExpenseSplit, ExpenseGroupId, PaySplitItem, UnpaidGroupByReceiver, ReceivableGroupByDebtor, PaymentMethod, PaymentUiMethod, BankInfo, YearMonth, RoomInitialData
  │   └── index.ts
  ├── lib/
  │   ├── banks.ts                      # VIETNAM_BANKS (MoMo 971025, ZaloPay 971101 + 17 ngân hàng), SENDER_BANK_APPS, isMoMoBin, isZaloPayBin, isWalletBin, resolveVietQrBin, getBankByBinOrCode
  │   ├── categories.ts                 # Single Source of Truth phân loại 4 nhóm chi tiêu: EXPENSE_GROUPS (food, supplies, utilities, other), QUICK_CATEGORY_CHIPS, getExpenseGroupById, classifyExpenseGroup
  │   ├── cookies.ts                    # LAST_ROOM_COOKIE_NAME ("sotro_last_room_id"), setLastRoomCookie, clearLastRoomCookie
  │   ├── format.ts                     # formatVND, formatCompactVND, formatDotNumber, parseDigits, formatShortDateTime, normalizeVietnameseText, formatPaymentMethod
  │   ├── push-client.ts                # Service Worker registration, VAPID push subscribe/unsubscribe, tryAutoSubscribePush, triggerPushNotification
  │   ├── settlement.ts                 # Pure functions: splitAmountEqually, computeRoomBalances, computeSettleOverview, groupUnpaidSplitsByReceiver, groupReceivablesByDebtor, groupExpensesByMonth, computeMonthlyStats
  │   ├── vietnam-time.ts               # Helpers múi giờ Việt Nam (UTC+7): getVietnamDateParts, getVietnamYearMonth, formatMonthLabelPadded, formatCycleStorageName, parseCycleYearMonth, compareYearMonth
  │   ├── vietqr.ts                     # sanitizeTransferText, CRC16, generateVietQRString, buildVietQrImageUrl, buildVietQrProxyUrl, buildBankDeepLink, buildMomoLink, buildZaloPayLink, rasterizeProxyImageToPngBlob, saveQRImageFromUrl
  │   └── supabase/
  │       ├── client.ts                 # Browser singleton client (persistSession + autoRefreshToken + cookie 1 năm)
  │       ├── server.ts                 # Server cookies() Supabase client
  │       └── room-service.ts           # Tập trung query/RPC Supabase: ensureCurrentMonthCycle, fetchExpensesForCycle, fetchRoomSnapshot, fetchMyActiveRooms, createExpenseWithSplits, updateSplitPaymentStatus, softDeleteExpenseRecord, fetchExpenseAuditLogs, updateRoomName, updateMemberProfile, leaveRoomById, signOutAndRedirect
  ├── hooks/
  │   ├── index.ts
  │   ├── use-copy-feedback.ts          # Copy state feedback kèm dọn timer khi unmount
  │   ├── use-is-client.ts              # SSR-safe client hydration hook (useSyncExternalStore)
  │   ├── use-push-notifications.ts     # Trạng thái quyền Web Push, iOS A2HS notice, bật/tắt & test push
  │   └── use-room-realtime.ts          # Channel 2 lớp room-sync-${roomId}, setAuth, reconnect, visibility sync, SW PUSH_NAVIGATE
  ├── app/
  │   ├── globals.css                   # Safe-area backdrop (#dde8f8), .no-scrollbar & Fintech Liquid Glass classes (.glass-card, .glass-input, .glass-dock, .liquid-glass-pill, .liquid-glass-sheet)
  │   ├── layout.tsx, manifest.ts
  │   ├── page.tsx                      # Điều hướng sotro_last_room_id / activeRooms[0] / /onboarding
  │   ├── login/page.tsx                # Đăng nhập / Đăng ký (hard reload window.location.replace)
  │   ├── onboarding/page.tsx           # Tạo phòng (dùng MonthPicker 1 chạm) / Nhập mã 6 ký tự (hỗ trợ STK / SĐT MoMo, ZaloPay)
  │   ├── join/[code]/page.tsx          # Join / tái kích hoạt qua invite_code
  │   ├── api/
  │   │   ├── keep-alive/route.ts       # Cron ping Supabase tránh pause (CRON_SECRET)
  │   │   ├── push/send/route.ts        # Gửi Web Push qua web-push (validate input, dọn subscription 404/410)
  │   │   └── vietqr-image/route.ts     # Proxy ảnh VietQR CORS-safe + ?download=1
  │   └── room/[roomId]/
  │       ├── layout.tsx                # Server fetch song song via room-service (gồm auto-rollover kỳ VN) + <RoomDataProvider key={`${roomId}:${user.id}`}>
  │       ├── loading.tsx
  │       ├── page.tsx                  # -> RoomDashboard
  │       ├── settle/page.tsx           # -> SettleView
  │       ├── stats/page.tsx            # -> StatsView
  │       └── settings/page.tsx         # -> RoomSettingsView
  └── components/
      ├── ui/
      │   └── month-picker.tsx          # Component MonthPicker 1 chạm (trigger button Tháng MM/YYYY + popover chọn năm & lưới 3x4 Thg 1..12, không cho nhập tay)
      ├── bank-picker.tsx               # Sheet tìm & chọn ngân hàng / Ví MoMo / Ví ZaloPay
      ├── room-bottom-nav.tsx           # Liquid Glass dock 4 tab (Ocean-Indigo active pill)
      ├── room-data-provider.tsx        # Context state + quản lý selectedCycleId / selectCycle / pastCyclesWithMyPending + optimistic updates + Web Push + useRoomRealtime
      ├── room-switcher-sheet.tsx       # Sheet chuyển nhanh nhiều phòng
      ├── expense/
      │   ├── expense-sheet.tsx         # Sheet ghi 1 hoặc nhiều khoản chi + cảnh báo khi đang xem kỳ cũ + "+ Thêm khoản nữa" + chip/nhãn nhóm từ categories.ts + Web Push gộp theo người nợ
      │   └── expense-detail-modal.tsx  # Chi tiết khoản chi, split status, audit log & xóa mềm (chỉ cho xóa ở kỳ hiện tại đang mở)
      ├── payment/
      │   ├── payment-sheet.tsx         # Hỗ trợ lẻ & gộp nhiều khoản (splits: PaySplitItem[]); 4 tab Ngân hàng / MoMo / ZaloPay / Tiền mặt
      │   ├── qr-info-card.tsx          # Toggle Xem/Ẩn QR + fallback QRCodeCanvas + copy từng dòng
      │   └── bank-app-grid.tsx         # Grid 12 app ngân hàng
      └── room/
          ├── cycle-switcher-sheet.tsx  # Bottom Sheet danh sách tất cả settlement_cycles (mới nhất lên đầu, badge "Hiện tại", chấm cam kỳ cũ còn nợ chưa chốt)
          ├── room-dashboard.tsx        # Sổ chợ: nút chuyển kỳ tháng ở header, banner khi xem kỳ cũ, balance banner, tìm kiếm & lọc nhanh 4 nhóm + phân trang "Xem thêm" (15 khoản/lượt)
          ├── settle-view.tsx           # Chốt sổ 3 tab: nút chuyển kỳ tháng, nhắc nợ tồn kỳ trước, thu gọn >5 khoản/đối tác, tìm kiếm & phân trang "Đã xong" (15/lượt)
          ├── category-detail-sheet.tsx # Liquid Glass Bottom Sheet chi tiết từng khoản thuộc nhóm chi tiêu (phân trang "Xem thêm" 15 khoản/lượt)
          ├── stats-view.tsx            # Thống kê đồng bộ theo kỳ đang chọn: pill chuyển kỳ tháng, xu hướng 6 tháng, phân bổ nhóm chi tiêu & đóng góp thành viên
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
   - **Obsidian / Midnight Slate CTA (Duyệt tất cả / Xác nhận đã nhận / Tháng đang chọn trong MonthPicker & CycleSwitcher):** `bg-slate-900 text-white hover:bg-slate-800 active:scale-[0.98] shadow-md shadow-slate-900/15 ring-1 ring-inset ring-white/15 transition-all`, kèm icon tick xanh ngọc sáng `text-emerald-400`. Thanh tóm tắt `"N người chờ duyệt"` dùng nền kem hổ phách đồng nhất `bg-amber-50/75 ring-1 ring-amber-200/70`.
   - **Primary Ocean-Indigo CTA (Thanh toán / Thêm mới / Tab active):** `bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25 ring-1 ring-inset ring-white/25 hover:brightness-105 active:scale-[0.98] transition-all`.
2. **Số tiền & Bảng màu Sky + Slate cho nhãn phụ (`tabular-nums`):**
   - Tiền dương / sắp thu (`+`): `text-teal-600 font-bold tabular-nums`; tiền nợ / cần trả: `text-rose-600 font-bold tabular-nums`; tổng khoản chi: `text-slate-900 font-bold tabular-nums`.
   - Tên người dùng hiện tại (`(Bạn)`): `text-sky-600 font-semibold`; tiến độ chưa đủ (`Đã trả 1/4`): `bg-sky-500/10 text-sky-700 ring-1 ring-sky-500/20`; hoàn tất (`Đã xong`): `bg-emerald-500/10 text-emerald-700 ring-1 ring-emerald-500/20`.
   - Nhãn chia thành viên (`Chia đều N người`): `bg-slate-100/90 text-slate-600 ring-1 ring-slate-200/80`; nhãn đếm số khoản (`N khoản`): `bg-slate-900/6 text-slate-700 ring-1 ring-slate-900/10`.
   - `claimed`: `bg-amber-500/12 text-amber-700 ring-1 ring-amber-500/20` kèm chấm tròn cam `h-1.5 w-1.5 rounded-full bg-amber-500`; `unpaid`: `bg-slate-500/10 text-slate-600 ring-1 ring-slate-400/20`.
3. **Tinted Glass Icon Buttons & Căn giữa số tiền theo chiều dọc:**
   - Tại tab `Chờ thu` (`settle-view.tsx`): đầu thẻ đối tác và từng dòng khoản chi dùng `flex items-center justify-between gap-3`; bên trái chỉ chứa tiêu đề + pill phương thức, bên phải đặt số tiền `+...đ` căn giữa thẳng trục ngang cạnh 2 nút icon tròn `h-9 w-9` (`Check` emerald cho `confirm`, `RotateCcw` rose cho `reset` trên `claimed`).
   - Tại thẻ chi tiêu (`room-dashboard.tsx`): phần đầu thẻ dùng `items-center` để tổng tiền cân đối dọc với khối thông tin bên trái; phía dưới luôn chỉ render **1 thanh thao tác gọn** (`claimedSplits.length === 1` → 1 dòng + 2 icon `h-8 w-8`; `claimedSplits.length >= 2` → 1 thanh tóm tắt `bg-amber-50/75` + nút pill Obsidian `"Duyệt tất cả"`, chạm để mở/thu gọn từng người).

---

## 4. Cơ chế cốt lõi BẤT KHẢ XÂM PHẠM
1. **Realtime 2 lớp (`src/hooks/use-room-realtime.ts`):**
   - Trước khi subscribe luôn gọi `await supabase.auth.getSession()` và `await supabase.realtime.setAuth(session.access_token)`; đồng thời đồng bộ lại trong `onAuthStateChange` và khi app quay lại foreground (`visibilitychange`/`focus`/`online`).
   - Channel thống nhất `room-sync-${roomId}` (`{ config: { broadcast: { self: false } } }`): Lớp 1 `broadcast` event `room_sync` (<50ms) + Lớp 2 `postgres_changes` cho `expenses`, `expense_splits` (**không** gắn filter `room_id=eq...`), `room_members`, `rooms` (`UPDATE`).
2. **Tự động chuyển tháng theo giờ Việt Nam (`UTC+7`) & Chuyển kỳ xem lại (`src/lib/vietnam-time.ts`, `supabase/schema.sql`, `src/lib/supabase/room-service.ts`, `src/components/room-data-provider.tsx`, `src/components/room/cycle-switcher-sheet.tsx`):**
   - Hàm RPC nguyên tử `ensure_current_month_cycle(p_room_id UUID)` khóa hàng `rooms FOR UPDATE` (tránh 2 người tạo trùng kỳ khi bước sang tháng mới) và so sánh theo `timezone('Asia/Ho_Chi_Minh', now())`: chỉ đóng kỳ `open` cũ và mở kỳ `Tháng M/YYYY` mới khi tháng thực tế **lớn hơn** tháng của kỳ đang mở (không bao giờ lùi kỳ nếu người dùng tạo phòng cho tháng tương lai).
   - `update_split_payment_status` cho phép `claim` / `confirm` / `reset` các khoản thuộc kỳ cũ đã `closed`.
   - `RoomDataProvider` giữ `selectedCycleId` đồng bộ cả 3 trang (**Sổ chợ**, **Chốt sổ**, **Thống kê**); tải chi tiêu/splits theo đúng `cycle_id` đang chọn, đồng thời giữ `cyclePendingSummaries` & `monthlyTotalsByKey` để hiển thị chấm cam ở `CycleSwitcherSheet`, nhắc nợ cũ ở đầu `SettleView` (`pastCyclesWithMyPending`), và biểu đồ 6 tháng ở `StatsView`.
   - Khi đang xem kỳ cũ (`isViewingPastCycle`): `ExpenseSheet` thông báo rõ khoản mới sẽ lưu vào kỳ hiện tại (kèm nút chuyển nhanh & tự chuyển về kỳ hiện tại sau khi lưu), còn `ExpenseDetailModal` ẩn nút xóa để tránh vi phạm RLS `expenses UPDATE (open cycle)`.
3. **Component `MonthPicker` 1 chạm (`src/components/ui/month-picker.tsx`):**
   - Nút button full-width không cho gõ tay, hiển thị `Tháng MM/YYYY`; chạm để mở popover chọn năm `< YYYY >` + lưới 3x4 `Thg 1..12` (highlight Obsidian cho tháng chọn, viền Sky cho tháng VN hiện tại), tự lật hướng lên trên nếu sát đáy màn hình, đóng khi chọn / bấm ra ngoài / nhấn `Esc`.
4. **Phân trang hiển thị & Lọc/Tìm nhanh (`room-dashboard.tsx`, `settle-view.tsx`, `category-detail-sheet.tsx`):**
   - Mọi số dư, tổng chi, thanh toán gộp và thống kê vẫn tính trên **100%** dữ liệu của kỳ đang chọn; phân trang chỉ giới hạn số DOM render để giữ mượt khi 100+ khoản:
     + **Sổ chợ:** Hiện thanh tìm tên món/người trả + 5 chip lọc (`Tất cả`, `Đi chợ`, `Siêu thị`, `Điện nước`, `Khác`) khi có `>= 6` khoản; phân trang 15 khoản/lượt (`"Xem thêm (còn X khoản)"`).
     + **Chốt sổ:** Tab `Cần trả` & `Chờ thu` giữ tổng gộp 100% ở đầu thẻ đối tác và chỉ hiển thị 5 khoản lẻ đầu mỗi thẻ (`"Xem thêm X khoản nữa"` / `"Thu gọn"`); tab `Đã xong` hiện ô tìm nhanh khi `> 10` mục và phân trang 15 mục/lượt.
     + **Chi tiết nhóm ở Thống kê:** `CategoryDetailSheet` phân trang 15 khoản/lượt.
5. **Cô lập phiên đăng nhập & Cache:**
   - `<RoomDataProvider key={`${roomId}:${user.id}`} currentUserId={user.id}>` + `onAuthStateChange` kiểm tra lệch `user.id` → reload.
   - Đăng nhập / Đăng ký / Đăng xuất luôn dùng `window.location.replace(...)`; khi Đăng xuất gọi `clearLastRoomCookie()`, `removeAllChannels()`, `signOut()`.
   - `src/proxy.ts` sao chép `supabaseResponse.cookies` sang mọi `NextResponse.redirect(...)`, bỏ qua fallback `getSession()` với lỗi token chết (`400/401/403`, `refresh_token_not_found`), và hết hạn toàn bộ cookie `sb-*` (`Max-Age=0`) khi phiên không hợp lệ.
6. **Phân loại nhóm chi tiêu, VietQR/MoMo/ZaloPay, Thanh toán gộp & Web Push:**
   - `src/lib/categories.ts` là Single Source of Truth (4 nhóm `food`, `supplies`, `utilities`, `other`); `ExpenseSheet` hỗ trợ nhập nhiều khoản cùng lúc và gộp 1 Web Push theo từng người nợ.
   - **MoMo BIN `971025`** (`momo://`) & **ZaloPay BIN `971101`** (`zalopay://`) hỗ trợ ảnh VietQR + `QRCodeCanvas` fallback; DB lưu `payment_method = 'bank'` cho `zalopay`.
   - `update_split_payment_status` cho phép `paid_by` gọi `'confirm'` trực tiếp trên cả `'unpaid'` lẫn `'claimed'`; `optimisticBatchUpdateSplitStatus` gửi 1 Push gộp theo `member_id`.
7. **Hạ tầng Vercel & Safe-Area iOS:**
   - `vercel.json` đặt `regions: ["sin1"]` + cron `GET /api/keep-alive` (`0 2 */5 * *`).
   - `globals.css` giữ `.app-backdrop` fixed `inset: 0; height: 100dvh; z-index: -1` và `viewportFit: "cover"` trong `src/app/layout.tsx`.

---

## 5. Hướng dẫn mở rộng tính năng mới theo kiến trúc chuẩn
- **Thêm trường dữ liệu / nhóm chi tiêu mới:**
  1. Cập nhật interface/type trong `src/types/room.ts` (re-export tự động qua `src/types/index.ts`) và bổ sung nhóm/từ khóa trong `src/lib/categories.ts`.
  2. Thêm/cập nhật query hoặc RPC trong `src/lib/supabase/room-service.ts` (giữ Server Component `layout.tsx` và `RoomDataProvider` gọi chung 1 nguồn service).
- **Thêm nghiệp vụ tính toán (VD: bộ lọc kỳ, thống kê, quy tắc chia):**
  - Viết pure function trong `src/lib/settlement.ts`, `src/lib/vietnam-time.ts`, `src/lib/categories.ts` hoặc `src/lib/format.ts` (không phụ thuộc React/DOM), sau đó gọi qua `useMemo` trong component.
- **Thêm UI / modal / tab mới:**
  - Đặt component tái sử dụng chung trong `src/components/ui/`, còn component theo nghiệp vụ đặt trong `src/components/expense/`, `src/components/payment/`, `src/components/room/`, `src/components/room/settings/`.
  - Nếu cần timer, clipboard, subscription, hoặc đọc giá trị client-only (`Date`, `localStorage`), dùng/tạo hook trong `src/hooks/` và dọn tài nguyên ở cleanup `useEffect`; tránh `setState` đồng bộ trong `useEffect` hoặc gọi hàm impure (`Date.now()`) trong render để giữ `npm run lint` sạch 0 error.
- **Sau khi hoàn tất thay đổi:** Chạy `npx next typegen && npx tsc --noEmit && npm run lint && npm run build`, đảm bảo mọi kiểm tra pass với exit code 0 rồi cập nhật lại `AGENTS.md`.
