import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { SubmitButton } from "@/components/ui/submit-button";
import { getPatientInfoMap } from "@/lib/patient-info";
import { PatientInfoPopup, RescheduleForm, CancelForm } from "@/app/dashboard/citas/citas-client";
import {
  confirmAppointment,
  cancelAppointmentTherapist,
  keepAppointmentAfterGoogleDelete,
  savePatientNotes,
  rescheduleAppointment,
} from "@/app/dashboard/citas/actions";

// Vista del terapeuta: solicitudes pendientes de confirmar (Etapa D), sus
// próximas sesiones ya confirmadas con el enlace de la videollamada, y su propia
// tasa de cancelación (para que se autoevalúe — feedback explícito del
// dueño del producto, no algo que se le muestra al paciente).

type AppointmentRow = {
  id: string;
  patient_id: string;
  scheduled_at: string;
  duration_min: number;
  status: string;
  payment_status: string | null;
  modality: string | null;
  meeting_link: string | null;
  location_address: string | null;
  cancelled_by: string | null;
  google_event_deleted_at: string | null;
  therapist_service: { service: { nombre: string } | null } | null;
};

function ModalityTag({ modality }: { modality: string | null }) {
  if (!modality) return null;
  return (
    <span className="ml-2 rounded-full bg-forest/[0.08] px-2.5 py-0.5 font-mono text-[0.68rem] uppercase tracking-[0.05em] text-forest">
      {modality === "online" ? "En línea" : "Presencial"}
    </span>
  );
}

// Solo aparece si la cita se agendó eligiendo un servicio del catálogo
// (migración 0031) — las citas del flujo viejo (sin catálogo configurado)
// no traen esto y no muestran nada, sin que se vea raro.
function ServiceTag({ name }: { name: string | null }) {
  if (!name) return null;
  return (
    <span className="ml-2 rounded-full bg-rose/15 px-2.5 py-0.5 font-mono text-[0.68rem] text-rose-deep">
      {name}
    </span>
  );
}

const WEEKDAY_LABELS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const OAXACA_UTC_OFFSET_MIN = 6 * 60;

function formatOaxaca(iso: string) {
  const utcMs = new Date(iso).getTime() - OAXACA_UTC_OFFSET_MIN * 60 * 1000;
  const local = new Date(utcMs);
  const weekday = WEEKDAY_LABELS[local.getUTCDay()];
  const d = local.getUTCDate();
  const m = local.getUTCMonth() + 1;
  const hh = String(local.getUTCHours()).padStart(2, "0");
  const mm = String(local.getUTCMinutes()).padStart(2, "0");
  return `${weekday} ${d}/${m} · ${hh}:${mm}`;
}

export type CitasTabParams = {
  citas_confirmado?: string;
  citas_cancelado?: string;
  citas_error?: string;
  citas_reagendado?: string;
  citas_completada?: string;
};

