"use client";

import { useRoomData } from "@/components/room-data-provider";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import { Bell, Send } from "lucide-react";

export function PushSettingsCard() {
  const { isOnline } = useRoomData();
  const {
    pushEnabled,
    pushSupported,
    iosNeedsInstall,
    pushDenied,
    pushLoading,
    pushTestStatus,
    pushError,
    togglePush,
    sendTestPush,
  } = usePushNotifications();

  return (
    <section className="glass-card p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#007AFF]/12 text-[#007AFF]">
            <Bell className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Thông báo trực tiếp
            </h2>
            <p className="text-xs text-slate-500">
              Nhận báo ngay khi có món mới hoặc xác nhận chuyển tiền
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={pushEnabled}
          aria-label="Bật thông báo trực tiếp"
          disabled={
            pushLoading || !pushSupported || iosNeedsInstall || !isOnline
          }
          onClick={() => void togglePush()}
          className="inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed"
        >
          <span
            aria-hidden="true"
            className={`relative block h-7 w-12 rounded-full transition-colors after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:duration-200 ${
              pushEnabled ? "bg-blue-500 after:translate-x-5" : "bg-slate-300"
            } ${pushLoading || !pushSupported || iosNeedsInstall || !isOnline ? "opacity-60" : ""}`}
          />
        </button>
      </div>

      {iosNeedsInstall && (
        <div className="mt-3 rounded-2xl border border-sky-200/80 bg-sky-50/90 p-3 text-xs text-sky-900">
          Trên iPhone, bấm nút <strong>Chia sẻ</strong> →{" "}
          <strong>&lsquo;Thêm vào Màn hình chính&rsquo;</strong>, sau đó mở{" "}
          <strong>&lsquo;Sổ trọ&rsquo;</strong> từ màn hình chính để bật thông
          báo.
        </div>
      )}

      {!iosNeedsInstall && pushDenied && (
        <div className="mt-3 rounded-2xl border border-orange-200/80 bg-orange-50/90 p-3 text-xs text-orange-800">
          Quyền thông báo đang bị chặn. Vui lòng mở{" "}
          <strong>Cài đặt trình duyệt / Trang web</strong> và cho phép{" "}
          <strong>Thông báo</strong> để bật lại.
        </div>
      )}

      {!iosNeedsInstall && !pushSupported && (
        <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-100/80 p-3 text-xs text-slate-600">
          Trình duyệt hiện tại chưa hỗ trợ Web Push Notification.
        </div>
      )}

      {pushError && (
        <div className="mt-3 rounded-2xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-700">
          {pushError}
        </div>
      )}

      {pushEnabled && (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            disabled={!isOnline}
            onClick={sendTestPush}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-sky-200/80 bg-sky-50/90 px-3.5 py-2.5 text-xs font-semibold text-[#0066D6] transition-all duration-200 hover:bg-sky-100/90 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{pushTestStatus || "Gửi thử thông báo ngay"}</span>
          </button>
        </div>
      )}
    </section>
  );
}
