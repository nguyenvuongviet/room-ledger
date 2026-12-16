<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Sổ trọ (`room-ledger`) — Project & Agent Specification

> **QUY TẮC BẮT BUỘC CHO MỌI PHIÊN LÀM VIỆC SAU:**
>
> 1. Trước khi sửa code, PHẢI đọc duy nhất file `AGENTS.md` ở thư mục gốc dự án (không tạo thêm `AGENT.md`).
> 2. Sau khi hoàn thành thay đổi và kiểm tra `npx tsc --noEmit` + `npm run build` thành công, BẮT BUỘC viết đè (overwrite) toàn bộ file `AGENTS.md` để phản ánh đúng trạng thái mới nhất của dự án.

---

## 1. Tổng quan & Quy chuẩn kỹ thuật Next.js 16

- **Sản phẩm:** PWA quản lý chi tiêu phòng trọ **"Sổ trọ"** (Mobile-First, khung tối đa `max-w-md mx-auto`, toàn bộ UI tiếng Việt).
- **Stack:** Next.js 16 (`16.4.6`, App Router, Turbopack, `cacheComponents: true`), React 19 (kèm React Compiler / ESLint rules `react-hooks/set-state-in-effect`, `react-hooks/purity`, `react-hooks/refs` & `preserve-manual-memoization`), TypeScript, Tailwind CSS v4, `@supabase/ssr`, `lucide-react`, `qrcode.react`, `web-push` (v4 named exports).
- **Next.js 16 + `cacheComponents: true` Rules:**
  - Dùng `src/proxy.ts` (`export async function proxy(...)`) thay cho `middleware.ts`; matcher loại trừ `api/`, `music/`, `sw.js`, `manifest.webmanifest`, static assets (bao gồm `.mp3`/audio) và bỏ qua prefetch requests.
  - Vì `next.config.ts` bật `cacheComponents: true` (không cho phép `export const dynamic = "force-dynamic"`), mọi Server Component đọc `cookies()` / Supabase đều gọi `await connection()` từ `next/server`, bọc trong `<Suspense>`, và đặt `export const instant = false;` (`src/app/page.tsx`, `src/app/room/[roomId]/layout.tsx`).
  - Route Handler động (`/api/keep-alive`, `/api/vietqr-image`, `/api/push/send`) đều gọi `await connection()` trong handler (không dùng `export const runtime` hay `export const dynamic`).
  - **Không** gọi `new Date()` / `Date.now()`, không đọc/ghi `ref.current` trong render hoặc trong callback gọi trực tiếp từ JSX render, không đọc `window.localStorage` trong render (dùng `useIsClient()` hoặc `useSyncExternalStore` với `getServerSnapshot` ổn định), và không gọi `setState` đồng bộ trong `useEffect` (dùng `useSyncExternalStore`, event listener hoặc async function bên trong `useEffect`).
  - Hỗ trợ cả `NEXT_PUBLIC_SUPABASE_ANON_KEY` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` trong `src/lib/supabase/{client,server}.ts`, `src/proxy.ts`, `src/app/api/keep-alive/route.ts`.

---

## 2. Kiến trúc thư mục phân lớp (`src/`, `public/`, `supabase/`, `vercel.json`)

```text
vercel.json                             # Vercel Singapore (sin1) + cron /api/keep-alive (0 2 */5 * *)
supabase/
  └── schema.sql                        # Full PostgreSQL schema, RLS, RPCs (cleanup_abandoned_rooms 30d, create_room_with_owner, join_room_by_code, create_expense_with_splits, update_split_payment_status, settle_pairwise_net_splits [kèm chốt hòa 0đ 2 bước], soft_delete_expense 10m hard/soft, ensure_current_month_cycle 30d cleanup)
public/
  ├── music/
  │   ├── .gitkeep                      # Giữ thư mục public/music/ sẵn trên Git để thả file ambient.mp3
  │   └── README.md                     # Hướng dẫn đặt file public/music/ambient.mp3
  ├── sw.js                             # Service Worker: cache app shell/icons/manifest (`sotro-shell-v1`) + Web Push listener + notificationclick (`PUSH_NAVIGATE`)
  ├── icon-192.png, icon-512.png
  └── apple-touch-icon.png
