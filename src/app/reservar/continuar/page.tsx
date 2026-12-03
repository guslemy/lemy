import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SubmitButton } from "@/components/ui/submit-button";
import { hasCompleteProfile } from "@/lib/supabase/profile-completeness";
import { whenLabelFor } from "@/lib/notifications/instant";
import { requestAppointment } from "../../[slug]/actions";
import { getOnboardingState } from "@/lib/onboarding";

// Retoma una reserva que la persona dejó a medias para iniciar sesión o crear
// su cuenta: llega aquí con el horario, la modalidad, el método de pago y el
// servicio ya elegidos (ver requestAppointment en [slug]/actions.ts) y solo
// tiene que confirmar. No se crea la cita sola al abrir el link a propósito:
// un link no debe poder agendar nada sin un clic explícito.
export default async function ContinuarReservaPage({
  searchParams,
}: {
  searchParams: Promise<{
    slug?: string;
    scheduled_at?: string;
    modality?: string;
    payment_method?: string;
    service_id?: string;
  }>;
}) {
  const sp = await searchParams;
  const slug = sp.slug ?? "";
  const scheduledAt = sp.scheduled_at ?? "";
  const modality = sp.modality === "presencial" ? "presencial" : "online";
  const paymentMethod = sp.payment_method === "card" ? "card" : "cash";
  const serviceId = sp.service_id ?? "";

  // Datos incompletos o raros: de vuelta al buscador, sin romper nada.
  if (!slug || !scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) redirect("/buscar");

  const resumePath = `/reservar/continuar?${new URLSearchParams({
    slug,
    scheduled_at: scheduledAt,
    modality,
    payment_method: paymentMethod,
    ...(serviceId ? { service_id: serviceId } : {}),
  }).toString()}`;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(resumePath)}&flujo=reserva`);

  // Si todavía faltan nombre o teléfono, se piden primero (la reserva se retoma
  // sola al guardar, ver completar-perfil/actions.ts).
  if (!(await hasCompleteProfile(supabase, user.id))) {
    const params = new URLSearchParams({
      next_slug: slug,
      next_scheduled_at: scheduledAt,
      next_modality: modality,
      next_payment_method: paymentMethod,
      ...(serviceId ? { next_service_id: serviceId } : {}),
    });
    redirect(`/completar-perfil?${params.toString()}`);
  }

  // Onboarding primero: un paciente nuevo responde sus 2 preguntas antes de
  // confirmar la cita, y de ahí regresa aquí.
  const onboarding = await getOnboardingState(supabase, user.id);
  if (onboarding?.blocking) redirect(`/bienvenida?next=${encodeURIComponent(resumePath)}`);

  const { data: therapist } = await supabase
    .from("therapists")
    .select("display_name")
    .eq("slug", slug)
    .maybeSingle();
  if (!therapist) redirect("/buscar");

  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[520px]">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">Ya casi</p>
          <h1 className="mt-2.5 font-display text-[1.9rem] font-medium text-forest sm:text-[2.3rem]">
            Termina de agendar tu consulta
          </h1>

          <div className="signature-corner mt-8 space-y-3 rounded-[28px] border border-line bg-card p-7 text-[0.95rem] text-[#3E4B44]">
            <p>
              <span className="text-[#7C877F]">Terapeuta: </span>
              <strong className="text-forest">{therapist.display_name as string}</strong>
            </p>
            <p>
              <span className="text-[#7C877F]">Horario: </span>
              <strong className="text-forest">{whenLabelFor(scheduledAt)}</strong>
            </p>
            <p>
              <span className="text-[#7C877F]">Modalidad: </span>
              <strong className="text-forest">{modality === "presencial" ? "Presencial" : "En línea"}</strong>
            </p>
            <p>
              <span className="text-[#7C877F]">Pago: </span>
              <strong className="text-forest">{paymentMethod === "card" ? "Con tarjeta" : "En efectivo"}</strong>
            </p>

            <form action={requestAppointment} className="pt-3">
              <input type="hidden" name="therapist_slug" value={slug} />
              <input type="hidden" name="scheduled_at" value={scheduledAt} />
              <input type="hidden" name="modality" value={modality} />
              <input type="hidden" name="payment_method" value={paymentMethod} />
              <input type="hidden" name="therapist_service_id" value={serviceId} />
              <SubmitButton className="w-full">Confirmar solicitud</SubmitButton>
            </form>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
