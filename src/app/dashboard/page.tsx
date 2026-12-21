import { ayudaHref } from "@/content/ayuda";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { ReferralBanner } from "@/components/referral-banner";
import { ActivationChecklistCard } from "@/components/activation-checklist-card";
import { getActivationChecklist, isGoogleAccount } from "@/lib/activation-checklist";
import { PanelTabs, type PanelTab } from "@/components/panel-tabs";
import { SelectTabButton } from "@/components/select-tab-button";
import { ShareProfileBar } from "@/components/share-profile-bar";
import { ScrollToFlash } from "@/components/scroll-to-flash";
import { TherapistPerfilTab } from "@/components/dashboard-tabs/therapist-perfil-tab";
import { TherapistDisponibilidadTab } from "@/components/dashboard-tabs/therapist-disponibilidad-tab";
import { TherapistCitasTab } from "@/components/dashboard-tabs/therapist-citas-tab";
import { TherapistSuscripcionTab } from "@/components/dashboard-tabs/therapist-suscripcion-tab";
import { TherapistPagosTab } from "@/components/dashboard-tabs/therapist-pagos-tab";
import { PatientMisCitasTab } from "@/components/dashboard-tabs/patient-mis-citas-tab";
import { NotificationsToggles } from "@/components/notifications-toggle";
import { InstallAppButton } from "@/components/install-app-button";
import { ProfileHiddenDialog } from "@/components/profile-hidden-dialog";
import { PaymentGraceDialog } from "@/components/payment-grace-dialog";
import { PasswordNudge } from "@/components/password-nudge";
import { graceDaysLeft } from "@/lib/subscription-grace";
import { becomeTherapist } from "./actions";
import { savePatientBirthDate } from "./cumpleanos-actions";
import { getOnboardingState } from "@/lib/onboarding";
import { ensureProfile } from "@/lib/supabase/ensure-profile";

