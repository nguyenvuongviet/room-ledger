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
- **Stack:** Next.js 16 (`16.4.6`, App Router, Turbopack, `cacheComponents: true`), React 19 (kèm React Compiler / ESLint rules `react-hooks/set-state-in-effect`, `react-hooks/purity`, `react-hooks/refs` & `preserve-manual-memoization`), TypeScript, Tailwind CSS v4, `@supabase/ssr`, `lucide-react`, `qrcode.react`, `web-push` (v4 named exports).
- **Next.js 16 + `cacheComponents: true` Rules:**
  - Dùng `src/proxy.ts` (`export async function proxy(...)`) thay cho `middleware.ts`; matcher loại trừ `api/`, `sw.js`, `manifest.webmanifest`, static assets và bỏ qua prefetch requests.
  - Vì `next.config.ts` bật `cacheComponents: true` (không cho phép `export const dynamic = "force-dynamic"`), mọi Server Component đọc `cookies()` / Supabase đều gọi `await connection()` từ `next/server`, bọc trong `<Suspense>`, và đặt `export const instant = false;` (`src/app/page.tsx`, `src/app/room/[roomId]/layout.tsx`).
  - Route Handler động (`/api/keep-alive`, `/api/vietqr-image`, `/api/push/send`) đều gọi `await connection()` trong handler (không dùng `export const runtime` hay `export const dynamic`).
  - **Không** gọi `new Date()` / `Date.now()`, không đọc/ghi `ref.current` trong render hoặc trong callback gọi trực tiếp từ JSX render, không đọc `window.localStorage`, và không gọi `setState` đồng bộ trong `useEffect` (dùng `useIsClient()`, async function bên trong `useEffect`, hoặc state dẫn xuất `{ key, value }`).
  - Hỗ trợ cả `NEXT_PUBLIC_SUPABASE_ANON_KEY` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` trong `src/lib/supabase/{client,server}.ts`, `src/proxy.ts`, `src/app/api/keep-alive/route.ts`.

---

## 2. Kiến trúc thư mục phân lớp (`src/`, `public/`, `supabase/`, `vercel.json`)

```text
vercel.json                             # Vercel Singapore (sin1) + cron /api/keep-alive (0 2 */5 * *)
supabase/
  └── schema.sql                        # Full PostgreSQL schema, RLS, RPCs (cleanup_abandoned_rooms 30d, create_room_with_owner, join_room_by_code, create_expense_with_splits, update_split_payment_status, soft_delete_expense 10m hard/soft, ensure_current_month_cycle 30d cleanup)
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
  │   ├── vietnam-time.ts               # Helpers múi giờ Việt Nam (UTC+7): getVietnamDateParts, getVietnamYearMonth, formatMonthLabelPadded, formatCycleStorageName, parseCycleYearMonth, compareYearMonth, getVietnamDateKey, formatVietnamTimeHHmm, formatVietnamDayHeader
  │   ├── vietqr.ts                     # sanitizeTransferText, CRC16, generateVietQRString, buildVietQrImageUrl, buildVietQrProxyUrl, buildBankDeepLink, buildMomoLink, buildZaloPayLink, rasterizeProxyImageToPngBlob, saveQRImageFromUrl
  │   └── supabase/
  │       ├── client.ts                 # Browser singleton client (persistSession + autoRefreshToken + cookie 1 năm)
  │       ├── server.ts                 # Server cookies() Supabase client
  │       └── room-service.ts           # Tập trung query/RPC Supabase: ensureCurrentMonthCycle, fetchExpensesForCycle, fetchRoomSnapshot, fetchMyActiveRooms, createExpenseWithSplits, updateSplitPaymentStatus, softDeleteExpenseRecord (RPC soft_delete_expense), fetchExpenseAuditLogs, updateRoomName, updateMemberProfile, leaveRoomById, signOutAndRedirect
  ├── hooks/
  │   ├── index.ts
  │   ├── use-copy-feedback.ts          # Copy state feedback kèm dọn timer khi unmount
  │   ├── use-expense-detail.ts         # Hook dùng chung cho ExpenseDetailModal: state selectedExpense, load & live-sync auditLogs (kèm reload ngay sau split action), handleSplitAction, handleSoftDelete
  │   ├── use-is-client.ts              # SSR-safe client hydration hook (useSyncExternalStore)
  │   ├── use-push-notifications.ts     # Trạng thái quyền Web Push, iOS A2HS notice, bật/tắt & test push
  │   └── use-room-realtime.ts          # Channel 2 lớp room-sync-${roomId}, setAuth, reconnect, visibility sync, SW PUSH_NAVIGATE
  ├── app/
  │   ├── globals.css                   # Safe-area backdrop (#dde8f8), .no-scrollbar & Fintech Liquid Glass classes (.glass-card, .glass-input, .glass-dock [bg white/90 + blur 40px], .liquid-glass-pill, .liquid-glass-sheet)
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
  │       ├── layout.tsx                # Server fetch song song via room-service (auto-rollover kỳ VN), render <RoomTopHeader /> phía trên {children} bên trong <RoomDataProvider key={`${roomId}:${user.id}`}>, pb-32 & <RoomBottomNav />
  │       ├── loading.tsx
  │       ├── page.tsx                  # -> RoomDashboard
  │       ├── settle/page.tsx           # -> SettleView
  │       ├── stats/page.tsx            # -> StatsView
  │       └── settings/page.tsx         # -> RoomSettingsView
  └── components/
      ├── ui/
      │   └── month-picker.tsx          # Component MonthPicker 1 chạm (trigger button Tháng MM/YYYY + popover chọn năm & lưới 3x4 Thg 1..12, active Ocean Blue, không cho nhập tay)
      ├── bank-picker.tsx               # Sheet tìm & chọn ngân hàng / Ví MoMo / Ví ZaloPay
      ├── room-bottom-nav.tsx           # Bottom dock nổi bật: scrim gradient đáy màn hình + pill kính mờ đặc (.glass-dock) + Ocean-Indigo active pill
      ├── room-data-provider.tsx        # Context state + selectedCycleId / selectCycle / pastCyclesWithMyPending + optimistic updates (đồng bộ paid_at/confirmed_at) + Web Push hoàn tác thanh toán + useRoomRealtime
      ├── room-switcher-sheet.tsx       # Sheet chuyển nhanh nhiều phòng (z-50, Ocean Blue active card + nút "+ Tạo hoặc tham gia phòng mới" dẫn sang /onboarding)
      ├── room-top-header.tsx           # Header dùng chung cho cả 4 tab trong layout.tsx: bộ chuyển phòng (FCB4FE ⌄ / số thành viên • Sổ trọ trực tuyến) + pill chuyển kỳ tháng (Tháng MM/YYYY ⌄, tự ẩn ở /settings), kèm RoomSwitcherSheet & CycleSwitcherSheet (z-50)
      ├── expense/
      │   ├── expense-sheet.tsx         # Sheet ghi 1 hoặc nhiều khoản chi + cảnh báo khi đang xem kỳ cũ (nút "Về ..." Ocean Blue) + "+ Thêm khoản nữa" + chip/nhãn nhóm từ categories.ts + Web Push gộp theo người nợ
      │   └── expense-detail-modal.tsx  # Chi tiết khoản chi: nơi thao tác Trả ngay lẻ / Duyệt / Hoàn tác, phân quyền xóa (chỉ paid_by/admin & chưa ai thanh toán) + Nhật ký minh bạch (create, update reset_confirmed kèm chấm rose-500 & số tiền/tên người bị hoàn tác, delete)
      ├── payment/
      │   ├── payment-sheet.tsx         # Hỗ trợ lẻ & gộp nhiều khoản (splits: PaySplitItem[]); 4 tab Ngân hàng / MoMo / ZaloPay / Tiền mặt
      │   ├── qr-info-card.tsx          # Toggle Xem/Ẩn QR + fallback QRCodeCanvas + copy từng dòng
      │   └── bank-app-grid.tsx         # Grid 12 app ngân hàng
      └── room/
          ├── cycle-switcher-sheet.tsx  # Bottom Sheet (z-50) danh sách tất cả settlement_cycles (mới nhất lên đầu, kỳ đang chọn Ocean Blue, badge "Hiện tại", chấm cam kỳ cũ còn nợ chưa chốt)
          ├── room-dashboard.tsx        # Sổ chợ Personal-First Daily Ledger (pt-2 dưới RoomTopHeader, không có header riêng): tối đa 1 dải lối tắt kính trắng Trả gộp (Ocean Blue) / Duyệt ngay (Teal-Emerald), tìm/lọc 4 nhóm (active bg-blue-600), "Xóa bộ lọc" / "Về ..." (Ocean Blue) + Daily Accordion gom ngày VN (tự thu gọn từ ngày thứ 4, phân trang 15/lượt)
          ├── settle-view.tsx           # Chốt sổ 3 tab (pt-2 dưới RoomTopHeader, không có header riêng, ?tab=pay | receive / collect | done): Cần trả & Chờ thu ("Xác nhận đã nhận" Teal-Emerald, thu gọn >5 khoản/đối tác, mở chi tiết khi bấm từng dòng); tab Đã xong đồng bộ Sổ chợ (tìm kiếm + dải chip lọc chiều Đã thu (+)/Đã trả (-) & 4 nhóm chi tiêu, sắp xếp confirmed_at||paid_at||spent_at DESC, phân trang 15/lượt trước khi gom theo ngày VN trong 1 thẻ kính Daily Accordion + dòng 2 hàng gọn mắt)
          ├── category-detail-sheet.tsx # Liquid Glass Bottom Sheet chi tiết từng khoản thuộc nhóm chi tiêu (phân trang "Xem thêm" 15 khoản/lượt, chạm từng khoản mở ExpenseDetailModal qua onSelectExpense)
          ├── stats-view.tsx            # Thống kê đồng bộ theo kỳ đang chọn (pt-2 dưới RoomTopHeader, không có header riêng): xu hướng 6 tháng, phân bổ nhóm chi tiêu, đóng góp thành viên & xem chi tiết từng khoản (ExpenseDetailModal + PaymentSheet) từ CategoryDetailSheet
          └── settings/
              ├── room-settings-view.tsx # Cài đặt phòng (pt-2 dưới RoomTopHeader, tiêu đề gọn "Cài đặt phòng", không có pill tháng năm trên RoomTopHeader và đã gỡ thẻ chuyển phòng trùng lặp): mã mời, thành viên, hồ sơ nhận tiền, thông báo đẩy, "Rời phòng này" & "Đăng xuất"
              ├── room-invite-card.tsx  # Đổi tên phòng, mã mời & link mời
              ├── room-members-card.tsx
              ├── profile-settings-form.tsx # Form hồ sơ keyed theo dữ liệu member + chế độ tạm vắng + Ví MoMo/ZaloPay
              ├── push-settings-card.tsx
              └── leave-room-modal.tsx
