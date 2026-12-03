"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useCopyFeedback(durationMs = 2000) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyText = useCallback(
    async (text: string, key = "default"): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        if (timerRef.current) {
          clearTimeout(timerRef.current);
        }
        timerRef.current = setTimeout(() => {
          setCopiedKey(null);
        }, durationMs);
        return true;
      } catch {
        return false;
      }
    },
    [durationMs],
  );

  return { copiedKey, copyText };
}
