// Motivos de cancelación de plan (encuesta de salida, opcional). Las claves
// nuevas son las del formulario actual; las "antiguas" siguen existiendo en la
// base de datos y se muestran con su etiqueta para no perder el historial.
export const CANCEL_REASONS = [
  { key: "precio", label: "Precio" },
  { key: "sin_tiempo_o_complicado", label: "No tengo tiempo o fue complicado" },
  { key: "sin_valor", label: "No le vi el valor" },
  { key: "otra_herramienta", label: "Ya uso otra herramienta" },
  { key: "esperaba_pacientes", label: "Esperaba pacientes nuevos" },
  { key: "problema_tecnico", label: "Problema técnico" },
  { key: "otro", label: "Otro" },
] as const;

const LEGACY_LABELS: Record<string, string> = {
  pocos_pacientes: "No me llegan suficientes pacientes (antiguo)",
  no_lo_uso: "No lo estoy usando (antiguo)",
  falta_funcion: "Me falta una función (antiguo)",
  otra_plataforma: "Me cambio a otra plataforma (antiguo)",
  pausa: "Hago una pausa en mi práctica (antiguo)",
};

export function isCancelReason(key: string): boolean {
  return CANCEL_REASONS.some((r) => r.key === key);
}

export function cancelReasonLabel(key: string): string {
  return CANCEL_REASONS.find((r) => r.key === key)?.label ?? LEGACY_LABELS[key] ?? key;
}
