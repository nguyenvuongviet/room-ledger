"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ReceiptText,
  ArrowLeftRight,
  BarChart3,
  Settings,
} from "lucide-react";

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
      className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-24px)] max-w-105 -translate-x-1/2"
    >
      <div
        className="glass-dock grid grid-cols-4 items-center gap-1 rounded-[28px] p-1.5"
        style={{
          background:
            "linear-gradient(135deg, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0.42) 100%)",
          backdropFilter: "blur(32px) saturate(220%)",
          WebkitBackdropFilter: "blur(32px) saturate(220%)",
          border: "1.5px solid rgba(255, 255, 255, 0.85)",
          boxShadow:
            "0 18px 42px -8px rgba(15, 23, 42, 0.24), 0 0 0 1px rgba(15, 23, 42, 0.06), inset 0 1.5px 1px rgba(255, 255, 255, 0.98), inset 0 -1px 1px rgba(255, 255, 255, 0.35)",
        }}
      >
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
                        "linear-gradient(135deg, rgba(0, 122, 255, 0.92) 0%, rgba(14, 165, 233, 0.88) 100%)",
                      boxShadow:
                        "0 6px 20px rgba(0, 122, 255, 0.35), inset 0 1px 1px rgba(255, 255, 255, 0.6)",
                    }
                  : undefined
              }
              className={`flex h-13.5 flex-col items-center justify-center gap-0.5 rounded-[22px] text-[11px] font-semibold transition-all duration-150 active:scale-95 ${
                item.isActive
                  ? "text-white"
                  : "text-slate-700 hover:bg-white/40 hover:text-slate-950"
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
    </nav>
  );
}