// Bifurca por rol. Admin va a /dashboard/admin (su propio panel con
// pestañas). Terapeuta y paciente tienen aquí mismo su panel con pestañas
// (2026-08-14): antes cada sección (perfil, disponibilidad, citas,
// suscripción, cobros / mis citas) era su propia página — ahora todo vive
// en /dashboard, cambiar de sección no navega a otro lado. Las rutas viejas
// (/dashboard/perfil, etc.) siguen existiendo como redirects, por si algún
// correo o bookmark viejo apunta ahí (ver cada carpeta).
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/");

  const loadProfile = () =>
    supabase
      .from("profiles")
      .select("role, full_name, push_enabled, email_whatsapp_enabled")
      .eq("id", user.id)
      .maybeSingle();

  let { data: profile } = await loadProfile();
  // Red de seguridad (2026-10-15): si por cualquier motivo la cuenta existe en
  // auth pero NO tiene fila en `profiles` (pasó cuando el link de confirmación
  // de correo fallaba antes de crearla), se crea aquí. Sin esto, botones como
  // "Activar cuenta de terapeuta" actualizaban 0 filas y parecían no hacer nada.
  if (!profile) {
    await ensureProfile(supabase, user);
    ({ data: profile } = await loadProfile());
  }

  const isTherapist = profile?.role === "therapist";
  const isAdmin = profile?.role === "admin";

  // Consulta aparte a propósito (no dentro de loadProfile): si por algún
  // motivo la columna aún no existe en la base de datos (migración 0045 sin
  // correr), esto falla solo y el panel completo sigue funcionando.
  const { data: waRow } = await supabase
    .from("profiles")
    .select("whatsapp_opt_in")
    .eq("id", user.id)
    .maybeSingle();
  const whatsappOptIn = Boolean(waRow?.whatsapp_opt_in);

  // (2026-11-22) Paciente importado que entra por primera vez = reclamó su
  // cuenta: a partir de aquí sí recibe avisos. Consulta aparte y tolerante
  // (migración 0051).
  const { data: importedRow } = await supabase
    .from("profiles")
    .select("is_imported, imported_claimed_at")
    .eq("id", user.id)
    .maybeSingle();
  if (importedRow?.is_imported && !importedRow.imported_claimed_at) {
    await supabase.from("profiles").update({ imported_claimed_at: new Date().toISOString() }).eq("id", user.id);
  }

  // Admin no tiene nada que hacer en esta pantalla intermedia — su panel
  // real (contenido, verificaciones, usuarios) siempre es /dashboard/admin.
  // Antes había una tarjeta con un botón para llegar ahí; Gustavo pidió
  // saltársela (2026-08-14, ver project_lemy_dashboard_admin_redirect_pending
  // en memoria — ya confirmado, este redirect lo resuelve).
  if (isAdmin) redirect("/dashboard/admin");

  // Onboarding obligatorio: cuentas nuevas pasan primero por /bienvenida. No se
  // interrumpe si la persona viene de una acción con aviso (p. ej. una reserva
  // recién hecha): ahí se le deja ver su panel.
  const onboarding = await getOnboardingState(supabase, user.id);
  const hasActionFlash = Object.keys(sp).some((k) => k !== "tab" && Boolean(sp[k]));
  // Terapeutas: sin excepciones, no pueden salirse del asistente.
  if (onboarding?.blocking && (onboarding.role === "therapist" || !hasActionFlash)) redirect("/bienvenida");
  // Terapeuta que ya terminó todos los pasos: se cierra el onboarding para que no
  // vuelva a bloquearse si más adelante cambia algo (p. ej. borra un horario).
  if (onboarding && onboarding.role === "therapist" && !onboarding.completed && !onboarding.nextStep) {
    await supabase.from("profiles").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", user.id);
  }

  const { data: therapist } = isTherapist
    ? await supabase
        .from("therapists")
        .select(
          "slug, display_name, is_published, subscription_plan, subscription_status, subscription_past_due_since, trial_ends_at, verification_status, google_calendar_connected"
        )
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };

  // Pendiente que quedó al omitir un paso del onboarding: si omitió Google
  // Calendar y sigue sin conectarlo, se le recuerda arriba de su panel.
  const { data: skippedRow } = isTherapist
    ? await supabase.from("profiles").select("onboarding_skipped").eq("id", user.id).maybeSingle()
    : { data: null };
  const googlePendiente =
    isTherapist &&
    ((skippedRow?.onboarding_skipped as string[] | null) ?? []).includes("google") &&
    !therapist?.google_calendar_connected;

  // Checklist de activación: solo cuando ya terminó el onboarding y le faltan pasos.
  const activationItems =
    isTherapist && (onboarding?.completed || (onboarding && !onboarding.blocking))
      ? await getActivationChecklist(supabase, user.id, isGoogleAccount(user))
      : [];

  // Tarjeta "¿Eres terapeuta?": solo durante los primeros 7 días de la cuenta.
  // eslint-disable-next-line react-hooks/purity -- se evalúa una vez por petición
  const showTherapistCard = !user.created_at || Date.now() - new Date(user.created_at).getTime() < 7 * 24 * 3600 * 1000;

  const sinPlan = isTherapist && therapist?.subscription_status !== "active";

  // (2026-11-22) Perfil oculto por falta de plan: la prueba ya terminó y no hay
  // suscripción vigente. Se le muestra un aviso emergente al iniciar sesión.
  // eslint-disable-next-line react-hooks/purity -- se evalúa una vez por petición
  const nowMs = Date.now();
  const perfilOcultoPorPlan =
    isTherapist &&
    !["active", "trialing", "past_due"].includes(therapist?.subscription_status ?? "inactive") &&
    Boolean(therapist?.trial_ends_at) &&
    new Date(therapist!.trial_ends_at as string).getTime() <= nowMs;
  // (2026-11-22) Un perfil sin verificar tampoco es público (ver migración
  // 0050_verificacion_obligatoria).
  const perfilOcultoPorVerificacion = isTherapist && therapist?.verification_status !== "verified";
  // El aviso emergente de "falta verificar" solo aparece si todavía no subió sus
  // documentos: si ya los subió y están en revisión, no hay nada que pedirle.
  let docsEnRevision = false;
  if (perfilOcultoPorVerificacion) {
    const { data: docRows } = await supabase
      .from("therapist_credentials")
      .select("tipo")
      .eq("therapist_id", user.id)
      .in("tipo", ["cedula", "identificacion"]);
    const tipos = new Set((docRows ?? []).map((d) => d.tipo as string));
    docsEnRevision = tipos.has("cedula") && tipos.has("identificacion");
  }
  const avisoPorVerificacion = perfilOcultoPorVerificacion && !docsEnRevision;
  const mostrarAvisoPerfilOculto = perfilOcultoPorPlan || avisoPorVerificacion;
  // Pago atrasado: aviso amable con los días de gracia que quedan (ver
  // lib/subscription-grace.ts). Se muestra al abrir Lemy mientras siga atrasado.
  const pagoAtrasado = isTherapist && therapist?.subscription_status === "past_due";
  const diasDeGracia = pagoAtrasado
    ? graceDaysLeft(therapist?.subscription_past_due_since as string | null | undefined, nowMs)
    : 0;
  // El link "Ver mi perfil público" solo sirve si la página realmente existe.
  const perfilVisible = Boolean(therapist?.is_published) && !perfilOcultoPorPlan && !perfilOcultoPorVerificacion;

  // (2026-11-03) Un terapeuta también puede reservar con OTRO terapeuta (como
  // paciente), y antes no tenía ninguna pantalla para ver esas citas. Si tiene
  // al menos una, se le muestra una pestaña extra con la vista de paciente.
  const { count: asPatientCount } = isTherapist
    ? await supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("patient_id", user.id)
        .neq("status", "cancelled")
    : { count: 0 };
  const hasPatientTab = (asPatientCount ?? 0) > 0;

  const therapistTabs: PanelTab[] = isTherapist
    ? [
        // "Consultas" (antes "Citas") va primero y es la pestaña default —
        // a petición de Gustavo (2026-09-21): es lo que un terapeuta quiere
        // ver apenas entra, no su formulario de perfil. La key interna se
        // queda como "citas" a propósito (no solo la etiqueta cambió) —
        // hay redirects en varios lados (dashboard/citas/actions.ts,
        // completar-perfil/actions.ts, etc.) que apuntan a
        // "/dashboard?tab=citas&..."; cambiar la key rompería todos esos
        // sin necesidad, el rename es solo visual.
        {
          key: "citas",
          label: "Consultas",
          content: <TherapistCitasTab params={sp} />,
        },
        ...(hasPatientTab
          ? [
              {
                key: "como-paciente",
                label: "Mis citas como paciente",
                content: <PatientMisCitasTab params={sp} variant="therapist" />,
              },
            ]
          : []),
        {
          key: "perfil",
          label: "Editar perfil",
          content: <TherapistPerfilTab params={sp} />,
        },
        {
          key: "disponibilidad",
          label: "Disponibilidad",
          content: <TherapistDisponibilidadTab params={sp} />,
        },
        {
          key: "suscripcion",
          label: "Suscripción",
          content: <TherapistSuscripcionTab params={sp} />,
        },
        {
          key: "pagos",
          label: "Cobros por consulta",
          content: <TherapistPagosTab params={sp} />,
        },
      ]
    : [];

  const patientTabs: PanelTab[] = [
    {
      key: "citas",
      label: "Mis citas",
      content: <PatientMisCitasTab params={sp} />,
    },
  ];

  // Las acciones de paciente (cancelar, aceptar, rechazar) redirigen a
  // ?tab=citas con su aviso; en un terapeuta esa pestaña es la de SUS
  // consultas, así que si trae uno de esos avisos se le lleva a la pestaña
  // de sus citas como paciente.
  const patientFlash = Boolean(sp.cancelado || sp.aceptado || sp.rechazado || sp.telefono_guardado);
  const initialTabKey =
    isTherapist && hasPatientTab && patientFlash && (!sp.tab || sp.tab === "citas")
      ? "como-paciente"
      : sp.tab || "citas";
  const hasFlash = Object.keys(sp).some((k) => k !== "tab" && Boolean(sp[k]));

  // Cumpleaños (opcional) del paciente, para la felicitación automática de Lemy.
  const { data: patientRow } = !isTherapist
    ? await supabase.from("patients").select("birth_date").eq("id", user.id).maybeSingle()
    : { data: null };

  // Paciente que llegó por una invitación (cuenta importada) y todavía no define contraseña.
  const needsPassword = !isTherapist && Boolean(importedRow?.is_imported) && !user.user_metadata?.password_set;

  return (
    <>
      <SiteHeader />

      {needsPassword && <PasswordNudge />}

      {pagoAtrasado ? (
        <PaymentGraceDialog daysLeft={diasDeGracia} />
      ) : (
        mostrarAvisoPerfilOculto && (
          <ProfileHiddenDialog needsPlan={perfilOcultoPorPlan} needsVerification={avisoPorVerificacion} />
        )
      )}

      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[760px]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">Tu cuenta</p>
              <h1 className="mt-2.5 font-display text-[1.9rem] font-medium text-forest sm:text-[2.3rem]">
                Hola, {profile?.full_name ?? user.email}
              </h1>
              {/* (2026-11-01) Dos personas no recordaban con qué correo crearon su
                  cuenta y no había dónde verlo. Se muestra el correo real de
                  la cuenta y cómo ingresa (Google o correo y contraseña). */}
              {user.email && (
                <p className="mt-2 text-[0.85rem] text-[#7C877F]">
                  Tu cuenta: <span className="font-medium text-[#3E4B44]">{user.email}</span>
                  {" · "}
                  {(user.app_metadata?.providers as string[] | undefined)?.includes("google") ||
                  user.app_metadata?.provider === "google"
                    ? "Ingresas con Google"
                    : "Ingresas con correo y contraseña"}
                </p>
              )}
            </div>

            {/* Visible siempre, sin importar la pestaña activa ni el rol (vive
                fuera de PanelTabs) — mismo criterio que el botón de "Ver mi
                perfil público" de abajo: es un ajuste de cuenta, no algo
                atado a una sección en particular. Aplica a todos los
                dispositivos de una vez (profiles.push_enabled), no solo a
                este navegador — ver notifications-toggle.tsx. */}
            <div className="flex flex-wrap items-center gap-2.5">
              <InstallAppButton />
              <NotificationsToggles
                initialPushEnabled={profile?.push_enabled ?? true}
                initialEmailWhatsappEnabled={profile?.email_whatsapp_enabled ?? true}
                initialWhatsappOptIn={whatsappOptIn}
              />

              {/* Visible siempre, sin importar la pestaña activa (vive fuera de
                  PanelTabs) — antes el único link a esto estaba hasta abajo del
                  formulario de "Editar perfil", enterrado tras un scroll largo.
                  Solo se muestra si el perfil ya está publicado: antes de eso
                  la página /[slug] ni siquiera existe (getTherapist filtra por
                  is_published), así que el link rompería. */}
              {isTherapist && therapist?.slug && perfilVisible && (
                <Button href={`/${therapist.slug}`} variant="ghost" className="shrink-0">
                  Ver mi perfil público →
                </Button>
              )}
            </div>
          </div>

          {isTherapist && therapist?.slug && (
            <ReferralBanner link={`${process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx"}/api/ref?code=${therapist.slug}`} />
          )}

          {activationItems.length > 0 && <ActivationChecklistCard items={activationItems} />}

          {isTherapist && sp.google_permisos && (
            <div className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-4">
              <p className="text-[0.9rem] text-rose-deep">
                No se conectó tu Google Calendar: faltó aceptar algún permiso. Vuelve a conectarlo y deja
                marcadas todas las casillas de calendario en la pantalla de Google.
              </p>
            </div>
          )}

          {googlePendiente && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-forest/30 bg-forest/5 px-5 py-4">
              <p className="text-[0.9rem] text-forest">
                Pendiente: conecta tu Google Calendar para que tus citas creen el evento y el Meet automáticamente.
              </p>
              <SelectTabButton tabKey="perfil">Conectar ahora</SelectTabButton>
            </div>
          )}

          {sinPlan && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-4">
              <p className="text-[0.9rem] text-rose-deep">
                Actualmente no cuentas con un plan. Elígelo y comienza a recibir pacientes ya.
              </p>
              <SelectTabButton tabKey="suscripcion">Elegir plan</SelectTabButton>
            </div>
          )}

          {isTherapist && therapist?.slug && perfilVisible && (
            <ShareProfileBar slug={therapist.slug} siteUrl={process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx"} />
          )}

          {/* Si la URL trae algún parámetro de aviso (todo menos ?tab=), lleva la
              vista al inicio del panel para que se vea el letrero. */}
          {/* eslint-disable-next-line react-hooks/purity -- se renderiza una vez por petición; solo sirve para distinguir un render de otro */}
          <ScrollToFlash active={hasFlash} renderId={Date.now()} />

          {isTherapist ? (
            <div id="panel-tabs" className="mt-8 scroll-mt-24">
              <PanelTabs
                tabs={therapistTabs}
                initialTabKey={initialTabKey}
                softUrl
                helpSlugs={{
                  citas: ayudaHref("confirmar-reagendar-cancelar-citas"),
                  perfil: ayudaHref("configurar-perfil-terapeuta-lemy"),
                  disponibilidad: ayudaHref("configurar-disponibilidad-horarios"),
                  suscripcion: ayudaHref("planes-empieza-y-gestiona"),
                  pagos: ayudaHref("cobrar-consultas-con-tarjeta"),
                }}
              />
            </div>
          ) : (
            <div id="panel-tabs" className="mt-8 scroll-mt-24">
              <PanelTabs tabs={patientTabs} initialTabKey={initialTabKey} softUrl helpSlugs={{ citas: ayudaHref("agendar-cita-con-un-psicologo") }} />
            </div>
          )}

          {sp.activar_error === "1" && (
            <p className="mt-6 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-[0.9rem] text-rose-deep">
              No pudimos activar tu cuenta de terapeuta. Cierra sesión, vuelve a entrar e inténtalo de
              nuevo; si sigue igual, escríbenos a hola@lemy.mx.
            </p>
          )}

          {!isTherapist && (
            <div className="mt-8 rounded-[28px] border border-line bg-card px-7 py-5">
              <form action={savePatientBirthDate} className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                <label htmlFor="birth_date" className="text-[0.95rem] font-medium text-forest">
                  Agrega tu fecha de nacimiento
                </label>
                <input
                  id="birth_date"
                  type="date"
                  name="birth_date"
                  defaultValue={(patientRow?.birth_date as string | null) ?? ""}
                  max={new Date().toISOString().slice(0, 10)}
                  className="input-lemy w-[190px]"
                />
                <Button type="submit" variant="primary">
                  Guardar
                </Button>
              </form>
              {sp.cumple === "ok" && <p className="mt-3 text-[0.85rem] text-forest">Listo, guardamos tu fecha.</p>}
              {sp.cumple === "borrado" && <p className="mt-3 text-[0.85rem] text-forest">Listo, borramos tu fecha.</p>}
              {sp.cumple === "error" && (
                <p className="mt-3 text-[0.85rem] text-rose-deep">Esa fecha no es válida. Revísala e inténtalo de nuevo.</p>
              )}
            </div>
          )}

          {/* "¿Eres terapeuta?": tarjeta completa solo la primera semana de la cuenta (quien es terapeuta suele
              crear su perfil al inicio); después queda un enlace discreto. El menú superior también lo ofrece. */}
          {!isTherapist && showTherapistCard && (
            <div className="signature-corner mt-8 rounded-[28px] border border-line bg-card p-7">
              <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">
                ¿Eres terapeuta?
              </p>
              <h2 className="mt-2 text-[1.2rem] text-forest">Activa tu perfil en Lemy</h2>
              <p className="mt-2 text-[0.92rem] text-[#42504A]">
                Crea tu perfil profesional: formación, enfoque, tarifas y a quién atiendes. Tú decides
                cuándo publicarlo.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <form action={becomeTherapist}>
                  <Button type="submit" variant="primary">
                    Activar cuenta de terapeuta
                  </Button>
                </form>
              </div>
            </div>
          )}
          {!isTherapist && !showTherapistCard && (
            <form action={becomeTherapist} className="mt-6">
              <button type="submit" className="cursor-pointer text-[0.8rem] text-[#8B978F] underline underline-offset-2 hover:text-forest">
                ¿Eres terapeuta? Activa tu perfil profesional
              </button>
            </form>
          )}
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
