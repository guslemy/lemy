import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { getPatientInfoMap } from "@/lib/patient-info";
import {
  savePatientNotes,
  markNoShowTherapist,
  createAppointmentForPatient,
  rescheduleAppointment,
} from "../../citas/actions";
import { MarkNoShowForm, SaveNotesForm, RescheduleForm } from "../../citas/citas-client";
import { createClinicalNote, softDeleteClinicalNote } from "../clinical-notes-actions";
import { decryptClinicalNote, isClinicalNotesEncryptionConfigured } from "@/lib/clinical-notes-crypto";
import { getAvailableSlots } from "@/lib/availability";
import {
  TherapistBookForPatient,
  type BookForPatientDaySlots,
  type BookForPatientService,
} from "@/components/therapist-book-for-patient";
import { hasGestionaPlan } from "@/lib/plan-features";
import { therapistHasPatient } from "@/lib/patient-access";
import {
  getClinicalProfile,
  getClinicalHistory,
  listSessionNotes,
  listCustomFields,
  listEvaluations,
  listPatientDocuments,
  getHistoryLink,
} from "@/lib/clinical-record";
import { PatientFichaTabs } from "@/components/patient-ficha/ficha-tabs";
import { createServiceClient } from "@/lib/supabase/service";
import { PatientAdminPanel } from "./patient-admin-panel";

const WEEKDAY_LABELS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const OAXACA_UTC_OFFSET_MIN = 6 * 60;

function formatSlotDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const weekday = WEEKDAY_LABELS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${d}/${m}`;
}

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

// Ficha básica de un paciente, vista solo por el terapeuta que lo atiende
// (por eso exige que exista al menos una cita entre ambos — nadie puede
// entrar a la ficha de un paciente ajeno solo adivinando su id en la URL).
export default async function PatientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ agendar_ok?: string; agendar_error?: string }>;
}) {
  const { id: patientId } = await params;
  const { agendar_ok, agendar_error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "therapist") redirect("/dashboard");

  const { data: history } = await supabase
    .from("appointments")
    .select("id, scheduled_at, status, modality, payment_status, cash_confirmed_at, price")
    .eq("therapist_id", user.id)
    .eq("patient_id", patientId)
    .order("scheduled_at", { ascending: false });

  // Sin citas todavía solo se entra si lo importó (therapist_patients).
  if ((!history || history.length === 0) && !(await therapistHasPatient(supabase, user.id, patientId))) notFound();

  const infoMap = await getPatientInfoMap(supabase, user.id, [patientId]);
  const info = infoMap.get(patientId);

  // ¿Se pueden editar sus datos? Solo si es un paciente importado que aún no
  // activa su cuenta. ¿Está quitado de mi lista?
  const { data: claim } = await createServiceClient()
    .from("profiles")
    .select("is_imported, imported_claimed_at, account_closed_at")
    .eq("id", patientId)
    .maybeSingle();
  const canEditData = Boolean(claim?.is_imported && !claim.imported_claimed_at && !claim.account_closed_at);
  const { data: hiddenRow } = await supabase
    .from("therapist_hidden_patients")
    .select("patient_id")
    .eq("therapist_id", user.id)
    .eq("patient_id", patientId)
    .maybeSingle();
  const isHidden = Boolean(hiddenRow);

  // Datos para el botón "Agendar consulta con este paciente" (a petición de
  // Gustavo, 2026-09-21) — mismo cálculo de horarios disponibles que ya usa
  // el perfil público (ver [slug]/page.tsx), aquí sobre el propio terapeuta
  // en vez de sobre uno buscado por slug.
  const { data: therapistRow } = await supabase
    .from("therapists")
    .select(
      "display_name, subscription_plan, subscription_status, session_duration_min, is_online_available, is_in_person_available, therapist_services ( id, price, duration_min, service:service_catalog ( nombre ) )"
    )
    .eq("id", user.id)
    .maybeSingle();

  // Ficha completa (7 pestañas) — exclusiva del plan Gestiona, ver
  // lib/plan-features.ts. Empieza conserva la vista simple de siempre
  // (notas libres + historial clínico en bitácora) más abajo en esta
  // misma página.
  const isGestiona = hasGestionaPlan(
    therapistRow?.subscription_plan ?? null,
    therapistRow?.subscription_status ?? null
  );

  let fichaData: {
    profile: Awaited<ReturnType<typeof getClinicalProfile>>;
    history: Awaited<ReturnType<typeof getClinicalHistory>>;
    sessionNotes: Awaited<ReturnType<typeof listSessionNotes>>;
    customFields: Awaited<ReturnType<typeof listCustomFields>>;
    evaluations: Awaited<ReturnType<typeof listEvaluations>>;
    documents: Awaited<ReturnType<typeof listPatientDocuments>>;
    historyLink: Awaited<ReturnType<typeof getHistoryLink>>;
  } | null = null;

  if (isGestiona) {
    const [clinicalProfile, clinicalHistory, sessionNotes, customFields, evaluations, documents, historyLink] =
      await Promise.all([
        getClinicalProfile(supabase, user.id, patientId),
        getClinicalHistory(supabase, user.id, patientId),
        listSessionNotes(supabase, user.id, patientId),
        listCustomFields(supabase, user.id),
        listEvaluations(supabase, user.id, patientId),
        listPatientDocuments(supabase, user.id, patientId),
        getHistoryLink(supabase, user.id, patientId),
      ]);
    fichaData = {
      profile: clinicalProfile,
      history: clinicalHistory,
      sessionNotes,
      customFields,
      evaluations,
      documents,
      historyLink,
    };
  }

  const bookServices: BookForPatientService[] = (
    (therapistRow?.therapist_services ?? []) as unknown as {
      id: string;
      price: number;
      duration_min: number;
      service: { nombre: string } | null;
    }[]
  )
    .filter((s) => Boolean(s.service))
    .map((s) => ({ id: s.id, nombre: s.service!.nombre, price: s.price, durationMin: s.duration_min }));

  const legacyDurationMin = (therapistRow?.session_duration_min as number | undefined) ?? 50;
  const durationsToLoad = bookServices.length
    ? Array.from(new Set(bookServices.map((s) => s.durationMin)))
    : [legacyDurationMin];

  function toDaySlots(slots: Awaited<ReturnType<typeof getAvailableSlots>>): BookForPatientDaySlots[] {
    const slotsByDate = new Map<string, typeof slots>();
    for (const slot of slots) {
      const list = slotsByDate.get(slot.date) ?? [];
      list.push(slot);
      slotsByDate.set(slot.date, list);
    }
    return Array.from(slotsByDate.entries()).map(([date, daySlots]) => ({
      date,
      label: formatSlotDate(date),
      slots: daySlots.map((s) => ({ startTime: s.startTime, scheduledAtUtc: s.scheduledAtUtc })),
    }));
  }

  const bookDaysByDuration: Record<number, BookForPatientDaySlots[]> = {};
  await Promise.all(
    durationsToLoad.map(async (duration) => {
      const slots = await getAvailableSlots(supabase, user.id, duration);
      bookDaysByDuration[duration] = toDaySlots(slots);
    })
  );

  // El historial clínico se descifra aquí, del lado del servidor — el
  // navegador nunca recibe el ciphertext ni la llave, solo el texto plano
  // ya listo para mostrarse. Si falta la llave de cifrado en el ambiente
  // (CLINICAL_NOTES_ENCRYPTION_KEY) la sección completa se oculta en vez de
  // tronar la página entera — mejor que un paciente/terapeuta se encuentre
  // con "esta función no está disponible" que con un error 500.
  const clinicalNotesEnabled = isClinicalNotesEncryptionConfigured();
  let clinicalNotes: { id: string; createdAtIso: string; content: string }[] = [];
  if (clinicalNotesEnabled) {
    const { data: rawNotes } = await supabase
      .from("clinical_notes")
      .select("id, ciphertext, iv, auth_tag, created_at")
      .eq("therapist_id", user.id)
      .eq("patient_id", patientId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    clinicalNotes = (rawNotes ?? []).map((n) => {
      let content: string;
      try {
        content = decryptClinicalNote({
          ciphertext: n.ciphertext as string,
          iv: n.iv as string,
          authTag: n.auth_tag as string,
        });
      } catch {
        // Nota vieja cifrada con una llave distinta a la actual (rotación
        // sin re-cifrar el historial) — se avisa en vez de tronar el
        // render de toda la ficha.
        content = "⚠️ No se pudo descifrar esta nota (¿cambió la llave de cifrado?).";
      }
      return { id: n.id as string, createdAtIso: n.created_at as string, content };
    });
  }

  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[680px]">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">
            Ficha de paciente
          </p>
          <h1 className="mt-2.5 font-display text-[1.9rem] font-medium text-forest sm:text-[2.3rem]">
            {info?.fullName ?? "Paciente"}
            {info?.accountClosed && info.fullName !== "Usuario eliminado" ? " (eliminado)" : ""}
          </h1>

          {agendar_ok === "1" && (
            <p className="mt-4 rounded-2xl border border-line bg-forest/[0.06] px-5 py-3 text-[0.9rem] text-forest">
              Listo, le avisamos a {info?.fullName ?? "tu paciente"} — tiene 24 horas para aceptar o rechazar.
            </p>
          )}
          {agendar_error === "ocupado" && (
            <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
              Ese horario ya no está disponible, elige otro.
            </p>
          )}
          {agendar_error === "suscripcion" && (
            <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
              Para agendar consultas nuevas necesitas una suscripción vigente. Tus consultas ya agendadas no se ven afectadas.
              Renueva desde la pestaña Suscripción.
            </p>
          )}
          {agendar_error === "1" && (
            <p className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
              Algo no salió bien, intenta de nuevo.
            </p>
          )}

          <div className="signature-corner mt-8 rounded-[28px] border border-line bg-card p-7">
            <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">Contacto</p>
            <p className="mt-2 text-[0.92rem] text-[#3E4B44]">{info?.email ?? "—"}</p>
            <p className="text-[0.92rem] text-[#3E4B44]">{info?.phone ?? "—"}</p>

            <PatientAdminPanel
              patientId={patientId}
              canEdit={canEditData}
              hidden={isHidden}
              initial={{ name: info?.fullName ?? "", email: info?.email ?? "", phone: info?.phone ?? "" }}
            />

            <SaveNotesForm
              patientId={patientId}
              initialNotes={info?.notes ?? null}
              saveNotesAction={savePatientNotes}
            />

            {info?.accountClosed ? (
              <p className="mt-6 rounded-2xl border border-line bg-sage-white px-4 py-3 text-[0.85rem] text-[#5A665F]">
                Este paciente cerró su cuenta de Lemy. Su ficha queda <strong>solo para consulta</strong>: puedes ver su
                historial y exportar sus notas, pero ya no es posible agendarle nuevas consultas.
              </p>
            ) : (
              <TherapistBookForPatient
                patientId={patientId}
                patientName={info?.fullName ?? "tu paciente"}
                daysByDuration={bookDaysByDuration}
                legacyDurationMin={legacyDurationMin}
                services={bookServices}
                onlineAvailable={therapistRow?.is_online_available !== false}
                inPersonAvailable={therapistRow?.is_in_person_available === true}
                createAppointmentAction={createAppointmentForPatient}
              />
            )}
          </div>

          {isGestiona && fichaData && (
            <div className="mt-6">
              <PatientFichaTabs
                patientId={patientId}
                therapistDisplayName={(therapistRow?.display_name as string) ?? "tu terapeuta"}
                profile={fichaData.profile}
                history={fichaData.history?.content ?? {}}
                sessionNotes={fichaData.sessionNotes}
                customFields={fichaData.customFields}
                evaluations={fichaData.evaluations}
                documents={fichaData.documents}
                historyLink={fichaData.historyLink}
                defaultEnfoqueFamilia={null}
                cashPendingCount={
                  (history ?? []).filter((a) => a.payment_status === "efectivo" && !a.cash_confirmed_at).length
                }
                appointmentsForCitas={(history ?? []).map((a) => ({
                  id: a.id as string,
                  scheduledAtIso: a.scheduled_at as string,
                  status: a.status as string,
                  modality: a.modality as string,
                  paymentStatus: a.payment_status as string,
                  cashConfirmedAt: a.cash_confirmed_at as string | null,
                  price: a.price as number,
                }))}
              />
            </div>
          )}

          {!isGestiona && clinicalNotesEnabled && (
            <section className="signature-corner mt-6 rounded-[28px] border border-line bg-card p-7">
              <div className="flex items-start justify-between gap-3">
                <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">
                  Historial clínico
                </p>
                <a
                  href={`/api/pacientes/${patientId}/expediente-pdf`}
                  className="shrink-0 whitespace-nowrap rounded-full border border-forest/30 px-3.5 py-1.5 text-[0.8rem] font-semibold text-forest hover:bg-forest/[0.06]"
                >
                  Exportar PDF
                </a>
              </div>
              <p className="mt-1.5 text-[0.82rem] text-[#7C877F]">
                Notas de sesión cifradas, solo visibles para ti. Una vez guardadas no se pueden
                editar — solo eliminar.
              </p>

              <form action={createClinicalNote} className="mt-5">
                <input type="hidden" name="patient_id" value={patientId} />
                <textarea
                  name="content"
                  required
                  rows={4}
                  placeholder="¿Qué se trabajó en esta sesión?"
                  className="input-lemy w-full resize-none"
                />
                <button
                  type="submit"
                  className="mt-3 rounded-full bg-forest px-5 py-2 text-[0.88rem] font-semibold text-sage-white hover:bg-forest-deep"
                >
                  Guardar nota
                </button>
              </form>

              {clinicalNotes.length > 0 && (
                <div className="mt-6 space-y-3 border-t border-line pt-5">
                  {clinicalNotes.map((n) => (
                    <div key={n.id} className="rounded-2xl border border-line px-4 py-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-mono text-[0.72rem] uppercase tracking-[0.05em] text-[#8B978F]">
                          {formatOaxaca(n.createdAtIso)}
                        </p>
                        <form action={softDeleteClinicalNote}>
                          <input type="hidden" name="note_id" value={n.id} />
                          <input type="hidden" name="patient_id" value={patientId} />
                          <button
                            type="submit"
                            className="text-[0.75rem] font-medium text-[#8B978F] hover:text-rose-deep"
                          >
                            Eliminar
                          </button>
                        </form>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-[0.9rem] text-[#3E4B44]">
                        {n.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="mt-9">
            <h2 className="mb-3 font-mono text-[0.75rem] uppercase tracking-[0.08em] text-rose-deep">
              Historial de sesiones
            </h2>
            <div className="space-y-2.5">
              {(history ?? []).map((a) => {
                // Solo tiene sentido ofrecer "marcar no asistió" sobre una
                // sesión que ya se confirmó y que ya pasó — no sobre citas
                // futuras ni sobre las que nunca llegaron a confirmarse.
                const isPast = new Date(a.scheduled_at as string).getTime() < new Date().getTime();
                const canMarkNoShow = a.status === "confirmed" && isPast;
                // A petición de Gustavo (2026-09-21): reagendar también
                // desde aquí, para cualquier sesión que todavía no ha
                // pasado y sigue "viva" (no cancelada ni ya resuelta) —
                // mismo RescheduleForm/rescheduleAppointment que ya se usa
                // en la pestaña de Consultas.
                const canReschedule = !isPast && a.status !== "cancelled" && a.status !== "completed";
                return (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-card px-5 py-3.5"
                  >
                    <p className="text-[0.9rem] text-forest">{formatOaxaca(a.scheduled_at as string)}</p>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[0.72rem] uppercase tracking-[0.05em] text-[#8B978F]">
                        {a.status === "cancelled"
                          ? "Cancelada"
                          : a.status === "confirmed"
                            ? "Confirmada"
                            : a.status === "completed"
                              ? "Completada"
                              : a.status === "no_show"
                                ? "No asistió"
                                : a.status === "pending_patient_acceptance"
                                  ? "Propuesta enviada"
                                  : "Pendiente"}
                      </span>
                      {canReschedule && (
                        <RescheduleForm appointmentId={a.id} rescheduleAction={rescheduleAppointment} />
                      )}
                      {canMarkNoShow && (
                        <MarkNoShowForm
                          appointmentId={a.id}
                          patientId={patientId}
                          markNoShowAction={markNoShowTherapist}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
