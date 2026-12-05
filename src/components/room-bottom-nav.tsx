"use client";

import { ArrowLeftRight, BarChart3, ReceiptText, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface RoomBottomNavProps {
  roomId: string;
}

export function RoomBottomNav({ roomId }: RoomBottomNavProps) {
  const pathname = usePathname();
  const base = `/room/${roomId}`;

  const items = [
    {
      href: base,
      label: "Sổ chợ",
      icon: ReceiptText,
      isActive: pathname === base,
    },
    {
      href: `${base}/settle`,
      label: "Chốt sổ",
      icon: ArrowLeftRight,
      isActive: pathname.startsWith(`${base}/settle`),
    },
    {
      href: `${base}/stats`,
      label: "Thống kê",
      icon: BarChart3,
      isActive: pathname.startsWith(`${base}/stats`),
    },
    {
      href: `${base}/settings`,
      label: "Phòng",
      icon: Settings,
      isActive: pathname.startsWith(`${base}/settings`),
    },
  ];

  return (
    <nav
      aria-label="Điều hướng phòng"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-linear-to-t from-[#eef4fc] via-[#eef4fc]/80 to-transparent pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto mx-auto w-[calc(100%-24px)] max-w-105">
        <div className="glass-dock grid grid-cols-4 items-center gap-1 rounded-[28px] p-1.5">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                style={
                  item.isActive
                    ? {
                        background:
                          "linear-gradient(135deg, rgba(14, 165, 233, 0.95) 0%, rgba(37, 99, 235, 0.96) 100%)",
                        boxShadow:
                          "0 6px 20px rgba(37, 99, 235, 0.32), inset 0 1px 1px rgba(255, 255, 255, 0.55)",
                      }
                    : undefined
                }
                className={`flex h-13.5 flex-col items-center justify-center gap-0.5 rounded-[22px] text-[11px] transition-all duration-150 active:scale-95 ${
                  item.isActive
                    ? "font-semibold text-white"
                    : "font-medium text-slate-600 hover:bg-slate-900/5 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    item.isActive ? "stroke-[2.25]" : "stroke-[1.9]"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
