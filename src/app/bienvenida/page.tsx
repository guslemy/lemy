import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { getOnboardingState, type TherapistStepKey } from "@/lib/onboarding";
import { syncGoogleConnectedFlag } from "@/lib/activate-therapist";
import { becomeTherapist } from "@/app/dashboard/actions";
import { switchBackToPatient } from "@/app/dashboard/volver-a-paciente";
import {
  saveOrigin,
  saveBasicProfile,
  skipStep,
  finishOnboarding,
  saveOnboardingSection,
  saveOnboardingAvailability,
} from "./actions";
import { PLAN_FEATURES_BASE, PLAN_FEATURES_PLUS } from "@/lib/plan-features";
import { connectStripeAccount } from "@/app/dashboard/pagos/actions";
import { POBLACION_ATENDIDA, TIPOS_DE_TERAPIA, IDIOMAS_FIJOS, GENEROS } from "@/lib/perfil-catalogos";
import { OnboardingAvailability, type Schedule } from "@/components/onboarding-availability";
import { OnboardingPricing } from "@/components/onboarding-pricing";
import { createSubscriptionCheckout } from "@/app/dashboard/suscripcion/actions";
import { CityPicker } from "@/components/city-picker";
import { GoogleCalendarConnectButton } from "@/components/google-calendar-connect-button";
import { GoogleCalendarDisclosure } from "@/components/google-calendar-disclosure";
import { VerificationDocsForm } from "@/components/verification-docs-form";


// Asistente de bienvenida (onboarding etapa 1). Todo el progreso se calcula de
// los datos reales de la cuenta, así que se puede dejar a medias y retomar desde
// cualquier dispositivo.

const HEARD = [
  "Búsqueda en Google / internet",
  "Instagram / redes sociales",
  "Recomendación de un(a) amigo(a) o familiar",
  "Recomendación de otro profesional de salud",
  "Otro",
];
// Un paciente no es "otro" profesional: su versión dice "mi profesional de la salud".
const HEARD_PATIENT = HEARD.map((h) =>
  h === "Recomendación de otro profesional de salud" ? "Recomendación de mi profesional de la salud" : h
);
const PATIENT_REASONS = [
  "Ansiedad o estrés",
  "Estado de ánimo (tristeza, desánimo)",
  "Pareja o familia",
  "Duelo o una pérdida",
  "Crecimiento personal",
  "Otro",
];
const THERAPIST_REASONS = [
  "Conseguir pacientes nuevos",
  "Organizar mi agenda y mis cobros",
  "Dejar mi plataforma actual",
  "Tener mi perfil profesional en línea",
  "Otro",
];

const STEP_COPY: Record<
  Exclude<TherapistStepKey, "origen" | "perfil">,
  { title: string; text: string; cta: string; href: string }
> = {
  google: {
    title: "Conecta tu Google Calendar",
    text: "Así tus citas confirmadas crean el evento y la videollamada de Meet automáticamente, y Lemy evita ofrecer horarios en los que ya estás ocupado. Es opcional: puedes hacerlo después.",
    cta: "Conectar Google Calendar",
    href: "/dashboard?tab=perfil",
  },
  disponibilidad: {
    title: "Define tu disponibilidad",
    text: "Define tu semana completa: días, horarios, duración de tus sesiones y con cuánta anticipación te pueden reservar. Sin esto nadie puede agendar contigo.",
    cta: "Configurar mi disponibilidad",
    href: "/dashboard?tab=disponibilidad",
  },
  plan: {
    title: "Elige tu plan",
    text: "Tu prueba gratis de 15 días es con el plan Empieza. Para probar Gestiona, suscríbete: el cargo se hace hasta que terminen tus 15 días.",
    cta: "Ver planes",
    href: "/dashboard?tab=suscripcion",
  },
  presentacion: {
    title: "Preséntate a tus pacientes",
    text: "Tu foto, una frase corta y una breve biografía son lo primero que ve quien te busca.",
    cta: "",
    href: "",
  },
  enfoque: {
    title: "Tu enfoque y a quién atiendes",
    text: "Con esto Lemy te recomienda a las personas indicadas y te muestra en los filtros del buscador.",
    cta: "",
    href: "",
  },
  formacion: {
    title: "Tu formación profesional",
    text: "Tu cédula y universidad generan confianza y son necesarias para verificar tu perfil.",
    cta: "",
    href: "",
  },
  modalidad: {
    title: "Modalidad y tarifas",
    text: "Dinos cómo atiendes y cuánto cobras. Aquí mismo puedes dejar listos tus otros servicios, para no tener que configurar nada más después.",
    cta: "",
    href: "",
  },
  redes: {
    title: "Redes y contacto",
    text: "Tu número de WhatsApp, para contactarte con tus pacientes y enviarte notificaciones",
    cta: "",
    href: "",
  },
  cobros: {
    title: "Cobra con tarjeta",
    text: "Tu plan Gestiona permite que tus pacientes paguen con tarjeta. Stripe te pedirá tus datos fiscales y bancarios (Lemy nunca los ve). Opcional: puedes cobrar en efectivo y activarlo después. ¿Cuándo llega el dinero? Los depósitos los hace Stripe directo a tu cuenta bancaria: tus primeros pagos tardan alrededor de 7 días y, una vez que tu cuenta ya tiene historial, normalmente 3 días hábiles. No hay esperas de semanas.",
    cta: "",
    href: "",
  },
  verificacion: {
    title: "Verifica tu identidad profesional",
    text: "Sube tu cédula y una identificación oficial. Con eso activamos tu insignia de perfil verificado y tu perfil puede aparecer en el buscador.",
    cta: "Subir mis documentos",
    href: "/dashboard?tab=perfil",
  },
};

