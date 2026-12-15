"use server";

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logAdminAction } from "@/lib/admin-audit";
import { confirmAppointmentAndCreateEvent } from "@/lib/appointment-confirm";

// Herramienta del admin: crea el evento de Google (con Meet) de una cita ya confirmada que no lo
// tiene y manda los avisos de confirmación normales al paciente y al terapeuta. Sirve cuando una
// cita se corrigió a mano (p. ej. un pago tardío) y se saltó el flujo automático.

export async function recoverAppointment(appointmentId: string): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "No autorizado." };
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (me?.role !== "admin") return { ok: false, message: "No autorizado." };

  const id = appointmentId.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { ok: false, message: "Escribe el ID completo de la cita." };

  const db = createServiceClient();
  const { data: a } = await db
    .from("appointments")
    .select("status, scheduled_at, google_calendar_event_id, therapist_id")
    .eq("id", id)
    .maybeSingle();
  if (!a) return { ok: false, message: "No encontré esa cita." };
  if (a.status !== "confirmed" && a.status !== "pending_payment") return { ok: false, message: `La cita está "${a.status}"; solo se recuperan citas confirmadas.` };
  if (a.google_calendar_event_id) return { ok: false, message: "Esa cita ya tiene evento en Google Calendar." };
  if (new Date(a.scheduled_at as string).getTime() < Date.now()) return { ok: false, message: "Esa cita ya pasó." };

  const { data: t } = await db.from("therapists").select("google_calendar_connected").eq("id", a.therapist_id as string).maybeSingle();
  if (!t?.google_calendar_connected) return { ok: false, message: "El terapeuta no tiene Google Calendar conectado; no se puede crear el evento." };

  const done = await confirmAppointmentAndCreateEvent(id, { recover: true });
  if (!done) return { ok: false, message: "No se pudo completar. Revisa los registros de Vercel." };

  const { data: after } = await db.from("appointments").select("google_calendar_event_id").eq("id", id).maybeSingle();
  await logAdminAction({ actorId: user.id, action: "recover_appointment", targetId: null, details: { appointmentId: id, googleEvent: Boolean(after?.google_calendar_event_id) } });
  return after?.google_calendar_event_id
    ? { ok: true, message: "Listo: se creó el evento en Google Calendar con Meet y se mandaron los avisos de confirmación." }
    : { ok: true, message: "Se mandaron los avisos, pero Google rechazó el evento (el terapeuta debe reconectar su calendario); quedó la sala de respaldo." };
}