src/
  ├── proxy.ts                          # Auth guard, 1-year session cookie tolerance, exclude /api/*, /music/* & assets
  ├── types/
  │   ├── room.ts                       # Domain types: SplitStatus, PaymentMethod, PaymentUiMethod, ExpenseGroupId, SettlementCycle, CyclePendingSummary, RoomInfo, MyRoomSummary, RoomMember, ExpenseItem, ExpenseSplit, ExpenseAuditLog, BankInfo, PaySplitItem, UnpaidGroupByReceiver, ReceivableGroupByDebtor, PairwiseNetDebt (kèm isTie & toPayItems), TransferStatus, SettlementTransfer, YearMonth, RoomInitialData
  │   └── index.ts
  ├── lib/
  │   ├── banks.ts                      # VIETNAM_BANKS (MoMo 971025, ZaloPay 971101 + 17 ngân hàng), SENDER_BANK_APPS, isMoMoBin, isZaloPayBin, isWalletBin, resolveVietQrBin, getBankByBinOrCode
  │   ├── categories.ts                 # Single Source of Truth phân loại 4 nhóm chi tiêu: EXPENSE_GROUPS (food, supplies, utilities, other), QUICK_CATEGORY_CHIPS, getExpenseGroupById, classifyExpenseGroup
  │   ├── cookies.ts                    # LAST_ROOM_COOKIE_NAME ("sotro_last_room_id"), setLastRoomCookie, clearLastRoomCookie
  │   ├── date.ts                       # Single Source of Truth múi giờ Việt Nam (UTC+7): getVietnamDateParts, getVietnamDateTimeOnDay, getVietnamYearMonth, getCurrentVNMonthYear, formatVNTime, formatVNShortDateTime, formatVNDayHeader, groupItemsByVNDay, formatMonthLabelPadded, formatCycleStorageName, parseCycleYearMonth, compareYearMonth, isSameYearMonth, formatYearMonthKey, parseYearMonthKey
  │   ├── expense-submit.ts             # Shared batch expense RPC submitter (`submitExpenseBatch`) với timeout 15s, giữ `spentAt` & Web Push gộp theo người nợ (dùng chung cho ExpenseSheet & Offline Draft sync)
  │   ├── finance.ts                    # Single Source of Truth tính toán tài chính & chia tiền: splitAmountEqually, computeRoomBalances, getExpenseActionSummary, getExpensePersonalImpact, computeSettleOverview, groupUnpaidSplitsByReceiver, groupReceivablesByDebtor, computePairwiseNetDebts (giữ cả cặp hòa 0đ isTie khi 2 chiều > 0), shiftMonth, getMonthKey, computeMonthlyStats
  │   ├── format.ts                     # Single Source of Truth định dạng & tính biểu thức tiền tệ: formatVND, formatCompactVND, formatDotNumber, parseDigits, hasAmountExpression, evaluateAmountExpression, formatCalculatorExpression, appendCalculatorToken, appendCalculatorOperator, backspaceCalculatorExpression, normalizeVietnameseText, PAYMENT_METHOD_LABELS, formatPaymentMethod, formatMemberName
  │   ├── offline.ts                    # Network resilience helpers: `withRpcTimeout` (15.000ms), `RPC_TIMEOUT_MESSAGE`, Offline Read Cache (`room_cache_${roomId}` kèm `transfers`/`transfersByCycleId`), Offline Draft Store (`room_offline_drafts_${roomId}`) + `useOfflineDrafts` (`useSyncExternalStore`)
  │   ├── push-client.ts                # Service Worker registration, VAPID push subscribe/unsubscribe, tryAutoSubscribePush, triggerPushNotification
  │   ├── vietqr.ts                     # sanitizeTransferText, generateVietQRString, buildVietQrImageUrl, buildVietQrProxyUrl, buildBankDeepLink, buildMomoLink, buildZaloPayLink, rasterizeProxyImageToPngBlob, saveQRImageFromUrl
  │   └── supabase/
  │       ├── client.ts                 # Browser singleton client (persistSession + autoRefreshToken + cookie 1 năm)
  │       ├── server.ts                 # Server cookies() Supabase client
  │       └── room-service.ts           # Tập trung query/RPC Supabase: fetchExpensesForCycle, fetchTransfersForCycle, fetchRoomSnapshot, fetchMyActiveRooms, createExpenseWithSplits, updateSplitPaymentStatus, settlePairwiseNetSplits, updateLegacyTransferStatus, softDeleteExpenseRecord, fetchExpenseAuditLogs, updateRoomName, updateMemberProfile, leaveRoomById, signOutAndRedirect
  ├── hooks/
  │   ├── index.ts                      # Re-export toàn bộ hooks dùng chung
  │   ├── use-copy-feedback.ts          # Copy state feedback kèm dọn timer khi unmount
  │   ├── use-daily-accordion.ts        # State thu gọn/mở rộng Daily Accordion theo scopeKey (mặc định mở 3 ngày gần nhất)
  │   ├── use-expense-detail.ts         # Hook dùng chung cho ExpenseDetailModal kèm inFlightRef lock: state selectedExpense, load & live-sync auditLogs, handleSplitAction, handleSoftDelete
  │   ├── use-is-client.ts              # SSR-safe client hydration hook (useSyncExternalStore)
  │   ├── use-network-status.ts         # Hook theo dõi `navigator.onLine` + `online`/`offline` (`useSyncExternalStore`), kích hoạt `onReconnect` & cờ toast `justReconnected` (2s)
  │   ├── use-pagination.ts             # Phân trang tăng dần client-side (mặc định 15/lượt, tự reset theo resetKey)
  │   ├── use-push-notifications.ts     # Trạng thái quyền Web Push, iOS A2HS notice, bật/tắt & test push
  │   └── use-room-realtime.ts          # Channel 2 lớp room-sync-${roomId}, setAuth, reconnect, visibility sync, SW PUSH_NAVIGATE
  ├── app/
  │   ├── globals.css                   # Safe-area backdrop (#dde8f8) với radial glow thuần xanh dương/sky, .no-scrollbar, .animate-dock-slide-up & Fintech Liquid Glass classes (.glass-card, .glass-input, .glass-dock [bg white/90 + blur 40px], .liquid-glass-pill, .liquid-glass-sheet)
  │   ├── layout.tsx, manifest.ts
  │   ├── page.tsx                      # Điều hướng sotro_last_room_id / activeRooms[0] / /onboarding
  │   ├── login/page.tsx                # Đăng nhập / Đăng ký (hard reload window.location.replace)
  │   ├── onboarding/page.tsx           # Tạo phòng (MonthPicker 1 chạm) / Nhập mã 6 ký tự (hỗ trợ STK / SĐT MoMo, ZaloPay)
  │   ├── join/[code]/page.tsx          # Join / tái kích hoạt qua invite_code
  │   ├── api/
  │   │   ├── keep-alive/route.ts       # Cron ping Supabase tránh pause (CRON_SECRET)
  │   │   ├── push/send/route.ts        # Gửi Web Push qua web-push (validate input, dọn subscription 404/410)
  │   │   └── vietqr-image/route.ts     # Proxy ảnh VietQR CORS-safe + ?download=1
  │   └── room/[roomId]/
  │       ├── layout.tsx                # Server fetch song song via room-service (auto-rollover kỳ VN, kèm `transfers`), bọc <MusicProvider> quanh khung 4 tab bên trong <RoomDataProvider key={`${roomId}:${user.id}`}>, render <RoomTopHeader />, <OfflineBanner />, {children}, pb-32 & <RoomBottomNav />
  │       ├── loading.tsx
  │       ├── page.tsx                  # -> _components/room-dashboard
  │       ├── _components/
  │       │   ├── room-dashboard.tsx    # Sổ chợ Personal-First Daily Ledger: nhắc & gửi nháp offline (`useOfflineDrafts` + `Gửi ngay`), lối tắt Trả gộp / Duyệt ngay, SearchFilterBar, DailyGroupSection + ExpenseListRow + LoadMoreButton
  │       │   └── expense-list-row.tsx  # Dòng chi tiêu theo góc nhìn cá nhân (dùng getExpensePersonalImpact + formatVNTime + formatMemberName)
  │       ├── settle/
  │       │   ├── page.tsx              # -> _components/settle-view
  │       │   └── _components/
  │       │       ├── settle-view.tsx   # Điều phối PairwiseNettingCard + 3 tab Cần trả / Chờ thu / Đã xong + lock chống bấm đúp (`actionInFlightRef`) + ExpenseDetailModal + PaymentSheet (hỗ trợ net amountOverride)
  │       │       ├── pairwise-netting-card.tsx # Hiển thị công nợ bù trừ theo cặp ("A chuyển cho B Xđ" / "Hòa nhau 0đ" + "Đã cấn trừ grossA - grossB"), luồng Đề nghị chốt hòa -> Xác nhận chốt hòa 2 bước, trả bù trừ, chốt đã nhận 2 chiều & tương thích `settlement_transfers` cũ
  │       │       ├── pay-tab.tsx       # Nhóm khoản nợ theo chủ nợ, chọn trả gộp/lẻ & danh sách chờ duyệt (khóa nút khi `!isOnline`)
  │       │       ├── collect-tab.tsx   # Nhóm khoản chờ thu theo người nợ, duyệt gộp / duyệt trực tiếp + hoàn tác (khóa nút khi `!isOnline`)
  │       │       ├── done-tab.tsx      # SearchFilterBar (chiều thu/trả + 4 nhóm), sắp xếp confirmed_at||paid_at||spent_at DESC, DailyGroupSection + LoadMoreButton
  │       │       └── group-overflow-footer.tsx # Thu gọn >5 khoản mỗi thẻ đối tác (Xem thêm +15 / Thu gọn)
  │       ├── stats/
  │       │   ├── page.tsx              # -> _components/stats-view
  │       │   └── _components/
  │       │       ├── stats-view.tsx    # Thống kê đồng bộ theo kỳ + Hero Card + CategoryDetailSheet + ExpenseDetailModal (`isOnline`) + PaymentSheet
  │       │       ├── trend-chart-card.tsx       # Biểu đồ cột xu hướng 6 tháng
  │       │       ├── daily-calendar-card.tsx    # Lịch tổng chi trong tháng, mở chi tiết chi tiêu theo ngày
  │       │       ├── category-breakdown-card.tsx # Phân bổ theo nhóm chi tiêu
  │       │       └── member-stats-card.tsx      # Đóng góp & tiêu dùng thành viên
  │       └── settings/
  │           └── page.tsx              # -> RoomSettingsView (src/components/room/settings/)
  └── components/
      ├── ui/
      │   ├── date-picker.tsx             # Bộ chọn ngày dạng lịch tùy biến; chọn ngày quá khứ cho chi tiêu, chỉ ngày hiện tại/tương lai cho tạm vắng
      │   ├── daily-group-section.tsx   # Accordion nhóm theo ngày + thẻ .glass-card divide-y dùng chung (Sổ chợ & Đã xong)
      │   ├── load-more-button.tsx      # Nút phân trang "Xem thêm (còn X ...)" dùng chung
      │   ├── month-picker.tsx          # Component MonthPicker 1 chạm (active Sky-Ocean Blue, không cho nhập tay)
      │   └── search-filter-bar.tsx     # Thanh tìm kiếm .glass-input + dải chip lọc ngang Ocean Blue dùng chung
      ├── bank-picker.tsx               # Nút chọn ngân hàng có viền `.glass-input` đồng bộ input + sheet tìm ngân hàng / Ví MoMo / Ví ZaloPay
      ├── music-provider.tsx            # Context trình phát nhạc nền 1 chạm từ /music/ambient.mp3 (HTMLAudioElement, fade-in 350ms -> 0.35 / fade-out 250ms, useSyncExternalStore + localStorage, iOS Safari gesture unlock, MediaSession, fallback an toàn khi thiếu file)
      ├── offline-banner.tsx            # Thanh báo mất mạng (`bg-amber-500/15`, `"Đang ngoại tuyến • Chỉ xem được dữ liệu gần nhất"`) & toast `"Đã kết nối lại mạng"` (2s) dưới RoomTopHeader
      ├── room-bottom-nav.tsx           # Bottom dock nổi bật: scrim gradient đáy màn hình + pill kính mờ đặc (.glass-dock) + Sky-Ocean Blue active pill
      ├── room-data-provider.tsx        # Context state (`expenses`, `transfers`) + Network Status (`isOnline`, `justReconnected`, auto-refresh khi online lại) + Offline Read Cache (`room_cache_${roomId}`) + Double-submit locks & 15s RPC timeout + selectedCycleId + optimistic updates (gồm `optimisticSettlePairwiseNet` hỗ trợ 2 chiều/hòa 0đ & `optimisticConfirmLegacyTransfer`) + Web Push + useRoomRealtime
      ├── room-switcher-sheet.tsx       # Sheet chuyển nhanh nhiều phòng (z-50, Sky-Ocean Blue active card + nút "+ Tạo hoặc tham gia phòng mới" dẫn sang /onboarding)
      ├── room-top-header.tsx           # Header dùng chung cho cả 4 tab trong layout.tsx: bộ chuyển phòng + pill chuyển kỳ tháng (tự ẩn ở /settings) + nút bật/tắt nhạc nền 1 chạm (Volume2 / VolumeX)
      ├── expense/
      │   ├── amount-calculator-dock.tsx # Bàn phím máy tính dock đáy màn hình (5x4: 7-8-9 ÷ AC / 4-5-6 × Del / 1-2-3 − [=/OK] / 0-00 + [=/OK]) tự mở khi chạm ô Số tiền
      │   ├── expense-sheet.tsx         # Sheet thêm chi tiêu, tiêu đề và thẻ lịch nhỏ nằm ngang cùng hàng (mặc định hôm nay, cho phép ngày quá khứ, giữ ngày trong offline draft), chống bấm đúp, timeout 15s, máy tính & quick amounts
      │   └── expense-detail-modal.tsx  # Chi tiết khoản chi: Trả ngay lẻ / Duyệt / Hoàn tác, xóa cứng/mềm (tự khóa khi `!isOnline` kèm thông báo) + Nhật ký minh bạch
      ├── payment/
      │   ├── payment-sheet.tsx         # Hỗ trợ lẻ, gộp & trả bù trừ (`amountOverride`, `pairwiseSummary`, `onSubmitClaim`, `submitInFlightRef` lock + khóa xác nhận khi `!isOnline`); 4 tab Ngân hàng / MoMo / ZaloPay / Tiền mặt
      │   ├── qr-info-card.tsx          # Toggle Xem/Ẩn QR + fallback QRCodeCanvas + copy từng dòng
      │   └── bank-app-grid.tsx         # Grid 12 app ngân hàng
      └── room/
          ├── cycle-switcher-sheet.tsx  # Bottom Sheet (z-50) danh sách settlement_cycles (Sky-Ocean Blue kỳ đang chọn, badge "Hiện tại", chấm cam kỳ cũ còn nợ)
          ├── category-detail-sheet.tsx # Liquid Glass Bottom Sheet chi tiết từng khoản thuộc nhóm chi tiêu (dùng usePagination + LoadMoreButton + mở ExpenseDetailModal)
          └── settings/
              ├── room-settings-view.tsx # Cài đặt phòng (tiêu đề gọn "Cài đặt phòng", khóa "Rời phòng này" khi `!isOnline`): mã mời, thành viên, hồ sơ nhận tiền, tạm vắng, thông báo đẩy, "Rời phòng này" & "Đăng xuất"
              ├── room-invite-card.tsx   # Đổi tên phòng (`renameInFlightRef` + timeout 15s + khóa khi `!isOnline`) & chia sẻ mã mời
              ├── room-members-card.tsx
              ├── profile-settings-form.tsx # Hồ sơ cá nhân thu gọn/mở rộng; chỉ hiện nút lưu khi tên/ngân hàng/STK có thay đổi chuẩn hóa (`inFlightRef` + timeout 15s)
              ├── away-mode-card.tsx # Thẻ tạm vắng riêng, lưu bật/tắt và ngày dự kiến quay lại độc lập
              ├── push-settings-card.tsx # Bật/tắt & test Web Push (khóa khi `!isOnline`)
              └── leave-room-modal.tsx   # Rời phòng (`inFlightRef` + timeout 15s + khóa khi `!isOnline`)
