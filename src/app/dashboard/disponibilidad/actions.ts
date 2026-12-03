"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function requireTherapist() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "therapist") redirect("/dashboard");

  return { supabase, user };
}

export async function addAvailabilitySlot(formData: FormData) {
  const { supabase, user } = await requireTherapist();

  // Varios días a la vez (2026-10-15): el formulario manda un day_of_week por
  // cada día marcado. El mismo bloque de horas se aplica a todos.
  const days = [
    ...new Set(formData.getAll("day_of_week").map((v) => Number(v))),
  ].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  const start_time = String(formData.get("start_time") || "");
  const end_time = String(formData.get("end_time") || "");
  // Desde el asistente de bienvenida se regresa ahí, no al panel.
  const fromWizard = formData.get("return_to") === "bienvenida";

  if (days.length === 0 || !start_time || !end_time || start_time >= end_time) {
    redirect(fromWizard ? "/bienvenida?error=horario" : "/dashboard?tab=disponibilidad&disp_error=1");
  }

  // Horas como "HH:MM" para poder comparar texto contra texto (la base de
  // datos devuelve "HH:MM:SS").
  const newStart = start_time.slice(0, 5);
  const newEnd = end_time.slice(0, 5);

  // Reemplazo de cruces (pedido de Gustavo): si el nuevo bloque se encima con
  // alguno que ya existe ese día, el nuevo manda y los viejos que chocan se
  // borran — así no quedan 9–14 y 9–17 a la vez (que duplicaba los horarios
  // ofrecidos al paciente). Dos bloques que solo se tocan en el borde
  // (12:00 termina, 12:00 empieza) NO cuentan como cruce.
  const { data: existing } = await supabase
    .from("availability_slots")
    .select("id, start_time, end_time")
    .eq("therapist_id", user.id)
    .eq("is_recurring", true)
    .in("day_of_week", days);

  const conflictIds = (existing ?? [])
    .filter((s) => String(s.start_time).slice(0, 5) < newEnd && String(s.end_time).slice(0, 5) > newStart)
    .map((s) => s.id as string);

  // Primero se inserta lo nuevo y solo después se borra lo que chocaba: si el
  // insert falla, no se pierde nada de lo que ya había.
  const { error: insertError } = await supabase.from("availability_slots").insert(
    days.map((day_of_week) => ({
      therapist_id: user.id,
      day_of_week,
      start_time,
      end_time,
      is_recurring: true,
    }))
  );

  // Antes el resultado del insert se ignoraba y SIEMPRE se mostraba "Horario
  // agregado", aunque la base de datos lo hubiera rechazado (por ejemplo, si
  // la cuenta no tenía su fila en `therapists`). Ahora se registra el motivo
  // real y se avisa en pantalla.
  if (insertError) {
    console.error("addAvailabilitySlot: no se pudo guardar el horario", {
      userId: user.id,
      error: insertError.message,
    });
    redirect(fromWizard ? "/bienvenida?error=horario" : "/dashboard?tab=disponibilidad&disp_error=guardar");
  }

  if (conflictIds.length > 0) {
    const { error: deleteError } = await supabase
      .from("availability_slots")
      .delete()
      .in("id", conflictIds)
      .eq("therapist_id", user.id);
    if (deleteError) {
      console.error("addAvailabilitySlot: no se pudieron reemplazar los horarios que se cruzaban", {
        userId: user.id,
        error: deleteError.message,
      });
    }
  }

  revalidatePath("/dashboard");
  redirect(fromWizard ? "/bienvenida" : "/dashboard?tab=disponibilidad&disp_guardado=1");
}

export async function deleteAvailabilitySlot(formData: FormData) {
  const { supabase, user } = await requireTherapist();

  const id = String(formData.get("id") || "");
  if (id) {
    await supabase.from("availability_slots").delete().eq("id", id).eq("therapist_id", user.id);
  }

  revalidatePath("/dashboard");
  redirect("/dashboard?tab=disponibilidad&disp_eliminado=1");
}

const MAX_LEAD_DAYS = 365;
const OAXACA_UTC_OFFSET_MIN = 6 * 60;

function leadDays(amount: number, unit: string) {
  const perUnit = unit === "horas" ? 1 / 24 : unit === "semanas" ? 7 : unit === "meses" ? 30 : 1;
  return amount * perUnit;
}

// Los inputs datetime-local mandan la hora tal cual se ve en pantalla, sin
// zona horaria (ej. "2026-08-01T16:00") — le sumamos el offset fijo de
// Oaxaca para guardar el instante UTC correcto, mismo truco que en
// src/lib/availability.ts.
function oaxacaLocalStringToUtcIso(raw: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(raw);
  if (!match) return null;
  const [, y, mo, d, hh, mm] = match;
  const utcMs =
    Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), 0, 0) +
    OAXACA_UTC_OFFSET_MIN * 60 * 1000;
  return new Date(utcMs).toISOString();
}

