"use client";

import type { ReactNode } from "react";
import { trackEvent } from "@/lib/track";
import type { AnalyticsEventName } from "@/lib/analytics-events";

// Envuelve un botón o enlace (aunque sea de una página de servidor) y manda un
// evento de medición al hacer clic. No cambia el diseño (display: contents).
export function TrackClick({
  event,
  props,
  children,
}: {
  event: AnalyticsEventName;
  props?: Record<string, string>;
  children: ReactNode;
}) {
  return (
    <span className="contents" onClickCapture={() => trackEvent(event, props)}>
      {children}
    </span>
  );
}
