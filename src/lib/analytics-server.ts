import { cookies } from "next/headers";
import {
  PENDING_EVENT_COOKIE,
  sanitizeEventProps,
  type AnalyticsEventName,
} from "@/lib/analytics-events";

// Deja un evento "pendiente" para que el navegador lo envíe al cargar la siguiente
// página (ver components/pending-events.tsx). Solo desde acciones de servidor o
// route handlers (ahí sí se pueden escribir cookies).
export async function queueEvent(name: AnalyticsEventName, props?: Record<string, unknown>) {
  try {
    const jar = await cookies();
    const value = JSON.stringify({ n: name, p: sanitizeEventProps(name, props) });
    jar.set(PENDING_EVENT_COOKIE, encodeURIComponent(value), { path: "/", maxAge: 120, sameSite: "lax" });
  } catch {
    // La medición es opcional.
  }
}
