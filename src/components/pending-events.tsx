"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { PENDING_EVENT_COOKIE, isAnalyticsEvent } from "@/lib/analytics-events";
import { trackEvent } from "@/lib/track";

// Envía (una sola vez) el evento que el servidor dejó en la cookie "lemy_evt" y la borra.
export function PendingEvents() {
  const pathname = usePathname();
  useEffect(() => {
    try {
      const match = document.cookie.split("; ").find((c) => c.startsWith(`${PENDING_EVENT_COOKIE}=`));
      if (!match) return;
      document.cookie = `${PENDING_EVENT_COOKIE}=; path=/; max-age=0`;
      const parsed = JSON.parse(decodeURIComponent(match.slice(PENDING_EVENT_COOKIE.length + 1))) as {
        n?: unknown;
        p?: Record<string, unknown>;
      };
      if (isAnalyticsEvent(parsed.n)) trackEvent(parsed.n, parsed.p);
    } catch {
      // cookie inválida: se ignora
    }
  }, [pathname]);
  return null;
}
