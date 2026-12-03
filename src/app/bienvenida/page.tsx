import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { getOnboardingState, type TherapistStepKey } from "@/lib/onboarding";
import { becomeTherapist } from "@/app/dashboard/actions";
import { saveOrigin, saveBasicProfile, skipStep, finishOnboarding } from "./actions";
import { addAvailabilitySlot } from "@/app/dashboard/disponibilidad/actions";
import { createSubscriptionCheckout } from "@/app/dashboard/suscripcion/actions";
import { GoogleCalendarConnectButton } from "@/components/google-calendar-connect-button";
import { GoogleCalendarDisclosure } from "@/components/google-calendar-disclosure";
import { VerificationDocsForm } from "@/components/verification-docs-form";

const DAY_CHIPS = [
  { value: 1, label: "Lun" },
  { value: 2, label: "Mar" },
  { value: 3, label: "Mié" },
  { value: 4, label: "Jue" },
  { value: 5, label: "Vie" },
  { value: 6, label: "Sáb" },
  { value: 0, label: "Dom" },
];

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
    text: "Elige los días y horas en que atiendes. Sin esto nadie puede agendar contigo.",
    cta: "Configurar mi disponibilidad",
    href: "/dashboard?tab=disponibilidad",
  },
  plan: {
    title: "Elige tu plan",
    text: "Tienes 15 días de prueba gratis, así que no hace falta decidir hoy. Cuando quieras, aquí eliges el plan que más te convenga.",
    cta: "Ver planes",
    href: "/dashboard?tab=suscripcion",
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

function Select({ name, label, options }: { name: string; label: string; options: string[] }) {
  return (
    <label className="block text-left text-[0.88rem] text-[#3E4B44]">
      {label}
      <select name={name} required defaultValue="" className="input-lemy mt-1.5 w-full text-[#5A665F]">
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
  searchParams: Promise<{ rol?: string; error?: string; next?: string }>;
}) {
  const { rol, error, next: nextParam } = await searchParams;
  // Reserva a medias: quien viene de agendar es paciente, no se le pregunta el rol.
  const resumeBooking = nextParam?.startsWith("/reservar/continuar") ? nextParam : null;
  // También se salta la pregunta de rol si ya la contestó antes de crear la cuenta.
  const roleKnown = Boolean(resumeBooking) || rol === "paciente";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const state = await getOnboardingState(supabase, user.id);
  if (!state || state.role === "admin") redirect("/dashboard");

  // Documentos de verificación ya subidos (para el paso de verificación).
  const { data: credRows } = await supabase
    .from("therapist_credentials")
    .select("tipo")
    .eq("therapist_id", user.id)
    .in("tipo", ["cedula", "identificacion", "titulo"]);
  const docTypes = new Set((credRows ?? []).map((c) => c.tipo as string));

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
          {rol === "terapeuta" ? (
            <>
              <p className="mt-2 text-[0.92rem] text-[#42504A]">
                Vamos a crear tu perfil profesional. Son pocos pasos y tienes 15 días de prueba gratis.
              </p>
              <form action={becomeTherapist} className="mt-5">
                <input type="hidden" name="return_to" value="bienvenida" />
                <Button type="submit" variant="primary">
                  Continuar como terapeuta
                </Button>
              </form>
            </>
          ) : (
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
          )}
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
              <Select name="heard" label="¿Cómo te enteraste de Lemy?" options={HEARD} />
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
    const next = state.nextStep;

    if (!next) {
      body = (
        <Card>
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
            <Select name="reason" label="¿Qué te trajo a Lemy?" options={THERAPIST_REASONS} />
            <Select name="heard" label="¿Cómo te enteraste de Lemy?" options={HEARD} />
            <Button type="submit" variant="primary" className="self-start">
              Continuar
            </Button>
          </form>
        </Card>
      );
    } else if (next.key === "perfil") {
      body = (
        <Card>
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">Tu perfil básico</p>
          <h2 className="mt-2 text-[1.3rem] text-forest">¿Cómo te presentamos?</h2>
          <p className="mt-2 text-[0.88rem] text-[#42504A]">
            Lo demás (bio, enfoques, tarifas, foto) lo completas después desde tu panel.
          </p>
          <form action={saveBasicProfile} className="mt-5 flex flex-col gap-3">
            <input name="display_name" required minLength={2} placeholder="Nombre profesional (como te verán)" className="input-lemy" />
            <input name="profession" required minLength={2} placeholder="Profesión (ej. Psicóloga clínica)" className="input-lemy" />
            <input name="city" required minLength={2} placeholder="Ciudad donde atiendes" className="input-lemy" />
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
        stepBody = (
          <>
            <GoogleCalendarConnectButton label="Conectar Google Calendar" next="/bienvenida" />
            <GoogleCalendarDisclosure className="mt-3" />
          </>
        );
      } else if (next.key === "disponibilidad") {
        stepBody = (
          <form action={addAvailabilitySlot} className="flex flex-col gap-4">
            <input type="hidden" name="return_to" value="bienvenida" />
            <div>
              <p className="mb-2 text-[0.85rem] font-medium text-forest">Días que atiendes</p>
              <div className="flex flex-wrap gap-2">
                {DAY_CHIPS.map((d) => (
                  <label
                    key={d.value}
                    className="cursor-pointer rounded-full border border-line px-4 py-1.5 text-[0.85rem] text-[#3E4B44] has-[:checked]:border-forest has-[:checked]:bg-forest has-[:checked]:text-sage-white"
                  >
                    <input type="checkbox" name="day_of_week" value={d.value} className="sr-only" />
                    {d.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="text-[0.85rem] font-medium text-forest">
                Desde
                <input type="time" name="start_time" required defaultValue="09:00" className="input-lemy mt-1.5 block" />
              </label>
              <label className="text-[0.85rem] font-medium text-forest">
                Hasta
                <input type="time" name="end_time" required defaultValue="17:00" className="input-lemy mt-1.5 block" />
              </label>
            </div>
            <Button type="submit" variant="primary" className="self-start">
              Guardar mi disponibilidad
            </Button>
            <p className="text-[0.8rem] text-[#8B978F]">
              Después podrás agregar más bloques, vacaciones y descansos desde tu panel.
            </p>
          </form>
        );
      } else if (next.key === "plan") {
        stepBody = (
          <div className="flex flex-wrap gap-3">
            <form action={createSubscriptionCheckout}>
              <input type="hidden" name="return_to" value="bienvenida" />
              <input type="hidden" name="plan" value="base" />
              <Button type="submit" variant="primary">
                Plan Empieza
              </Button>
            </form>
            <form action={createSubscriptionCheckout}>
              <input type="hidden" name="return_to" value="bienvenida" />
              <input type="hidden" name="plan" value="plus" />
              <Button type="submit" variant="ghost">
                Plan Gestiona
              </Button>
            </form>
          </div>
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
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">
            {state.doneCount >= state.totalCount - 2 ? "Ya casi terminas" : "Siguiente paso"}
          </p>
          <h2 className="mt-2 text-[1.3rem] text-forest">{copy.title}</h2>
          <p className="mt-2 mb-5 text-[0.92rem] text-[#42504A]">{copy.text}</p>
          {stepBody}
          {next.optional && (
            <form action={skipStep} className="mt-4">
              <input type="hidden" name="step" value={next.key} />
              <button type="submit" className="text-[0.85rem] text-[#7C877F] underline">
                Omitir por ahora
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
              {error === "horario"
                ? "Elige al menos un día y revisa que la hora de inicio sea antes que la de fin."
                : error === "documentos"
                  ? "No pudimos registrar tus documentos. Revisa que sean PDF o imagen (máx. 8 MB) y vuelve a intentar."
                  : "Completa todos los campos para continuar."}
            </p>
          )}
          <div className="text-left">{body}</div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
