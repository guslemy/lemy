import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { getAccessToken, updateCalendarEvent, GoogleCalendarError } from "@/lib/google-calendar";
import { notifyAppointmentRescheduled } from "@/lib/notifications/instant";
import { googleEventDeleted, googleMoveConflict } from "@/lib/notifications/emailTemplates";

// Google Calendar → Lemy (solo plan Gestiona con Google conectado).
// Cada corrida del cron (15 min) revisa los eventos que cambiaron desde la última vez:
//  - hora movida en Google  → se reprograma la cita y se avisa al paciente
//    (si choca con otra cita, se regresa el evento a su hora y se avisa al terapeuta);
//  - evento borrado en Google → NO se cancela sola (podría implicar reembolso): se marca y se
//    pide al terapeuta decidir desde la pestaña Citas.
// Los cambios que hace la propia Lemy no generan bucles: solo se actúa cuando el evento difiere de
// la cita, y se ignoran eventos modificados hace menos de 2 min para no pisar un reagendado en curso.
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const SETTLE_MS = 2 * 60 * 1000;
const OVERLAP_MS = 5 * 60 * 1000;

type GEvent = { id: string; status?: string; updated?: string; start?: { dateTime?: string }; end?: { dateTime?: string } };

async function listChanged(accessToken: string, updatedMin: string): Promise<GEvent[]> {
  const out: GEvent[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 4; i++) {
    const qs = new URLSearchParams({ updatedMin, showDeleted: "true", singleEvents: "true", maxResults: "250" });
    if (pageToken) qs.set("pageToken", pageToken);
    const res = await fetch(`${EVENTS_URL}?${qs}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new GoogleCalendarError(`events.list falló: ${await res.text()}`, res.status);
    const data = (await res.json()) as { items?: GEvent[]; nextPageToken?: string };
    out.push(...(data.items ?? []));
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

export async function syncGoogleCalendars(): Promise<{ therapists: number; moved: number; deleted: number }> {
  const result = { therapists: 0, moved: 0, deleted: 0 };
  try {
    const supabase = createServiceClient();
    const { data: therapists } = await supabase
      .from("therapists")
      .select("id, display_name, google_sync_updated_min")
      .eq("google_calendar_connected", true)
      .eq("subscription_plan", "plus")
      .eq("subscription_status", "active");

    for (const t of therapists ?? []) {
      const therapistId = t.id as string;
      const runStart = Date.now();
      try {
        // Primera vez: se empieza a vigilar desde ahora.
        if (!t.google_sync_updated_min) {
          await supabase.from("therapists").update({ google_sync_updated_min: new Date(runStart).toISOString() }).eq("id", therapistId);
          continue;
        }
        const { data: refreshToken } = await supabase.rpc("get_google_refresh_token", { p_user_id: therapistId });
        if (!refreshToken) continue;
        const accessToken = await getAccessToken(refreshToken);
        const since = new Date(t.google_sync_updated_min as string).toISOString();
        const events = await listChanged(accessToken, since);
        result.therapists++;

        const ready = events.filter((e) => !e.updated || runStart - new Date(e.updated).getTime() >= SETTLE_MS);
        const ids = ready.map((e) => e.id);
        if (ids.length) {
          const { data: appts } = await supabase
            .from("appointments")
            .select("id, patient_id, scheduled_at, duration_min, modality, meeting_link, location_address, google_calendar_event_id, google_event_deleted_at")
            .eq("therapist_id", therapistId)
            .eq("status", "confirmed")
            .in("google_calendar_event_id", ids);
          const byEvent = new Map((appts ?? []).map((a) => [a.google_calendar_event_id as string, a]));

          for (const ev of ready) {
            const a = byEvent.get(ev.id);
            if (!a) continue;
            const oldMs = new Date(a.scheduled_at as string).getTime();
            if (oldMs < runStart) continue; // citas pasadas no se tocan

            if (ev.status === "cancelled") {
              if (!a.google_event_deleted_at) {
                await supabase.from("appointments").update({ google_event_deleted_at: new Date().toISOString() }).eq("id", a.id);
                result.deleted++;
                await notifyTherapist(supabase, therapistId, a.patient_id as string, a.id as string, oldMs, "deleted");
              }
              continue;
            }

            // Evento restaurado en Google → se limpia la marca.
            if (a.google_event_deleted_at) {
              await supabase.from("appointments").update({ google_event_deleted_at: null }).eq("id", a.id);
            }

            const startIso = ev.start?.dateTime;
            if (!startIso) continue; // evento de todo el día: se ignora
            const newMs = new Date(startIso).getTime();
            if (Math.abs(newMs - oldMs) < 60 * 1000 || newMs < runStart) continue;

            const durMs = (a.duration_min as number) * 60 * 1000;
            const { data: others } = await supabase
              .from("appointments")
              .select("id, scheduled_at, duration_min")
              .eq("therapist_id", therapistId)
              .in("status", ["confirmed", "pending_payment"])
              .neq("id", a.id)
              .gte("scheduled_at", new Date(newMs - 12 * 3600 * 1000).toISOString())
              .lte("scheduled_at", new Date(newMs + 12 * 3600 * 1000).toISOString());
            const clash = (others ?? []).some((o) => {
              const s = new Date(o.scheduled_at as string).getTime();
              const e = s + (o.duration_min as number) * 60 * 1000;
              return newMs < e && newMs + durMs > s;
            });

            if (clash) {
              try {
                await updateCalendarEvent({
                  accessToken,
                  eventId: ev.id,
                  startIso: new Date(oldMs).toISOString(),
                  endIso: new Date(oldMs + durMs).toISOString(),
                });
              } catch (err) {
                console.error("Sync Google: no se pudo regresar el evento en conflicto:", err);
              }
              await notifyTherapist(supabase, therapistId, a.patient_id as string, a.id as string, newMs, "conflict");
              continue;
            }

            const newIso = new Date(newMs).toISOString();
            const { error } = await supabase.from("appointments").update({ scheduled_at: newIso }).eq("id", a.id);
            if (error) continue;
            result.moved++;
            await notifyAppointmentRescheduled({
              appointmentId: a.id as string,
              therapistId,
              patientId: a.patient_id as string,
              newScheduledAtIso: newIso,
              durationMin: a.duration_min as number,
              modality: a.modality === "presencial" ? "presencial" : "online",
              meetingLink: a.meeting_link as string | null,
              address: a.location_address as string | null,
            });
          }
        }
        // Ventana con traslape para no perder cambios que aún no "asentaban".
        await supabase
          .from("therapists")
          .update({ google_sync_updated_min: new Date(runStart - OVERLAP_MS).toISOString() })
          .eq("id", therapistId);
      } catch (err) {
        if (err instanceof GoogleCalendarError && err.invalidGrant) {
          await supabase.from("therapists").update({ google_calendar_connected: false }).eq("id", therapistId);
        } else {
          console.error("Sync Google → Lemy falló para un terapeuta:", err);
        }
      }
    }
  } catch (err) {
    console.error("Sync Google → Lemy:", err);
  }
  return result;
}

async function notifyTherapist(
  supabase: ReturnType<typeof createServiceClient>,
  therapistId: string,
  patientId: string,
  appointmentId: string,
  whenMs: number,
  kind: "deleted" | "conflict"
) {
  try {
    const [{ data: th }, { data: pt }, email] = await Promise.all([
      supabase.from("therapists").select("display_name").eq("id", therapistId).maybeSingle(),
      supabase.from("profiles").select("full_name").eq("id", patientId).maybeSingle(),
      emailOf(supabase, therapistId),
    ]);
    const when = new Intl.DateTimeFormat("es-MX", {
      timeZone: "America/Mexico_City",
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(whenMs));
    const params = {
      name: (th?.display_name as string | undefined) ?? "",
      patientName: (pt?.full_name as string | undefined) ?? "tu paciente",
      whenLabel: when,
    };
    const { subject, html } = kind === "deleted" ? googleEventDeleted(params) : googleMoveConflict(params);
    await dispatch({
      supabase,
      type: kind === "deleted" ? "google_event_deleted" : "google_move_conflict",
      relatedId: `${appointmentId}-${kind}-${Math.floor(Date.now() / 3600000)}`,
      recipientId: therapistId,
      email,
      phone: null,
      subject,
      html,
      emailOnly: true,
      push: { title: "Cambio en tu Google Calendar", body: subject, url: "/dashboard?tab=citas" },
    });
  } catch (err) {
    console.error("Sync Google: error avisando al terapeuta:", err);
  }
}
