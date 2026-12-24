"use client";

import { track } from "@vercel/analytics";
import { isAnalyticsEvent, sanitizeEventProps, type AnalyticsEventName } from "@/lib/analytics-events";

// Envía un evento personalizado a Vercel Web Analytics (solo desde el navegador).
// Nunca debe romper la página: cualquier error se ignora.
export function trackEvent(name: AnalyticsEventName, props?: Record<string, unknown>) {
  try {
    if (!isAnalyticsEvent(name)) return;
    const clean = sanitizeEventProps(name, props);
    track(name, Object.keys(clean).length ? clean : undefined);
  } catch {
    // La medición es opcional.
  }
}