export async function TherapistCitasTab({ params }: { params: CitasTabParams }) {
  const {
    citas_confirmado: confirmado,
    citas_cancelado: cancelado,
    citas_error: error,
    citas_reagendado: reagendado,
    citas_completada: completada,
  } = params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Traemos todo (incluidas canceladas) para poder calcular la tasa de
  // cancelación — el filtrado por sección pasa a hacerse en memoria.
  const { data: rawAppointments } = await supabase
    .from("appointments")
    .select(
      "id, patient_id, scheduled_at, duration_min, status, payment_status, modality, meeting_link, location_address, cancelled_by, google_event_deleted_at, therapist_service:therapist_services ( service:service_catalog ( nombre ) )"
    )
    .eq("therapist_id", user.id)
    .order("scheduled_at");

  // "as unknown as" a propósito — ver el mismo comentario en
  // patient-mis-citas-tab.tsx: el tipo inferido del query builder para
  // therapist_service -> service llega como arreglo aunque en tiempo de
  // ejecución PostgREST regresa un solo objeto.
  const appointments = (rawAppointments ?? []) as unknown as AppointmentRow[];
  const patientIds = Array.from(new Set(appointments.map((a) => a.patient_id)));

  // El nombre sale de getPatientInfoMap (service client). Antes se leía
  // `profiles` aquí con el cliente normal del terapeuta, pero la RLS de
  // `profiles` solo deja ver la propia fila: siempre regresaba 0 filas y
  // todas las tarjetas decían "Paciente" aunque el nombre existiera.
  const patientInfoById = await getPatientInfoMap(supabase, user.id, patientIds);
  const nameById = new Map(
    Array.from(patientInfoById.entries()).map(([id, info]) => [id, info.fullName])
  );

  // Cuántas veces faltó cada paciente en los últimos 45 días — a propósito
  // cruzando TODOS los terapeutas, no solo el que está viendo esta pantalla:
  // un paciente que falta seguido le falla a Lemy en general, no solo a un
  // terapeuta en particular, así que el aviso debe verse aunque las
  // inasistencias hayan sido con alguien más. RLS en `appointments` solo
  // deja ver las propias citas de cada terapeuta, así que esto necesita el
  // service client — y a propósito solo trae patient_id (nunca terapeuta,
  // notas ni nada más de esas otras citas), para no filtrar información de
  // otros terapeutas más allá del conteo agregado.
  const NO_SHOW_WINDOW_DAYS = 45;
  const noShowSince = new Date(new Date().getTime() - NO_SHOW_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const noShowCounts = new Map<string, number>();
  if (patientIds.length) {
    const serviceClient = createServiceClient();
    const { data: noShowRows } = await serviceClient
      .from("appointments")
      .select("patient_id")
      .in("patient_id", patientIds)
      .eq("status", "no_show")
      .gte("scheduled_at", noShowSince);
    for (const row of noShowRows ?? []) {
      const pid = row.patient_id as string;
      noShowCounts.set(pid, (noShowCounts.get(pid) ?? 0) + 1);
    }
  }

  // Solo aparecen aquí las citas EN EFECTIVO — a petición de Gustavo
  // (2026-09-21), un pago con tarjeta ya se confirma solo en cuanto Stripe
  // avisa que se cobró (ver confirmAppointmentAndCreateEvent, disparado
  // desde el webhook), así que nunca debería llegar hasta esta lista. Lo que
  // tampoco se muestra es una reserva con pago por tarjeta que se quedó a
  // medias (el paciente cerró la pestaña, la tarjeta falló, etc.) — esa no
  // debe generar ninguna expectativa de que hay que confirmar algo; se
  // libera sola a las 24 horas (ver runNotificationSweep en engine.ts).
  const pending = appointments.filter((a) => a.status === "pending_payment" && a.payment_status === "efectivo");
  // Solo próximas — a petición de Gustavo (2026-09-21), las que ya pasaron
  // no deben quedarse aquí mostrándose para siempre. Su resolución (marcar
  // que sí se llevó a cabo, reagendar o cancelar) pasa ahora por el pop-up
  // de confirmar asistencia (ver AttendanceGate), no por esta lista — una
  // vez resuelta, sale de "confirmed" (a "completed" o "cancelled") y de
  // cualquier forma ya no aplicaría aquí por la fecha.
  // Componente de servidor: se ejecuta una sola vez por request, no hay
  // re-render en el que Date.now() pueda dar un resultado inconsistente.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const confirmedList = appointments.filter(
    (a) => a.status === "confirmed" && new Date(a.scheduled_at).getTime() > now
  );
  const cancelledList = appointments.filter((a) => a.status === "cancelled");
  const cancelledByPatient = cancelledList.filter((a) => a.cancelled_by === "patient").length;
  const cancelledByTherapist = cancelledList.filter((a) => a.cancelled_by === "therapist").length;
  const cancellationRate =
    appointments.length > 0 ? Math.round((cancelledList.length / appointments.length) * 100) : 0;

  return (
    <div>
      {confirmado === "1" && (
        <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
          Cita confirmada. Le mandamos a tu paciente el link de la sesión y una invitación de
          calendario por correo.
        </p>
      )}
      {cancelado === "1" && (
        <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
          Cita cancelada.
        </p>
      )}
      {reagendado === "1" && (
        <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
          Cita reagendada. Le avisamos a tu paciente del nuevo horario.
        </p>
      )}
      {completada === "1" && (
        <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
          Listo, quedó registrada como completada.
        </p>
      )}
      {error === "1" && (
        <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
          Algo no salió bien, intenta de nuevo.
        </p>
      )}
      {error === "choque" && (
        <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
          Ya tienes otra cita en ese horario. Elige otra hora para reagendar.
        </p>
      )}

      {appointments.length > 0 && (
        <div className="mt-2 rounded-2xl border border-line bg-sage-white p-5">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.08em] text-rose-deep">
            Tu tasa de cancelación
          </p>
          <p className="mt-1.5 text-[0.9rem] text-[#3E4B44]">
            {cancellationRate}% de tus citas totales se cancelaron
            {cancelledList.length > 0 &&
              ` (${cancelledByTherapist} por ti, ${cancelledByPatient} por el paciente)`}
            .
          </p>
        </div>
      )}

      <section className="mt-9">
        <h2 className="mb-3 font-mono text-[0.75rem] uppercase tracking-[0.08em] text-rose-deep">
          Pendientes de confirmar
        </h2>
        {pending.length === 0 ? (
          <p className="text-[0.9rem] text-[#8B978F]">No tienes solicitudes pendientes.</p>
        ) : (
          <div className="space-y-3">
            {pending.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card p-5"
              >
                <div>
                  <p className="font-medium text-forest">
                    <PatientInfoPopup
                      patientId={a.patient_id}
                      name={nameById.get(a.patient_id) ?? "Paciente"}
                      info={
                        patientInfoById.get(a.patient_id) ?? {
                          email: null,
                          phone: null,
                          lastAppointmentIso: null,
                          notes: null,
                        }
                      }
                      saveNotesAction={savePatientNotes}
                    />
                    <ModalityTag modality={a.modality} />
                    <ServiceTag name={a.therapist_service?.service?.nombre ?? null} />
                  </p>
                  <p className="text-[0.85rem] text-[#5A665F]">{formatOaxaca(a.scheduled_at)}</p>
                  {(noShowCounts.get(a.patient_id) ?? 0) > 3 && (
                    <p className="mt-2 max-w-[380px] rounded-xl border border-rose-deep/30 bg-rose/10 px-3 py-2 text-[0.8rem] font-medium text-rose-deep">
                      Este paciente ha faltado a {noShowCounts.get(a.patient_id)} sesiones en los últimos
                      45 días (con cualquier terapeuta en Lemy). Te recomendamos pedir el pago por
                      adelantado antes de confirmar.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <form action={confirmAppointment}>
                    <input type="hidden" name="appointment_id" value={a.id} />
                    <SubmitButton pendingText="Confirmando…">Confirmar y crear evento</SubmitButton>
                  </form>
                  <RescheduleForm appointmentId={a.id} rescheduleAction={rescheduleAppointment} />
                  <CancelForm appointmentId={a.id} cancelAction={cancelAppointmentTherapist} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-9">
        <h2 className="mb-3 font-mono text-[0.75rem] uppercase tracking-[0.08em] text-rose-deep">
          Próximas sesiones
        </h2>
        {confirmedList.length === 0 ? (
          <p className="text-[0.9rem] text-[#8B978F]">No tienes próximas sesiones confirmadas.</p>
        ) : (
          <div className="space-y-3">
            {confirmedList.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card p-5"
              >
                <div>
                  <p className="font-medium text-forest">
                    <PatientInfoPopup
                      patientId={a.patient_id}
                      name={nameById.get(a.patient_id) ?? "Paciente"}
                      info={
                        patientInfoById.get(a.patient_id) ?? {
                          email: null,
                          phone: null,
                          lastAppointmentIso: null,
                          notes: null,
                        }
                      }
                      saveNotesAction={savePatientNotes}
                    />
                    <ModalityTag modality={a.modality} />
                    <ServiceTag name={a.therapist_service?.service?.nombre ?? null} />
                  </p>
                  <p className="text-[0.85rem] text-[#5A665F]">{formatOaxaca(a.scheduled_at)}</p>
                  {a.modality === "online" && a.meeting_link && (
                    <a
                      href={a.meeting_link}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-block font-mono text-[0.8rem] text-forest underline"
                    >
                      Entrar a la videollamada
                    </a>
                  )}
                  {a.modality === "presencial" && a.location_address && (
                    <p className="mt-1.5 text-[0.8rem] text-[#3E4B44]">
                      <span className="font-medium">Dirección:</span> {a.location_address}
                    </p>
                  )}
                  {a.google_event_deleted_at && (
                    <div className="mt-2 max-w-[380px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[0.8rem] text-[#7A5A12]">
                      <p className="font-medium">Borraste esta cita en Google Calendar.</p>
                      <p className="mt-0.5">
                        En Lemy sigue activa y el paciente no ha recibido aviso. Cancélala (se le avisa y, si pagó con
                        tarjeta, se reembolsa completo) o consérvala.
                      </p>
                      <form action={keepAppointmentAfterGoogleDelete} className="mt-1.5">
                        <input type="hidden" name="appointment_id" value={a.id} />
                        <SubmitButton pendingText="Guardando…">Conservar la cita</SubmitButton>
                      </form>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <RescheduleForm appointmentId={a.id} rescheduleAction={rescheduleAppointment} />
                  <CancelForm appointmentId={a.id} cancelAction={cancelAppointmentTherapist} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
