"use client";

import { useEffect } from "react";
import { trackEvent } from "@/lib/track";

// Evento de búsqueda: solo la categoría elegida (especialidad). Si la persona
// escribió texto libre se manda "texto_libre", nunca lo que escribió.
export function TrackSearch({ motivo }: { motivo: string }) {
  useEffect(() => {
    if (motivo) trackEvent("busqueda_realizada", { motivo });
  }, [motivo]);
  return null;
}
