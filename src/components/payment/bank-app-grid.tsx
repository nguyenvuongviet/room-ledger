"use client";

import { SENDER_BANK_APPS } from "@/lib/banks";
import { useState } from "react";

interface BankAppGridProps {
  selectedCode: string;
  onSelect: (vietqrCode: string) => void;
}

export function BankAppGrid({ selectedCode, onSelect }: BankAppGridProps) {
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Chọn app ngân hàng trên máy bạn
      </p>
      <div className="grid grid-cols-4 gap-1.5">
        {SENDER_BANK_APPS.slice(0, 12).map((app) => {
          const active = selectedCode === app.vietqrCode;
          const showLogo = Boolean(app.logo) && !failedLogos[app.vietqrCode];
          return (
            <button
              key={app.vietqrCode}
              type="button"
              onClick={() => onSelect(app.vietqrCode)}
              className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition-all duration-200 active:scale-[0.97] ${
                active
                  ? "border-[#007AFF] bg-sky-500/15 text-[#0066D6] shadow-2xs"
                  : "border-white/80 bg-white/70 text-slate-600 hover:bg-white"
              }`}
            >
              {showLogo ? (
                /* External bank CDN logo */
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={app.logo}
                  alt={app.shortName}
                  loading="lazy"
                  onError={() =>
                    setFailedLogos((prev) => ({
                      ...prev,
                      [app.vietqrCode]: true,
                    }))
                  }
                  className="h-5 w-auto max-w-full object-contain"
                />
              ) : (
                <p className="text-[11px] font-bold">{app.code}</p>
              )}
              <p className="mt-1 w-full truncate text-[10px] font-medium opacity-85">
                {app.shortName}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
