// Revisa qué permisos de Google Calendar concedió realmente la persona al iniciar sesión.
//
// Google deja desmarcar permisos uno por uno en su pantalla de consentimiento. Si un terapeuta
// conecta su cuenta sin marcar el de calendario, Lemy guardaba el acceso igual y la cita quedaba
// sin evento (caso real, 13-dic-2026: error 403 "insufficient authentication scopes"). Esta
// revisión se hace ANTES de guardar el acceso, para avisar de inmediato en vez de fallar
// semanas después al confirmar una cita.

const WRITE = ["calendar.events.owned", "calendar.events", "calendar"];
const FREEBUSY = ["calendar.events.freebusy", "calendar.freebusy", "calendar.readonly", "calendar"];

const has = (granted: string[], names: string[]) => names.some((n) => granted.includes(`https://www.googleapis.com/auth/${n}`));

// true = permisos completos (o no se pudo verificar: se deja pasar para no bloquear por una falla de red).
export async function googleCalendarScopesOk(accessToken: string | null | undefined): Promise<boolean> {
  if (!accessToken) return true;
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return true;
    const info = (await res.json()) as { scope?: string };
    const granted = (info.scope ?? "").split(/\s+/).filter(Boolean);
    if (granted.length === 0) return true;
    return has(granted, WRITE) && has(granted, FREEBUSY);
  } catch {
    return true;
  }
}