// El terapeuta define cuánto tiempo antes tiene que agendarse una cita con
// él/ella (ej. "al menos 2 días antes"). 0 está permitido a propósito: hay
// terapeutas que sí aceptan que les agenden en el momento, o con solo
// algunas horas de aviso (por eso también existe la unidad "horas"). Tope
// de 1 año para evitar valores absurdos que dejarían la agenda vacía sin
// explicación.
export async function updateBookingLead(formData: FormData) {
  const { supabase, user } = await requireTherapist();

  const amount = Number(formData.get("booking_lead_amount"));
  const unit = String(formData.get("booking_lead_unit") || "dias");

  if (
    Number.isNaN(amount) ||
    amount < 0 ||
    amount > 30 ||
    !["horas", "dias", "semanas", "meses"].includes(unit) ||
    leadDays(amount, unit) > MAX_LEAD_DAYS
  ) {
    redirect("/dashboard?tab=disponibilidad&disp_error=anticipacion");
  }

  await supabase
    .from("therapists")
    .update({ booking_lead_amount: amount, booking_lead_unit: unit })
    .eq("id", user.id);

  revalidatePath("/dashboard");
  revalidatePath("/terapeuta");
  redirect("/dashboard?tab=disponibilidad&disp_guardado_anticipacion=1");
}

const SESSION_DURATIONS = [30, 45, 50, 60, 75, 90];
const BUFFER_OPTIONS = [0, 10, 15, 30, 60];

// Duración de cada sesión y descanso entre citas consecutivas. Afecta
// directamente cómo se parten los bloques semanales en horarios reservables
// (ver src/lib/availability.ts).
export async function updateSessionSettings(formData: FormData) {
  const { supabase, user } = await requireTherapist();

  const session_duration_min = Number(formData.get("session_duration_min"));
  const buffer_min = Number(formData.get("buffer_min"));

  if (!SESSION_DURATIONS.includes(session_duration_min) || !BUFFER_OPTIONS.includes(buffer_min)) {
    redirect("/dashboard?tab=disponibilidad&disp_error=duracion");
  }

  await supabase
    .from("therapists")
    .update({ session_duration_min, buffer_min })
    .eq("id", user.id);

  revalidatePath("/dashboard");
  revalidatePath("/terapeuta");
  redirect("/dashboard?tab=disponibilidad&disp_guardado_duracion=1");
}

const MAX_WINDOW_DAYS = 365;

function windowDays(amount: number, unit: string) {
  const perUnit = unit === "semanas" ? 7 : unit === "meses" ? 30 : 1;
  return amount * perUnit;
}

// Tope de cuánto a futuro se puede reservar (ej. "no más de 3 meses"). Es el
// complemento del mínimo de anticipación (updateBookingLead, arriba): ese
// controla qué tan pronto, este qué tan lejos.
export async function updateBookingMax(formData: FormData) {
  const { supabase, user } = await requireTherapist();

  const amount = Number(formData.get("booking_max_amount"));
  const unit = String(formData.get("booking_max_unit") || "meses");

  if (
    Number.isNaN(amount) ||
    amount < 1 ||
    amount > 90 ||
    !["dias", "semanas", "meses"].includes(unit) ||
    windowDays(amount, unit) > MAX_WINDOW_DAYS
  ) {
    redirect("/dashboard?tab=disponibilidad&disp_error=ventana_maxima");
  }

  await supabase
    .from("therapists")
    .update({ booking_max_amount: amount, booking_max_unit: unit })
    .eq("id", user.id);

  revalidatePath("/dashboard");
  revalidatePath("/terapeuta");
  redirect("/dashboard?tab=disponibilidad&disp_guardado_ventana_maxima=1");
}

// Bloqueos puntuales: vacaciones, una comida familiar, un jueves libre.
// Independientes de los bloques recurrentes semanales. El formulario (ver
// BlockDatesForm) pide fecha(s) + "día completo" por separado en vez de un
// datetime-local crudo, así que aquí armamos el string local antes de
// convertirlo a UTC con el mismo helper de siempre.
export async function addBlockedSlot(formData: FormData) {
  const { supabase, user } = await requireTherapist();

  const startDate = String(formData.get("start_date") || "");
  const endDate = String(formData.get("end_date") || "").trim() || startDate;
  const allDay = formData.get("all_day") === "on";
  const startTime = allDay ? "00:00" : String(formData.get("start_time") || "");
  const endTime = allDay ? "23:59" : String(formData.get("end_time") || "");
  const reason = String(formData.get("reason") || "").trim() || null;

  const start_at = startDate ? oaxacaLocalStringToUtcIso(`${startDate}T${startTime}`) : null;
  const end_at = endDate ? oaxacaLocalStringToUtcIso(`${endDate}T${endTime}`) : null;

  if (!start_at || !end_at || new Date(start_at).getTime() >= new Date(end_at).getTime()) {
    redirect("/dashboard?tab=disponibilidad&disp_error=bloqueo");
  }

  await supabase.from("therapist_blocked_slots").insert({
    therapist_id: user.id,
    start_at,
    end_at,
    reason,
  });

  revalidatePath("/dashboard");
  redirect("/dashboard?tab=disponibilidad&disp_bloqueado=1");
}

export async function deleteBlockedSlot(formData: FormData) {
  const { supabase, user } = await requireTherapist();

  const id = String(formData.get("id") || "");
  if (id) {
    await supabase.from("therapist_blocked_slots").delete().eq("id", id).eq("therapist_id", user.id);
  }

  revalidatePath("/dashboard");
  redirect("/dashboard?tab=disponibilidad&disp_desbloqueado=1");
}