```

---

## 3. Hệ thống giao diện & Bảng màu Fintech Liquid Glass

1. **Header dùng chung trên mọi tab (`src/components/room-top-header.tsx`, `src/components/offline-banner.tsx`, `src/app/room/[roomId]/layout.tsx`):**
   - `RoomTopHeader` đặt trực tiếp bên trong `RoomDataProvider` ở `layout.tsx` (`relative z-40 px-4 pt-5 pb-2`): bên trái là nút chuyển phòng (`{room.name}` + badge số phòng + `⌄` + `{activeMemberCount} thành viên • Sổ trọ trực tuyến`), bên phải gồm pill chuyển kỳ tháng (`Tháng MM/YYYY` + chấm cam kỳ cũ còn tồn + `⌄`, tự ẩn khi ở `/settings`) và nút tròn bật/tắt nhạc nền 1 chạm (`w-9 h-9 rounded-full`, `VolumeX` xám khi tắt / `Volume2` xanh dương `bg-blue-500/12 ring-blue-500/30 text-blue-600` khi bật).
   - Ngay dưới `RoomTopHeader` là `<OfflineBanner />` hiển thị khi mất mạng và toast 2 giây khi kết nối lại.
   - Bấm tên phòng mở `RoomSwitcherSheet` (`z-50`, có nút `"+ Tạo hoặc tham gia phòng mới"` dẫn sang `/onboarding`); bấm pill tháng mở `CycleSwitcherSheet` (`z-50`).
   - Cả 4 route con dùng `pt-2`; Sổ chợ, Chốt sổ và Thống kê không có `<header>` tiêu đề phụ riêng, còn Cài đặt phòng giữ tiêu đề gọn `"Cài đặt phòng"` ngay trên `RoomInviteCard`.
2. **Bảng màu CTA đồng bộ thuần Sky / Ocean Blue & Teal-Emerald (Không dùng `violet`, `purple`, `indigo`, hoặc nút đen `bg-slate-900`):**
   - **Sky / Ocean Blue (`from-sky-500 to-blue-600` & `from-sky-500 via-blue-600 to-blue-700`):**
     - `from-sky-500 to-blue-600`: `"Trả gộp ngay →"`, `"Trả bù trừ →"`, `"Đề nghị chốt hòa"`, `"Về {openCycleLabel}"`, `"Xem ngay"`, `"Xóa bộ lọc"`, `"Gửi ngay"`, `"Tạo hoặc tham gia phòng mới"`, `"Xác nhận hoàn tác"`, ô tháng đang chọn trong `MonthPicker`, thẻ kỳ đang chọn trong `CycleSwitcherSheet`, icon phòng đang chọn trong `RoomSwitcherSheet`, chip người ứng tiền & nút về kỳ đang mở trong `ExpenseSheet`.
     - `from-sky-500 via-blue-600 to-blue-700`: các CTA chính (`+ Thêm chi tiêu`, `Thanh toán gộp`, Tab Segmented Control, `Trả ngay`, `Lưu ảnh QR`, `Lưu khoản chi`).
   - **Teal-Emerald (`from-teal-600 to-emerald-600`):** `"Duyệt ngay →"` ở Sổ chợ, `"Chốt đã nhận"` / `"Xác nhận chốt hòa"` / `"Hoàn tất"` trên `PairwiseNettingCard`, `"Xác nhận đã nhận"` (duyệt gộp & duyệt trực tiếp trên `CollectTab` và `ExpenseDetailModal`).
   - **Chip lọc (`SearchFilterBar`):** dải cuộn ngang dùng `-mx-1 -my-1 px-1 py-1.5` kèm `ring-1 ring-inset` để không bị cắt lẹm viền/bóng; active `bg-blue-600 text-white`, inactive `bg-white/85 text-slate-600`.
   - **Thanh điều hướng dưới cùng (`src/components/room-bottom-nav.tsx`, `src/app/globals.css`):** container scrim gradient đáy màn hình + `.glass-dock` + Sky-Ocean Blue active pill (`rgba(14, 165, 233, 0.95) -> rgba(37, 99, 235, 0.96)`), nội dung trang giữ `pb-32`, nền `.app-backdrop` dùng các quầng radial thuần xanh dương/sky (`rgba(59, 130, 246, 0.24)`, `rgba(14, 165, 233, 0.2)`, `rgba(37, 99, 235, 0.24)`).
3. **Số tiền, Căn thẳng cột & Bảng màu Sky + Slate:**
   - Tiền dương / sắp thu (`+`): `text-teal-600 font-bold tabular-nums`; tiền nợ / cần trả: `text-rose-600 font-bold tabular-nums`; tổng khoản chi: `text-slate-900 font-bold tabular-nums`.
   - Trong `ExpenseDetailModal`: cột bên phải cố định chiều rộng (`w-17 flex items-center justify-end gap-1.5`) giúp toàn bộ số tiền thẳng hàng.
   - Các nút bật/tắt trong cài đặt dùng `button` với `role="switch"`, cùng kích thước và trạng thái; bộ chọn ngày dùng `DatePicker` dạng lịch riêng thay cho input ngày native; thẻ lịch chi tiêu nhỏ gọn và căn giữa để tránh tràn trên iOS Safari.

---

## 4. Cơ chế cốt lõi BẤT KHẢ XÂM PHẠM

1. **Bảo mật, Chống spam, Nhật ký minh bạch tinh gọn & Dọn dữ liệu (`supabase/schema.sql`, `src/lib/supabase/room-service.ts`, `src/hooks/use-expense-detail.ts`, `src/components/expense/expense-detail-modal.tsx`):**
   - **RPC `cleanup_abandoned_rooms()`:** xóa vĩnh viễn các phòng không còn thành viên hoạt động (`left_at IS NULL`) quá **30 ngày**, gọi tự động trong `create_room_with_owner` và `join_room_by_code`.
   - **RPC `create_expense_with_splits`:** chống spam tối đa **30 khoản / 5 phút** mỗi phòng; khởi tạo chung mốc `v_now := now()` cho `expenses.created_at` và phần split của `p_paid_by` (`status = 'confirmed'`, `paid_at = v_now`, `confirmed_at = v_now`) + ghi `'create'` vào `expense_audit_logs`.
   - **RPC `update_split_payment_status`:** cấm thao tác split của `paid_by`; khi `'confirm'` luôn điền `paid_at = COALESCE(paid_at, now())` cùng `confirmed_at = now()`; chỉ ghi audit log (`action = 'update'`, `event = 'reset_confirmed'`, `amount`, `target_member_id`, `target_name`) khi `paid_by` hoàn tác `'confirmed'` → `'unpaid'` và gửi Web Push hoàn tác thanh toán.
   - **RPC `settle_pairwise_net_splits`:** xác thực thành viên hoạt động trong phòng, kiểm tra toàn bộ `p_split_ids` thuộc phòng và chỉ nằm giữa 2 thành viên đối ứng (`v_is_tie := v_actor_receivable = v_actor_payable`):
     - Khi `p_action = 'claim'`: cho phép người nợ ròng (hoặc bất kỳ bên nào trong trường hợp hòa 0đ nếu chưa có split `'claimed'`) đánh dấu `'claimed'` các khoản chiều mình nợ.
     - Khi `p_action = 'confirm'`: nếu chênh lệch `> 0`, chỉ người nhận ròng được chốt đồng bộ toàn bộ `p_split_ids` cả 2 chiều sang `'confirmed'`; nếu hòa `0đ`, chỉ thành viên đối ứng (không phải người đã bấm `claim`) mới được xác nhận hoàn tất cả 2 chiều sang `'confirmed'` (`paid_at = COALESCE(paid_at, now())`, `confirmed_at = now()`). DB constraint chuẩn hóa trạng thái `expense_splits` đã chốt là `'confirmed'`.
   - **RPC `soft_delete_expense(p_expense_id UUID)`:** chỉ `paid_by` hoặc `admin` được xóa trong kỳ `'open'` khi chưa có thành viên khác `'claimed'`/`'confirmed'`; tự động xóa cứng nếu tạo `< 10 phút`, ngược lại xóa mềm (`deleted_at = now()`) + ghi `'delete'` vào `expense_audit_logs`.
   - **UI `ExpenseDetailModal` & `useExpenseDetail`:** dùng chung tại Sổ chợ, Chốt sổ và Thống kê (`CategoryDetailSheet`); tự reload `fetchExpenseAuditLogs` ngay sau khi `handleSplitAction` thành công để log hoàn tác (kèm chấm `bg-rose-500`) hiển thị tức thì.
2. **Bù trừ công nợ theo cặp & Chốt hòa `0đ` 2 bước (`computePairwiseNetDebts`, `PairwiseNettingCard`, `PaymentSheet`, `settlement_transfers`):**
   - `computePairwiseNetDebts(expenses, [splits,] members)` trong `src/lib/finance.ts` gom mọi `expense_splits` chưa `'confirmed'` giữa từng cặp `(A, B)`, tính `grossFromOwes` và `grossToOwes`, giữ lại cả cặp `netAmount === 0` khi 2 chiều đều `> 0` (`isTie: true`), và đóng gói toàn bộ `splitIdsToSettle` thuộc **cả 2 chiều** kèm `fromSplitIds`, `toSplitIds`, `fromPayItems`, `toPayItems`.
   - Khi có chênh lệch (`!isTie`): `PairwiseNettingCard` hiển thị `"A chuyển cho B Xđ"` + `"Đã cấn trừ grossA - grossB"`, mở `PaymentSheet` đúng phần chênh lệch ròng (`amountOverride`), hoặc người nhận bấm `"Chốt đã nhận"` để đóng cả 2 chiều.
   - Khi hòa nhau (`isTie === true`): hiển thị nhãn `"Hòa nhau 0đ"` + `"Đã cấn trừ grossA - grossB"`. Nếu chưa ai `'claimed'`, cả A và B thấy nút `"Đề nghị chốt hòa"` (`p_action = 'claim'`); người đã bấm thấy `"Đã bấm chốt hòa • Chờ [Tên] xác nhận"`; người đối ứng thấy nút `"Xác nhận chốt hòa"` (`p_action = 'confirm'`) để chốt sạch 2 chiều.
   - Tương thích ngược với bảng `settlement_transfers`: `fetchTransfersForCycle` tải các lệnh chuyển khoản cũ của kỳ đang xem và `optimisticConfirmLegacyTransfer` cho phép xác nhận hoàn tất lệnh cũ đồng thời gạch nợ cặp split tương ứng nếu còn tồn.
3. **Xử lý Mất mạng & Mạng yếu (`useNetworkStatus`, `OfflineBanner`, `src/lib/offline.ts`, `public/sw.js`):**
   - **Nguyên tắc đối soát nhóm:** Không tự động ghi giao dịch tài chính ngầm lúc mất mạng để tránh xung đột số dư.
   - **Network Status Guard:** `useNetworkStatus` theo dõi `navigator.onLine` + sự kiện `online` / `offline`, tự động gọi `refreshRoomData()` khi chuyển từ `offline` → `online`, hiện `<OfflineBanner />` (`"Đang ngoại tuyến • Chỉ xem được dữ liệu gần nhất"`) và toast `"Đã kết nối lại mạng"` (`2s`). Toàn bộ nút ghi/xác nhận/hoàn tác/xóa/rời phòng đều `disabled` khi `!isOnline`.
   - **Double-Submit Lock & Timeout 15 giây:** Mọi form/action gọi RPC (`RoomDataProvider`, `ExpenseSheet`, `PaymentSheet`, `SettleView`, `useExpenseDetail`, `ProfileSettingsForm`, `LeaveRoomModal`, `RoomInviteCard`) khóa đồng bộ ngay đầu hàm bằng `useRef(false)` trước `setState` và bọc RPC trong `withRpcTimeout(..., 15_000)`. Nếu quá 15s, tự nhả loading, báo `"Mạng yếu hoặc phản hồi chậm. Vui lòng kiểm tra lại Sổ chợ trước khi thử lại để tránh ghi trùng."` và gọi `refreshRoomData()` đối chiếu dữ liệu thật trên server.
   - **Offline Read Cache (`room_cache_${roomId}`):** Mỗi lần tải/đồng bộ thành công trong `RoomDataProvider`, lưu bản sao đọc nhanh (`room`, `members`, `cycles`, `expenses`, `expensesByCycleId`, `transfers`, `transfersByCycleId`) vào `localStorage` để mở xem bình thường khi mất mạng hoặc fetch lỗi.
   - **Offline Draft Queue (`room_offline_drafts_${roomId}`):** Khi `!isOnline` trong `ExpenseSheet`, nút chính đổi sang `"Lưu nháp trên máy"`. Khi có mạng lại, `RoomDashboard` lưu cả ngày chi `spentAt` (kể cả ngày quá khứ) trong draft rồi hiển thị thẻ nhắc `"Bạn có X khoản nháp chưa gửi • Gửi ngay"` (dùng chung `submitExpenseBatch` với timeout 15s) và chỉ xóa nháp sau khi gửi thành công.
   - **Service Worker (`public/sw.js`):** Giữ nguyên Web Push (`push` + `notificationclick`), đồng thời cache app shell/icons/manifest (`sotro-shell-v1`, Cache-first cho static assets và Network-first có fallback cho navigation) để mở PWA từ màn hình chính lúc sóng yếu không bị màn hình trắng.
4. **Trình phát nhạc nền 1 chạm (`src/components/music-provider.tsx`, `src/components/room-top-header.tsx`, `public/music/`):**
   - Phát trực tiếp qua `HTMLAudioElement` trỏ tới `/music/ambient.mp3` (`loop = true`, `preload = 'auto'`), bọc trong `src/app/room/[roomId]/layout.tsx` để giữ nhạc liên tục qua cả 4 tab.
   - Fade-in mượt `0 → 0.35` trong ~`350ms` khi bật và fade-out `→ 0` trong ~`250ms` trước khi `audio.pause()` khi tắt; lưu `localStorage` (`"sotro_ambient_music_enabled"`, mặc định `false`) qua `useSyncExternalStore`.
   - Khi `isEnabled === true` lúc tải trang nhưng bị chặn autoplay (`NotAllowedError` trên iOS Safari/browser), giữ trạng thái bật và tự gắn listener 1 lần (`pointerdown` / `keydown`) để kích hoạt phát ở lần chạm đầu tiên; tích hợp `navigator.mediaSession` (`title: "Nhạc nền Sổ Trọ"`, hỗ trợ nút `play`/`pause`).
   - Khi chưa có file `public/music/ambient.mp3`, mọi lỗi `audio.onerror` và `audio.play().catch(...)` được xử lý an toàn không gây crash hay Unhandled Rejection và tự đưa nút về trạng thái tắt; `src/proxy.ts` loại trừ `music/` và file âm thanh khỏi auth middleware.
5. **Realtime 2 lớp (`src/hooks/use-room-realtime.ts`):**
   - Luôn gọi `getSession()` + `setAuth(session.access_token)` trước khi subscribe `room-sync-${roomId}` (`broadcast` `room_sync` + `postgres_changes`).
6. **Tự động chuyển tháng VN (`UTC+7`), Dọn rác 30 ngày & Chuyển kỳ xem lại (`src/lib/date.ts`, `ensure_current_month_cycle`, `CycleSwitcherSheet`):**
   - `ensure_current_month_cycle` chỉ tự rollover khi tháng VN thực tế mới hơn kỳ đang mở, đồng thời xóa vĩnh viễn các khoản đã xóa mềm `> 30 ngày`; `RoomDataProvider` giữ `selectedCycleId` đồng bộ mọi tab.
7. **Phân trang & Daily Accordion dùng chung (`usePagination`, `useDailyAccordion`, `DailyGroupSection`, `SearchFilterBar`, `LoadMoreButton`):**
   - **Sổ chợ & Chốt sổ -> Đã xong:** lọc/tìm & phân trang 15 mục/lượt **trước** khi gọi `groupItemsByVNDay` (UTC+7); mặc định mở 3 ngày gần nhất và thu gọn từ ngày thứ 4 (tự mở khi đang tìm kiếm).
   - **Chốt sổ (`Cần trả` & `Chờ thu`):** thu gọn tối đa 5 khoản mỗi thẻ đối tác qua `GroupOverflowFooter` (vẫn tính tổng & chọn gộp 100%).
8. **Cô lập phiên đăng nhập & Cache:**
   - `<RoomDataProvider key={`${roomId}:${user.id}`}>`, hard navigation khi login/logout, `src/proxy.ts` copy cookies khi redirect và dọn cookie `sb-*` khi token chết.
9. **Phân loại nhóm chi tiêu, VietQR/MoMo/ZaloPay, Thanh toán gộp & Web Push:**
   - `src/lib/categories.ts`, MoMo BIN `971025`, ZaloPay BIN `971101`, nhập nhiều món & duyệt/trả gộp 1 Push theo người.
10. **Hạ tầng Vercel & Safe-Area iOS:**
    - `vercel.json` (`sin1`, cron `/api/keep-alive`), `.app-backdrop` fixed full-viewport, `viewportFit: "cover"`.

---

## 5. Hướng dẫn mở rộng tính năng mới theo kiến trúc chuẩn

- **Thêm trường dữ liệu / nhóm chi tiêu mới:**
  1. Cập nhật type trong `src/types/room.ts` (`src/types/index.ts`) & `src/lib/categories.ts`.
  2. Cập nhật RPC/query trong `supabase/schema.sql` và `src/lib/supabase/room-service.ts`.
- **Thêm nghiệp vụ tính toán / ngày giờ / định dạng:**
  - Mọi xử lý múi giờ Việt Nam (`UTC+7`) đặt trong `src/lib/date.ts`.
  - Mọi định dạng tiền tệ, tên hiển thị (`formatMemberName`), nhãn phương thức (`PAYMENT_METHOD_LABELS`) đặt trong `src/lib/format.ts`.
  - Mọi tính toán số dư, công nợ, bù trừ theo cặp (`computePairwiseNetDebts`), thống kê và tác động cá nhân (`getExpensePersonalImpact`) đặt thành pure function trong `src/lib/finance.ts`.
  - Mọi helper timeout RPC / cache / nháp offline đặt trong `src/lib/offline.ts`, gửi chi tiêu dùng chung qua `src/lib/expense-submit.ts`.
- **Thêm UI / tab / modal mới:**
  - Tái sử dụng UI primitives trong `src/components/ui/` (`SearchFilterBar`, `DailyGroupSection`, `LoadMoreButton`, `MonthPicker`) và custom hooks trong `src/hooks/` (`usePagination`, `useDailyAccordion`, `useExpenseDetail`, `useCopyFeedback`, `useIsClient`, `useNetworkStatus`, `usePushNotifications`, `useRoomRealtime`).
  - Sub-components riêng theo từng route đặt gọn trong `src/app/room/[roomId]/.../_components/`, mỗi file đảm nhận 1 trách nhiệm rõ ràng và tránh `ref.current` trong render hoặc `setState` đồng bộ trong `useEffect`.
- **Sau khi hoàn tất thay đổi:** Chạy `npx next typegen && npx tsc --noEmit && npm run lint && npm run build`, đảm bảo exit code 0 rồi cập nhật lại `AGENTS.md`.