```

---

## 3. Hệ thống giao diện & Bảng màu Fintech Liquid Glass
1. **Header dùng chung trên mọi tab (`src/components/room-top-header.tsx`, `src/app/room/[roomId]/layout.tsx`):**
   - `RoomTopHeader` đặt trực tiếp bên trong `RoomDataProvider` ở `layout.tsx` với padding `px-4 pt-5 pb-2` (`relative z-40`): bên trái là nút chuyển phòng (`{room.name}` + badge số phòng + `⌄` + `{activeMemberCount} thành viên • Sổ trọ trực tuyến`), bên phải là pill chuyển kỳ tháng (`Tháng MM/YYYY` + chấm cam kỳ cũ còn tồn + `⌄`). Khi đang ở `/settings`, pill chuyển kỳ tháng (và `CycleSwitcherSheet`) được ẩn đi vì cài đặt áp dụng chung cho phòng.
   - Bấm tên phòng mở `RoomSwitcherSheet` (`z-50`, đánh dấu phòng hiện tại và có nút `"+ Tạo hoặc tham gia phòng mới"` dẫn sang `/onboarding`); bấm pill tháng mở `CycleSwitcherSheet` (`z-50`).
   - Ba tab `RoomDashboard`, `SettleView`, `StatsView` không có `<header>` tiêu đề phụ nào (chỉ giữ banner cảnh báo khi xem kỳ cũ/tháng trống nếu có) và dùng `pt-2`; riêng `RoomSettingsView` hiển thị tiêu đề gọn `"Cài đặt phòng"` ngay phía trên `RoomInviteCard` (đã loại bỏ thẻ `"Chuyển phòng / Tham gia phòng khác"` trùng lặp).
2. **Bảng màu CTA đồng bộ Ocean Blue & Teal-Emerald (Không dùng nút đen `bg-slate-900` lạc tông):**
   - **Ocean Blue / Indigo (`from-blue-600 to-indigo-600`):** dùng thống nhất cho hành động thanh toán & điều hướng/tiện ích: `"Trả gộp ngay →"`, `"Về {openCycleLabel}"`, `"Xem ngay"`, `"Xóa bộ lọc"`, `"Tạo hoặc tham gia phòng mới"`, nút `"Xác nhận hoàn tác"` trong `ExpenseDetailModal`, ô tháng đang chọn trong `MonthPicker`, thẻ kỳ đang chọn trong `CycleSwitcherSheet`, cùng gradient `from-blue-600 via-indigo-600 to-violet-600` cho các CTA chính (`+ Thêm chi tiêu`, `Thanh toán gộp`, Tab Segmented Control).
   - **Teal-Emerald (`from-teal-600 to-emerald-600`):** dùng thống nhất cho hành động thu tiền & duyệt xác nhận: `"Duyệt ngay →"` ở Sổ chợ, `"Xác nhận đã nhận"` (duyệt gộp & duyệt trực tiếp trên `SettleView` và `ExpenseDetailModal`).
   - **Chip lọc (`Sổ chợ` & tab `Đã xong` của `Chốt sổ`):**
     + Dải cuộn ngang dùng `-mx-1 -my-1 px-1 py-1.5` kèm `ring-1 ring-inset` để không bị cắt lẹm viền/bóng khi cuộn ngang.
     + Active: `bg-blue-600 text-white font-semibold shadow-sm shadow-blue-600/25 ring-1 ring-inset ring-blue-600`.
     + Inactive: `bg-white/85 text-slate-600 hover:text-blue-600 hover:bg-white ring-1 ring-inset ring-slate-200/80`.
   - **Thanh điều hướng dưới cùng (`src/components/room-bottom-nav.tsx`, `src/app/globals.css`):** container cố định `pointer-events-none fixed inset-x-0 bottom-0 z-40` có lớp scrim gradient `bg-linear-to-t from-[#eef4fc] via-[#eef4fc]/80 to-transparent pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]`; bản thân thanh pill dùng `.glass-dock` (`rgba(255,255,255,0.9)`, `backdrop-blur(40px) saturate(150%)`, viền trắng + shadow tách khối), tab active dùng gradient xanh dương–indigo (`linear-gradient(135deg, rgba(37, 99, 235, 0.94) 0%, rgba(99, 102, 241, 0.9) 100%)`), tab inactive `text-slate-600 font-medium`, nội dung trang giữ `pb-32` (`layout.tsx`).
3. **Thiết kế trang Sổ chợ (`src/components/room/room-dashboard.tsx`) — Personal-First Daily Accordion Ledger:**
   - **Dải lối tắt hành động duy nhất đầu trang:** nằm ngay dưới thẻ Tổng chi/Số dư và phía trên thanh tìm kiếm/lọc; nền kính trắng mờ `bg-white/85 backdrop-blur-xl ring-1 ring-blue-500/15 shadow-[0_4px_20px_rgba(37,99,235,0.06)]`; hiển thị **tối đa 1 dải**: ưu tiên chấm `rose-500` + `"Bạn đang nợ ... (N khoản)"` (`text-rose-600` nổi bật số tiền) + nút `"Trả gộp ngay →"` (`/room/${room.id}/settle?tab=pay`) khi `myTotalUnpaid > 0`, hoặc chấm `amber-500` + `"Có N khoản chờ bạn xác nhận"` + nút `"Duyệt ngay →"` (`/room/${room.id}/settle?tab=collect`) khi `myPendingApproveCount > 0`.
   - **Daily Accordion theo ngày VN (`Asia/Ho_Chi_Minh`) & Dòng 3 hàng gọn:**
     + Lọc/tìm kiếm và phân trang 15 khoản/lượt (`PAGE_SIZE = 15`) chạy trên danh sách phẳng trước (`spent_at DESC`), sau đó gom theo `YYYY-MM-DD` VN (`getVietnamDateKey`, `formatVietnamDayHeader`).
     + **Tiêu đề mỗi ngày là nút Thu gọn / Mở rộng (`collapsedDays`):** hiển thị `ChevronDown` (xoay `-rotate-90` khi thu gọn) + `dayLabel` (`"Hôm nay • DD/MM"`, `"Hôm qua • DD/MM"`, `"Thứ X, DD/MM"`) + pill `"N khoản"` + `"Tổng ...đ"`. Mặc định mở 3 ngày gần nhất và tự động thu gọn từ nhóm ngày thứ 4 (`dayIndex >= 3`), tự mở hết khi đang tìm kiếm từ khóa.
     + Bên trong khối `.glass-card rounded-3xl overflow-hidden divide-y divide-slate-200/85`: bỏ ngày tháng lặp lại, mỗi khoản hiển thị 3 dòng gọn bên trái (Hàng 1 = Tên món + pill `Đã trả X/Y` / `✓ Đã xong` + `N chờ duyệt`; Hàng 2 = `"${payerName} trả • "` + pill `splitTag`; Hàng 3 = icon `Clock` + giờ ngắn `"HH:mm"` via `formatVietnamTimeHHmm`), không dùng vạch viền dọc mép trái.
   - **Cột tiền bên phải theo góc nhìn cá nhân (Personal-First Impact Axis + `ChevronRight`):**
     1. Bạn đang nợ (`!isPayer && unpaid`): `-formatVND(mySplit.amount)` (`text-rose-600`) / dòng phụ `Tổng ${formatVND(total_amount)}`.
     2. Bạn đã báo chuyển (`!isPayer && claimed`): `-formatVND(mySplit.amount)` (`text-amber-600`) / dòng phụ `Chờ duyệt • ${formatVND(total_amount)}`.
     3. Bạn ứng còn chờ thu (`isPayer && remainingToCollect > 0`): `+formatVND(remainingToCollect)` (`text-teal-600`) / dòng phụ `Ứng ${formatVND(total_amount)}`.
     4. Đã xong / Không liên quan: `formatVND(total_amount)` (`text-slate-400`) / dòng phụ `Đã trả ...`, `Đã thu đủ`, hoặc `Không chia bạn`.
4. **Thiết kế tab `"Đã xong"` trong Chốt sổ (`src/components/room/settle-view.tsx`):**
   - **Bộ lọc kết hợp ngay dưới ô tìm kiếm `"Tìm giao dịch đã xong..."`:** dải chip cuộn ngang gồm `Tất cả`, `Đã thu (+)` (`in`), `Đã trả (-)` (`out`), vạch chia mảnh và 4 nhóm chi tiêu từ `EXPENSE_GROUPS` (`Đi chợ`, `Siêu thị`, `Điện nước`, `Khác` qua `classifyExpenseGroup`). Thay đổi từ khóa hoặc chip lọc tự reset phân trang về `DONE_PAGE_SIZE = 15`.
   - **Daily Accordion gom theo ngày hoàn tất (`confirmed_at || paid_at || spent_at || created_at` DESC):** phân trang 15 giao dịch/lượt trước rồi mới gom theo ngày VN (`getVietnamDateKey`); tiêu đề ngày hiển thị `ChevronDown` + `dayLabel` + badge `"N giao dịch"` + tóm tắt nhanh thu/trả bên phải (`"Thu +Xk • Trả -Yk"`, `"Tổng thu +..."`, hoặc `"Tổng trả -..."`); mặc định mở 3 ngày gần nhất và thu gọn từ ngày thứ 4 (`dayIndex >= 3`), tự mở hết khi đang tìm kiếm.
   - **Khối thẻ kính `.glass-card rounded-3xl overflow-hidden divide-y divide-slate-200/85` & dòng 2 hàng:**
     + Hàng 1: Tên món + pill `"✓ Đã xong"` (`bg-emerald-500/10 text-emerald-700`).
     + Hàng 2: `"Nhận từ ..."` / `"Đã trả ..."` + `•` + phương thức + `•` + giờ ngắn `"HH:mm"` (`formatVietnamTimeHHmm`), bỏ dòng ngày lặp lại.
     + Bên phải: `+amount` (`text-teal-600`) hoặc `-amount` (`text-slate-700`) + `ChevronRight`, chạm vào mở `ExpenseDetailModal`.
5. **Số tiền, Căn thẳng cột & Bảng màu Sky + Slate:**
   - Tiền dương / sắp thu (`+`): `text-teal-600 font-bold tabular-nums`; tiền nợ / cần trả: `text-rose-600 font-bold tabular-nums`; tổng khoản chi: `text-slate-900 font-bold tabular-nums`.
   - Trong `ExpenseDetailModal`: mỗi dòng thành viên giữ cột bên phải cố định chiều rộng cho slot thao tác (`w-17 flex items-center justify-end gap-1.5`) giúp toàn bộ số tiền thẳng tắp theo 1 trục dọc.
   - Tên người dùng hiện tại (`(Bạn)`): `text-sky-600 font-semibold`; nhãn phụ dùng hệ Sky/Slate (`bg-sky-500/10 text-sky-700`, `bg-slate-100/90 text-slate-600`, `bg-slate-900/6 text-slate-700`).

---

## 4. Cơ chế cốt lõi BẤT KHẢ XÂM PHẠM
1. **Bảo mật, Chống spam, Nhật ký minh bạch tinh gọn & Dọn dữ liệu (`supabase/schema.sql`, `src/lib/supabase/room-service.ts`, `src/hooks/use-expense-detail.ts`, `src/components/expense/expense-detail-modal.tsx`):**
   - **RPC `cleanup_abandoned_rooms()`:** tự động xóa vĩnh viễn các phòng không còn thành viên hoạt động (`left_at IS NULL`) và lần rời cuối cùng (hoặc ngày tạo phòng rỗng) đã quá **30 ngày** (`< now() - interval '30 days'`), được gọi tự động trong `create_room_with_owner` và `join_room_by_code`.
   - **RPC `create_expense_with_splits`:** chống spam tối đa **30 khoản / 5 phút** mỗi phòng (`created_at > now() - interval '5 minutes'`); khởi tạo chung mốc `v_now := now()` cho `expenses.created_at` và phần split của người ứng tiền `p_paid_by` (`status = 'confirmed'`, `paid_at = v_now`, `confirmed_at = v_now`), đồng thời ghi 1 dòng `'create'` vào `expense_audit_logs`.
   - **RPC `update_split_payment_status`:** cấm thao tác split của `paid_by`; khi `'confirm'` luôn giữ hoặc điền `paid_at = COALESCE(paid_at, now())` cùng `confirmed_at = now()`; **chỉ ghi audit log tinh gọn** (`action = 'update'`, `event = 'reset_confirmed'`, `amount`, `target_member_id`, `target_name`) khi người ứng tiền `paid_by` hoàn tác `'confirmed'` → `'unpaid'`; khi đó `RoomDataProvider` gửi Web Push `"${display_name} đã hoàn tác thanh toán"` về `/room/${roomId}/settle?tab=pay`.
   - **RPC `soft_delete_expense(p_expense_id UUID)`:** chỉ `paid_by` hoặc `admin` phòng được xóa trong kỳ `'open'` và chặn nếu có thành viên khác đang `'claimed'` hoặc `'confirmed'`; **tự động xóa cứng** (`DELETE FROM public.expenses`) nếu khoản chi mới tạo trong vòng 10 phút (`created_at > now() - interval '10 minutes'`, cascade splits & audit logs), hoặc **xóa mềm** (`deleted_at = now()`) kèm ghi `'delete'` vào `expense_audit_logs` nếu đã tạo quá 10 phút.
   - **UI `ExpenseDetailModal` & `useExpenseDetail`:** dùng chung tại `RoomDashboard`, `SettleView` và `StatsView` (`CategoryDetailSheet`); phần **NHẬT KÝ MINH BẠCH** hiển thị `'create'` (`"Tạo khoản chi"`), `'update'` hoàn tác từ Đã xong về Chưa trả (`"Hoàn tác ${formatVND(amount)} của ${targetName} về Chưa trả"` kèm chấm đỏ hồng `bg-rose-500`), và `'delete'` (`"Xóa khoản chi"`); ngay sau khi `handleSplitAction` thành công, hook tự gọi `fetchExpenseAuditLogs` để log hoàn tác hiển thị ngay lập tức; ẩn nút xóa với thành viên thường; disabled nút xóa kèm danh sách người đã trả nếu bị chặn; đóng `ExpenseDetailModal` ngay khi chuyển sang `PaymentSheet` (ở `StatsView`, tạm ẩn `CategoryDetailSheet` khi mở `ExpenseDetailModal`/`PaymentSheet`).
2. **Realtime 2 lớp (`src/hooks/use-room-realtime.ts`):**
   - Luôn gọi `getSession()` + `setAuth(session.access_token)` trước khi subscribe `room-sync-${roomId}` (`broadcast` `room_sync` + `postgres_changes` trên `expenses`, `expense_splits` không gắn filter `room_id=eq...`, `room_members`, `rooms`).
3. **Tự động chuyển tháng VN (`UTC+7`), Dọn rác 30 ngày & Chuyển kỳ xem lại (`src/lib/vietnam-time.ts`, `ensure_current_month_cycle`, `CycleSwitcherSheet`):**
   - `ensure_current_month_cycle(p_room_id UUID)` khóa hàng `rooms FOR UPDATE`, chỉ tự đóng kỳ `open` cũ và mở kỳ mới khi tháng VN thực tế lớn hơn kỳ đang mở (không lùi kỳ tương lai), đồng thời tự động xóa vĩnh viễn các khoản đã xóa mềm quá 30 ngày của phòng (`deleted_at IS NOT NULL AND deleted_at < now() - interval '30 days'`); `update_split_payment_status` vẫn hoạt động trên kỳ cũ `closed`.
   - `RoomDataProvider` giữ `selectedCycleId` đồng bộ cả 3 trang; `MonthPicker` (`src/components/ui/month-picker.tsx`) dùng nút chọn 1 chạm không cho nhập tay.
4. **Phân trang hiển thị & Lọc/Tìm nhanh (`room-dashboard.tsx`, `settle-view.tsx`, `category-detail-sheet.tsx`):**
   - **Sổ chợ:** tìm kiếm + 5 chip lọc (`>= 6` khoản) & phân trang 15/lượt (gom theo ngày VN & thu gọn/mở rộng sau phân trang).
   - **Chốt sổ:** ở `Cần trả` & `Chờ thu` mặc định render tối đa 5 khoản đầu mỗi thẻ đối tác (`GroupOverflowFooter`: `"Xem thêm X khoản nữa"` tăng +15/lượt & `"Thu gọn"`) trong khi tổng tiền và chọn gộp luôn tính trên **100%** toàn bộ khoản; chạm vào từng dòng ở cả 3 tab mở ngay `ExpenseDetailModal` (checkbox và nút `Trả lẻ`/`Check`/`RotateCcw` tách `stopPropagation`); tab `Đã xong` có tìm kiếm + dải chip lọc chiều thu/chi & nhóm chi tiêu, phân trang 15/lượt (`"Xem thêm (còn X giao dịch)"`) trước khi gom theo ngày VN & Daily Accordion (hỗ trợ `?tab=receive` và `?tab=collect`).
   - **Chi tiết nhóm ở Thống kê:** `CategoryDetailSheet` phân trang 15/lượt, chạm vào từng khoản mở ngay `ExpenseDetailModal` (cùng khả năng `PaymentSheet` khi cần trả).
5. **Cô lập phiên đăng nhập & Cache:**
   - `<RoomDataProvider key={`${roomId}:${user.id}`}>`, hard navigation (`window.location.replace`) khi login/logout, `src/proxy.ts` copy cookies khi redirect và dọn cookie `sb-*` khi token chết.
6. **Phân loại nhóm chi tiêu, VietQR/MoMo/ZaloPay, Thanh toán gộp & Web Push:**
   - `src/lib/categories.ts`, MoMo BIN `971025`, ZaloPay BIN `971101`, nhập nhiều món & duyệt/trả gộp 1 Push theo người.
7. **Hạ tầng Vercel & Safe-Area iOS:**
   - `vercel.json` (`sin1`, cron `/api/keep-alive`), `.app-backdrop` fixed full-viewport, `viewportFit: "cover"`.

---

## 5. Hướng dẫn mở rộng tính năng mới theo kiến trúc chuẩn
- **Thêm trường dữ liệu / nhóm chi tiêu mới:**
  1. Cập nhật type trong `src/types/room.ts` (`src/types/index.ts`) & `src/lib/categories.ts`.
  2. Cập nhật RPC/query trong `supabase/schema.sql` và `src/lib/supabase/room-service.ts`.
- **Thêm nghiệp vụ tính toán:** viết pure function trong `src/lib/{settlement,vietnam-time,categories,format}.ts`, gọi qua `useMemo`.
- **Thêm UI / modal / tab mới:** đặt trong `src/components/{ui,expense,payment,room,room/settings}/`, dùng hooks trong `src/hooks/` cho client-only values & cleanup; giữ `npm run lint` sạch 0 error (tránh `ref.current` trong render/JSX callback hoặc `setState` đồng bộ trong `useEffect`).
- **Sau khi hoàn tất thay đổi:** Chạy `npx next typegen && npx tsc --noEmit && npm run lint && npm run build`, đảm bảo exit code 0 rồi cập nhật lại `AGENTS.md`.