function Card({ children }: { children: ReactNode }) {
  return <div className="signature-corner mt-8 rounded-[28px] border border-line bg-card p-7">{children}</div>;
}

function Select({ name, label, options, defaultValue = "" }: { name: string; label: string; options: string[]; defaultValue?: string }) {
  return (
    <label className="block text-left text-[0.88rem] text-[#3E4B44]">
      {label}
      <select name={name} required defaultValue={options.includes(defaultValue) ? defaultValue : ""} className="input-lemy mt-1.5 w-full text-[#5A665F]">
        <option value="" disabled>
          Elige una opción
        </option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

export default async function BienvenidaPage({
  searchParams,
}: {
  searchParams: Promise<{ rol?: string; error?: string; next?: string; paso?: string }>;
}) {
  const { rol, error, next: nextParam, paso } = await searchParams;
  // Reserva a medias: quien viene de agendar es paciente, no se le pregunta el rol.
  const resumeBooking = nextParam?.startsWith("/reservar/continuar") ? nextParam : null;
  // También se salta la pregunta de rol si ya la contestó antes de crear la cuenta.
  const roleKnown = Boolean(resumeBooking) || rol === "paciente";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let state = await getOnboardingState(supabase, user.id);
  if (!state || state.role === "admin") redirect("/dashboard");
  // Si ya dio el permiso de Google Calendar al iniciar sesión pero la bandeja
  // no lo registró, se corrige aquí para no pedírselo otra vez.
  if (
    state.role === "therapist" &&
    state.steps.some((x) => x.key === "google" && !x.done) &&
    (await syncGoogleConnectedFlag(user.id))
  ) {
    state = (await getOnboardingState(supabase, user.id)) ?? state;
  }
  // Quien ya eligió "Soy terapeuta" antes de crear su cuenta no vuelve a ver la
  // pregunta: se activa su perfil profesional y entra directo a los pasos.
  if (state.role === "patient" && rol === "terapeuta") redirect("/bienvenida/terapeuta");

  // Documentos de verificación ya subidos (para el paso de verificación).
  const { data: credRows } = await supabase
    .from("therapist_credentials")
    .select("tipo")
    .eq("therapist_id", user.id)
    .in("tipo", ["cedula", "identificacion", "titulo"]);
  const docTypes = new Set((credRows ?? []).map((c) => c.tipo as string));

  const hasGoogle =
    (user.app_metadata?.providers as string[] | undefined)?.includes("google") || user.app_metadata?.provider === "google";

  let body: ReactNode;
  let progress: { done: number; total: number } | null = null;

  if (state.role === "patient") {
    if (state.completed) redirect("/dashboard");
    // ¿Es la primera pregunta (rol) o ya eligió "busco terapia"? Un paciente se
    // queda como paciente al responder sus 2 preguntas.
    body = (
      <>
        {!roleKnown && (
        <Card>
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">Primero lo primero</p>
          <h2 className="mt-2 text-[1.3rem] text-forest">¿Eres terapeuta o buscas terapia?</h2>
          <div className="mt-5 flex flex-wrap gap-3">
            <form action={becomeTherapist}>
              <input type="hidden" name="return_to" value="bienvenida" />
              <Button type="submit" variant="primary">
                Soy terapeuta
              </Button>
            </form>
            <a
              href="#paciente"
              className="inline-flex items-center rounded-full border border-forest px-6 py-2.5 text-sm font-semibold text-forest hover:bg-forest/5"
            >
              Busco terapia
            </a>
          </div>
        </Card>
        )}

        {rol !== "terapeuta" && (
          <Card>
            <div id="paciente" />
            <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">Si buscas terapia</p>
            <h2 className="mt-2 text-[1.2rem] text-forest">Dos preguntas rápidas</h2>
            <p className="mt-2 text-[0.88rem] text-[#42504A]">
              Nos ayudan a recomendarte mejor y a saber cómo llegar a más personas. No compartimos tus respuestas con tu
              terapeuta.
            </p>
            <form action={saveOrigin} className="mt-5 flex flex-col gap-4">
              <input type="hidden" name="role" value="patient" />
              {resumeBooking && <input type="hidden" name="next" value={resumeBooking} />}
              <Select name="reason" label="¿Qué te trajo a Lemy?" options={PATIENT_REASONS} />
              <Select name="heard" label="¿Cómo te enteraste de Lemy?" options={HEARD_PATIENT} />
              <div>
                <p className="mb-1.5 text-[0.88rem] text-[#3E4B44]">¿En qué ciudad estás? (para mostrarte terapeutas cercanos)</p>
                <CityPicker stateLabel="Estado" cityLabel="Ciudad" />
              </div>
              <Button type="submit" variant="primary" className="self-start">
                Continuar
              </Button>
            </form>
          </Card>
        )}
      </>
    );
  } else {
    progress = { done: state.doneCount, total: state.totalCount };

    // Un paso = una URL (/bienvenida?paso=…): así el botón "Atrás" y el del
    // navegador (también en el celular) regresan al paso anterior. Solo se puede
    // volver a pasos ya vistos; nunca saltar hacia adelante.
    const steps = state.steps;
    const nextIdx = state.nextStep ? steps.findIndex((x) => x.key === state.nextStep!.key) : steps.length;
    if (!paso && !error && state.nextStep) redirect(`/bienvenida?paso=${state.nextStep.key}`);
    const requestedIdx = paso ? steps.findIndex((x) => x.key === paso) : -1;
    const currentIdx = requestedIdx >= 0 && requestedIdx <= nextIdx ? requestedIdx : nextIdx;
    const next = currentIdx < steps.length ? steps[currentIdx] : null;
    const prevKey = (() => {
      for (let i = currentIdx - 1; i >= 0; i--) {
        if (steps[i].key === "google" && steps[i].done) continue;
        return steps[i].key;
      }
      return null;
    })();
    const revisiting = Boolean(next && state.nextStep && next.key !== state.nextStep.key);
    const backLink = (key: TherapistStepKey | null) =>
      key ? (
        <Link
          href={`/bienvenida?paso=${key}`}
          className="mb-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-4 py-1.5 text-[0.85rem] font-medium text-forest hover:bg-forest/[0.05]"
        >
          ← Atrás
        </Link>
      ) : null;

    // Datos ya guardados, para que al volver a un paso aparezca lo que se llenó.
    const [
      { data: T },
      { data: prof },
      { data: mySpecs },
      { data: myApprs },
      { data: myServiceRows },
      { data: slotRows },
      { data: serviceCatalog },
    ] = await Promise.all([
      supabase
        .from("therapists")
        .select(
          "display_name, profession, state, city, tagline, bio, photo_url, professional_license_number, university, graduation_year, gender, is_online_available, is_in_person_available, address, price_min, is_published, instagram_url, facebook_url, tiktok_url, whatsapp_public, booking_policy_url, therapy_types, languages, client_niches, session_duration_min, buffer_min, booking_lead_amount, booking_lead_unit, booking_max_amount, booking_max_unit, google_calendar_connected"
        )
        .eq("id", user.id)
        .maybeSingle(),
      supabase.from("profiles").select("how_heard_about_lemy, visit_reason").eq("id", user.id).maybeSingle(),
      supabase.from("therapist_specialties").select("specialty_id").eq("therapist_id", user.id),
      supabase.from("therapist_approaches").select("approach_id").eq("therapist_id", user.id),
      supabase.from("therapist_services").select("service_id, price, duration_min").eq("therapist_id", user.id),
      supabase
        .from("availability_slots")
        .select("day_of_week, start_time, end_time")
        .eq("therapist_id", user.id)
        .eq("is_recurring", true)
        .order("start_time"),
      supabase.from("service_catalog").select("id, nombre, descripcion").order("orden"),
    ]);
    const specSet = new Set((mySpecs ?? []).map((r) => r.specialty_id as string));
    const apprSet = new Set((myApprs ?? []).map((r) => r.approach_id as string));
    const nicheSet = new Set((T?.client_niches as string[] | null) ?? []);
    const therapySet = new Set((T?.therapy_types as string[] | null) ?? []);
    const langs = (T?.languages as string[] | null) ?? ["Español"];
    const langSet = new Set(langs);
    const langsOtros = langs.filter((l) => !(IDIOMAS_FIJOS as readonly string[]).includes(l)).join(", ");
    const initialSchedule: Schedule = {};
    for (const r of slotRows ?? []) {
      const d = r.day_of_week as number;
      (initialSchedule[d] ??= []).push({
        start: String(r.start_time).slice(0, 5),
        end: String(r.end_time).slice(0, 5),
      });
    }

    if (!next) {
      body = (
        <Card>
          {backLink(steps.length ? steps[steps.length - 1].key : null)}
          <h2 className="text-[1.3rem] text-forest">¡Listo! Tu cuenta está configurada</h2>
          <p className="mt-2 text-[0.92rem] text-[#42504A]">
            El equipo de Lemy revisará tus documentos y te avisaremos por correo cuando tu perfil esté verificado.
          </p>
          <form action={finishOnboarding} className="mt-5">
            <Button type="submit" variant="primary">
              Ir a mi panel
            </Button>
          </form>
        </Card>
      );
    } else if (next.key === "origen") {
      body = (
        <Card>
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">Bienvenid@</p>
          <h2 className="mt-2 text-[1.3rem] text-forest">Dos preguntas rápidas</h2>
          <form action={saveOrigin} className="mt-5 flex flex-col gap-4">
            <input type="hidden" name="role" value="therapist" />
            <Select name="reason" label="¿Qué te trajo a Lemy?" options={THERAPIST_REASONS} defaultValue={(prof?.visit_reason as string) ?? ""} />
            <Select name="heard" label="¿Cómo te enteraste de Lemy?" options={HEARD} defaultValue={(prof?.how_heard_about_lemy as string) ?? ""} />
            <Button type="submit" variant="primary" className="self-start">
              Continuar
            </Button>
          </form>
          <p className="mt-5 rounded-2xl border border-line bg-white/60 px-4 py-3 text-[0.85rem] text-[#42504A]">
            <strong className="font-medium text-forest">Ten a la mano:</strong> tu número de cédula profesional, fotos o
            archivos de tu cédula e identificación oficial (el título es opcional), y una foto tuya para tu perfil.
          </p>
        </Card>
      );
    } else if (next.key === "perfil") {
      body = (
        <Card>
          {backLink(prevKey)}
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">Tu perfil básico</p>
          <h2 className="mt-2 text-[1.3rem] text-forest">¿Cómo te presentamos?</h2>
          <p className="mt-2 text-[0.88rem] text-[#42504A]">
            Es lo primero que verán tus pacientes. En los siguientes pasos terminas de configurar todo tu perfil.
          </p>
          <form action={saveBasicProfile} className="mt-5 flex flex-col gap-3">
            <input name="display_name" required minLength={2} defaultValue={(T?.display_name as string) ?? ""} placeholder="Nombre profesional (como te verán)" className="input-lemy" />
            <input name="profession" required minLength={2} defaultValue={(T?.profession as string) ?? ""} placeholder="Profesión (ej. Psicóloga clínica)" className="input-lemy" />
            <CityPicker cityLabel="Ciudad donde atiendes" defaultState={(T?.state as string) ?? ""} defaultCity={(T?.city as string) ?? ""} />
            <Button type="submit" variant="primary" className="self-start">
              Continuar
            </Button>
          </form>
        </Card>
      );
    } else {
      const copy = STEP_COPY[next.key];
      let stepBody: ReactNode = null;

      if (next.key === "google") {
        stepBody = hasGoogle ? (
          <>
            <GoogleCalendarConnectButton label="Conectar Google Calendar" next="/bienvenida" />
            <GoogleCalendarDisclosure className="mt-3" />
          </>
        ) : (
          <p className="rounded-2xl border border-line bg-white/60 px-4 py-3 text-[0.85rem] text-[#42504A]">
            Entraste con correo y contraseña, así que este paso no aplica por ahora. Tus citas se confirman igual con una
            sala de videollamada de respaldo. Cuando quieras, podrás conectar Google Calendar desde tu panel.
          </p>
        );
      } else if (next.key === "disponibilidad") {
        stepBody = (
          <form action={saveOnboardingAvailability} className="flex flex-col gap-5">
            <OnboardingAvailability
              initialSchedule={initialSchedule}
              sessionDuration={(T?.session_duration_min as number) ?? 50}
              buffer={(T?.buffer_min as number) ?? 0}
              leadAmount={(T?.booking_lead_amount as number) ?? 1}
              leadUnit={(T?.booking_lead_unit as string) ?? "dias"}
              maxAmount={(T?.booking_max_amount as number) ?? 3}
              maxUnit={(T?.booking_max_unit as string) ?? "meses"}
            />
            <Button type="submit" variant="primary" className="self-start">
              Guardar mi disponibilidad
            </Button>
          </form>
        );
      } else if (next.key === "plan") {
        const plusOnly = PLAN_FEATURES_PLUS.slice(1); // sin el renglón "Todo lo del plan Empieza"
        stepBody = (
          <div>
            <div className="overflow-x-auto rounded-2xl border border-line bg-white/60">
              <table className="w-full min-w-[420px] text-left text-[0.82rem] text-[#3E4B44]">
                <thead>
                  <tr className="border-b border-line">
                    <th className="px-4 py-3 font-medium text-[#7C877F]">Qué incluye</th>
                    <th className="px-3 py-3 text-center">
                      <span className="block font-display text-[1rem] text-forest">Empieza</span>
                      <span className="block text-[0.78rem] text-[#7C877F]">$249 MXN/mes</span>
                    </th>
                    <th className="px-3 py-3 text-center">
                      <span className="block font-display text-[1rem] text-forest">Gestiona</span>
                      <span className="block text-[0.78rem] text-[#7C877F]">$399 MXN/mes</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {PLAN_FEATURES_BASE.map((f) => (
                    <tr key={f.label} className="border-b border-line/60 align-top">
                      <td className="px-4 py-2.5">{f.label}</td>
                      <td className="px-3 py-2.5 text-center text-forest">✓</td>
                      <td className="px-3 py-2.5 text-center text-forest">✓</td>
                    </tr>
                  ))}
                  {plusOnly.map((f) => (
                    <tr key={f.label} className="border-b border-line/60 align-top bg-forest/[0.03]">
                      <td className="px-4 py-2.5">{f.label}</td>
                      <td className="px-3 py-2.5 text-center text-[#B7C0BA]">—</td>
                      <td className="px-3 py-2.5 text-center text-forest">✓</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <form action={createSubscriptionCheckout}>
                <input type="hidden" name="return_to" value="bienvenida" />
                <input type="hidden" name="plan" value="base" />
                <Button type="submit" variant="ghost" className="w-full">
                  Elegir Empieza
                </Button>
              </form>
              <form action={createSubscriptionCheckout}>
                <input type="hidden" name="return_to" value="bienvenida" />
                <input type="hidden" name="plan" value="plus" />
                <Button type="submit" variant="primary" className="w-full">
                  Elegir Gestiona
                </Button>
              </form>
            </div>
            <p className="mt-3 text-[0.8rem] text-[#8B978F]">
              Tu prueba gratis de 15 días es con el plan Empieza. Para probar Gestiona, suscríbete en Stripe: el cargo
              se hace hasta que terminen tus 15 días. Si prefieres decidir después, usa &quot;Omitir por ahora&quot;.
            </p>
          </div>
        );
      } else if (next.key === "presentacion") {
        stepBody = (
          <form action={saveOnboardingSection} className="flex flex-col gap-3">
            <input type="hidden" name="section" value="presentacion" />
            <label className="text-[0.85rem] font-medium text-forest">
              Tu foto (JPG o PNG, máx. 5 MB)
              {T?.photo_url && (
                <span className="mt-2 flex items-center gap-3 text-[0.8rem] font-normal text-[#7C877F]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={T.photo_url as string} alt="Tu foto actual" className="h-14 w-14 rounded-full object-cover" />
                  Ya tienes una foto. Sube otra solo si quieres cambiarla.
                </span>
              )}
              <input type="file" name="photo" accept="image/*" className="input-lemy mt-1.5 block w-full" />
            </label>
            <input name="tagline" required minLength={5} maxLength={140} defaultValue={(T?.tagline as string) ?? ""} placeholder="Frase corta (ej. Terapia cálida para la ansiedad)" className="input-lemy" />
            <textarea name="bio" required minLength={30} rows={5} defaultValue={(T?.bio as string) ?? ""} placeholder="Cuéntales quién eres y cómo trabajas (mínimo 30 caracteres)" className="input-lemy" />
            <Button type="submit" variant="primary" className="self-start">
              Guardar y continuar
            </Button>
          </form>
        );
      } else if (next.key === "enfoque") {
        const [{ data: specs }, { data: apprs }] = await Promise.all([
          supabase.from("specialties").select("id, nombre_coloquial").order("nombre_coloquial"),
          supabase.from("therapeutic_approaches").select("id, nombre_tecnico").order("nombre_tecnico"),
        ]);
        const chip =
          "cursor-pointer rounded-full border border-line px-3.5 py-1.5 text-[0.82rem] text-[#3E4B44] has-[:checked]:border-forest has-[:checked]:bg-forest has-[:checked]:text-sage-white";
        stepBody = (
          <form action={saveOnboardingSection} className="flex flex-col gap-5">
            <input type="hidden" name="section" value="enfoque" />
            <fieldset>
              <legend className="mb-2 text-[0.85rem] font-medium text-forest">Especialidades (elige al menos una)</legend>
              <div className="flex flex-wrap gap-2">
                {(specs ?? []).map((x) => (
                  <label key={x.id as string} className={chip}>
                    <input type="checkbox" name="specialties" value={x.id as string} defaultChecked={specSet.has(x.id as string)} className="sr-only" />
                    {x.nombre_coloquial as string}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-[0.85rem] font-medium text-forest">Enfoques terapéuticos (al menos uno)</legend>
              <div className="flex flex-wrap gap-2">
                {(apprs ?? []).map((x) => (
                  <label key={x.id as string} className={chip}>
                    <input type="checkbox" name="approaches" value={x.id as string} defaultChecked={apprSet.has(x.id as string)} className="sr-only" />
                    {x.nombre_tecnico as string}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-[0.85rem] font-medium text-forest">¿A quién atiendes? (al menos una)</legend>
              <div className="flex flex-wrap gap-2">
                {POBLACION_ATENDIDA.map((x) => (
                  <label key={x} className={chip}>
                    <input type="checkbox" name="client_niches" value={x} defaultChecked={nicheSet.has(x)} className="sr-only" />
                    {x}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-[0.85rem] font-medium text-forest">Tipo de terapia</legend>
              <div className="flex flex-wrap gap-2">
                {TIPOS_DE_TERAPIA.map((x) => (
                  <label key={x} className={chip}>
                    <input type="checkbox" name="therapy_types" value={x} defaultChecked={therapySet.has(x)} className="sr-only" />
                    {x}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-[0.85rem] font-medium text-forest">Idiomas</legend>
              <div className="flex flex-wrap gap-2">
                {IDIOMAS_FIJOS.map((x) => (
                  <label key={x} className={chip}>
                    <input type="checkbox" name="languages" value={x} defaultChecked={langSet.has(x)} className="sr-only" />
                    {x}
                  </label>
                ))}
              </div>
              <input name="languages_otro" defaultValue={langsOtros} placeholder="Otros idiomas (separados por coma)" className="input-lemy mt-2" />
            </fieldset>
            <Button type="submit" variant="primary" className="self-start">
              Guardar y continuar
            </Button>
          </form>
        );
      } else if (next.key === "formacion") {
        stepBody = (
          <form action={saveOnboardingSection} className="flex flex-col gap-3">
            <input type="hidden" name="section" value="formacion" />
            <input name="professional_license_number" required minLength={4} defaultValue={(T?.professional_license_number as string) ?? ""} placeholder="Número de cédula profesional" className="input-lemy" />
            <input name="university" required minLength={2} defaultValue={(T?.university as string) ?? ""} placeholder="Universidad donde estudiaste" className="input-lemy" />
            <input name="graduation_year" type="number" min={1950} max={new Date().getFullYear()} defaultValue={(T?.graduation_year as number) ?? ""} placeholder="Año de egreso (opcional)" className="input-lemy" />
            <select name="gender" defaultValue={(T?.gender as string) ?? ""} className="input-lemy text-[#5A665F]">
              <option value="">Género (opcional)</option>
              {GENEROS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <Button type="submit" variant="primary" className="self-start">
              Guardar y continuar
            </Button>
          </form>
        );
      } else if (next.key === "modalidad") {
        stepBody = (
          <form action={saveOnboardingSection} className="flex flex-col gap-4">
            <input type="hidden" name="section" value="modalidad" />
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-[0.9rem] text-[#3E4B44]">
                <input type="checkbox" name="is_online_available" defaultChecked={T ? Boolean(T.is_online_available) : true} className="h-4 w-4 accent-forest" /> Atiendo en línea
              </label>
              <label className="flex items-center gap-2 text-[0.9rem] text-[#3E4B44]">
                <input type="checkbox" name="is_in_person_available" defaultChecked={Boolean(T?.is_in_person_available)} className="h-4 w-4 accent-forest" /> Atiendo presencial
              </label>
              <input name="address" defaultValue={(T?.address as string) ?? ""} placeholder="Dirección del consultorio (si atiendes presencial)" className="input-lemy" />
            </div>
            <OnboardingPricing
              catalog={(serviceCatalog ?? []).map((x) => ({
                id: x.id as string,
                nombre: x.nombre as string,
                descripcion: (x.descripcion as string | null) ?? null,
              }))}
              initialServices={(myServiceRows ?? []).map((x) => ({
                serviceId: x.service_id as string,
                price: Number(x.price),
                durationMin: Number(x.duration_min),
              }))}
              initialPrice={(T?.price_min as number | null) ?? null}
            />
            <label className="flex items-start gap-2 text-[0.85rem] text-[#3E4B44]">
              <input type="checkbox" name="is_published" defaultChecked={steps.find((x) => x.key === "modalidad")?.done ? Boolean(T?.is_published) : true} className="mt-0.5 h-4 w-4 accent-forest" />
              <span>Publicar mi perfil en el buscador en cuanto el equipo lo verifique.</span>
            </label>
            <Button type="submit" variant="primary" className="self-start">
              Guardar y continuar
            </Button>
          </form>
        );
      } else if (next.key === "redes") {
        stepBody = (
          <form action={saveOnboardingSection} className="flex flex-col gap-3">
            <input type="hidden" name="section" value="redes" />
            <input name="whatsapp_public" type="tel" required minLength={10} defaultValue={(T?.whatsapp_public as string) ?? ""} placeholder="WhatsApp (con lada), ej. 951 123 4567" className="input-lemy" />
            <p className="mt-1 text-[0.8rem] text-[#8B978F]">
              Pega el enlace completo de los perfiles que uses (por ejemplo: https://instagram.com/tu_usuario).
            </p>
            <input name="instagram_url" defaultValue={(T?.instagram_url as string) ?? ""} placeholder="Instagram (opcional)" className="input-lemy" />
            <input name="facebook_url" defaultValue={(T?.facebook_url as string) ?? ""} placeholder="Facebook (opcional)" className="input-lemy" />
            <input name="tiktok_url" defaultValue={(T?.tiktok_url as string) ?? ""} placeholder="TikTok (opcional)" className="input-lemy" />
            <details className="rounded-2xl border border-line bg-white/60 px-4 py-3 text-[0.85rem] text-[#42504A]">
              <summary className="cursor-pointer font-medium text-forest">¿Tienes tu propia política de cancelación?</summary>
              <p className="mt-2 text-[0.8rem] text-[#5A665F]">
                En pagos con tarjeta, el paciente tiene hasta 24 horas antes de la consulta para cancelar. De ser así, Lemy se encarga de realizar por ti el reembolso correspondiente. Si tú cancelas, el reembolso es completo. Si prefieres tus propias reglas, pega aquí el enlace a tu política de cancelación personal, y en ese caso, los reembolsos serán gestionados por ti.
              </p>
              <input name="booking_policy_url" defaultValue={(T?.booking_policy_url as string) ?? ""} placeholder="Enlace a tu política (opcional)" className="input-lemy mt-2 w-full" />
            </details>
            <Button type="submit" variant="primary" className="self-start">
              Guardar y continuar
            </Button>
          </form>
        );
      } else if (next.key === "cobros") {
        stepBody = (
          <form action={connectStripeAccount}>
            <input type="hidden" name="return_to" value="bienvenida" />
            <Button type="submit" variant="primary">
              Conectar cobros con tarjeta
            </Button>
          </form>
        );
      } else if (next.key === "verificacion") {
        stepBody = (
          <VerificationDocsForm
            userId={user.id}
            hasCedula={docTypes.has("cedula")}
            hasIdentificacion={docTypes.has("identificacion")}
            hasTitulo={docTypes.has("titulo")}
            returnTo="bienvenida"
          />
        );
      }

      body = (
        <Card>
          {backLink(prevKey)}
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">
            {revisiting ? "Revisando un paso anterior" : state.doneCount >= state.totalCount - 2 ? "Ya casi terminas" : "Siguiente paso"}
          </p>
          <h2 className="mt-2 text-[1.3rem] text-forest">{copy.title}</h2>
          <p className="mt-2 mb-5 text-[0.92rem] text-[#42504A]">{copy.text}</p>
          {stepBody}
          {revisiting && currentIdx + 1 < steps.length && (
            <Link
              href={`/bienvenida?paso=${steps[currentIdx + 1].key}`}
              className="mt-4 inline-block cursor-pointer text-[0.85rem] font-medium text-forest underline"
            >
              Continuar sin cambios →
            </Link>
          )}
          {next.optional && !revisiting && (
            <form action={skipStep} className="mt-4">
              <input type="hidden" name="step" value={next.key} />
              <button type="submit" className="text-[0.85rem] text-[#7C877F] underline">
                {next.key === "google" && !hasGoogle ? "Continuar" : "Omitir por ahora"}
              </button>
            </form>
          )}
        </Card>
      );
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="px-6 py-14 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[600px] text-center">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">Bienvenid@ a Lemy</p>
          <h1 className="mt-2.5 font-display text-[1.9rem] font-medium text-forest sm:text-[2.2rem]">
            Empecemos
          </h1>
          {progress && progress.total > 0 && (
            <div className="mx-auto mt-5 max-w-sm">
              <div className="h-2 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-forest transition-all"
                  style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[0.78rem] text-[#7C877F]">
                {progress.done} de {progress.total} pasos
              </p>
            </div>
          )}
          {error && (
            <p className="mt-5 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.88rem] text-rose-deep">
              {error === "no_cambio"
                ? "Tu perfil de terapeuta ya tiene avance, así que no lo cambiamos a paciente para no borrar lo que ya llenaste. Sigue con tu perfil; si de verdad quieres cambiarte, escríbenos a hola@lemy.mx."
                : error === "ciudad"
                ? "Elige tu estado y tu ciudad para continuar."
                : error === "horario"
                ? "Elige al menos un día y revisa que cada horario termine después de empezar y que no se encimen."
                : error === "foto" || error === "foto_grande" || error === "foto_falta"
                  ? error === "foto_grande"
                    ? "La foto pesa demasiado (máximo 5 MB)."
                    : error === "foto_falta"
                      ? "Sube una foto para continuar."
                      : "No pudimos subir tu foto. Usa una imagen JPG o PNG."
                  : error === "redes"
                    ? "Escribe tu WhatsApp con lada (al menos 10 dígitos) para continuar."
                    : error === "documentos"
                  ? "No pudimos registrar tus documentos. Revisa que sean PDF o imagen (máx. 8 MB) y vuelve a intentar."
                  : "Completa todos los campos para continuar."}
            </p>
          )}
          <div className="text-left">{body}</div>
          {/* Salida sin fricción: quien se activó como terapeuta sin querer (y aún no construye
              nada) vuelve a paciente con un clic; si ya hizo algo, no se borra nada. */}
          {state.role === "therapist" && (
            <form action={switchBackToPatient} className="mt-6">
              <button type="submit" className="cursor-pointer text-[0.82rem] text-[#7C877F] underline underline-offset-2 hover:text-forest">
                ¿Buscas terapia, no ofrecerla? Cambiar a paciente
              </button>
            </form>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
