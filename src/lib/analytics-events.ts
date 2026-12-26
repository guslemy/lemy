// Eventos de medición del embudo comercial (Vercel Web Analytics).
//
// REGLA DE ORO: ningún evento lleva nombres, correos, teléfonos ni respuestas de
// salud. Por eso aquí hay una lista cerrada de eventos y, para cada uno, las
// únicas propiedades permitidas; cualquier otra cosa se descarta antes de enviar.
// Funciona igual en servidor y navegador (sin imports de Next ni de Vercel).

export const ANALYTICS_EVENTS = {
  test_iniciado: [],
  test_completado: [], // jamás se envían las respuestas del test
  cta_crear_perfil: ["ubicacion"], // hero | seccion_terapeutas | footer | empezar | ...
  registro_completado: ["rol"], // terapeuta | paciente
  busqueda_realizada: ["motivo"], // solo la categoría elegida (o "texto_libre")
  agendar_click: ["perfil"], // slug público del perfil
  whatsapp_click: ["perfil"],
  compartir_perfil_click: ["perfil"],
  nav_terapeutas_click: ["ubicacion"], // header (computadora) | menu_movil (menú hamburguesa)
} as const;

export type AnalyticsEventName = keyof typeof ANALYTICS_EVENTS;

export type AnalyticsProps = Record<string, string>;

export function isAnalyticsEvent(name: unknown): name is AnalyticsEventName {
  return typeof name === "string" && Object.prototype.hasOwnProperty.call(ANALYTICS_EVENTS, name);
}

// Deja solo las propiedades permitidas para ese evento, como texto corto y simple.
export function sanitizeEventProps(name: AnalyticsEventName, props?: Record<string, unknown>): AnalyticsProps {
  const allowed: readonly string[] = ANALYTICS_EVENTS[name];
  const out: AnalyticsProps = {};
  for (const key of allowed) {
    const raw = props?.[key];
    if (typeof raw !== "string") continue;
    const clean = raw.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, "_").slice(0, 60);
    if (clean) out[key] = clean;
  }
  return out;
}

// Cookie corta con eventos que el servidor detecta (p. ej. registro completado en
// una acción de servidor) y que el navegador envía al cargar la siguiente página.
export const PENDING_EVENT_COOKIE = "lemy_evt";
