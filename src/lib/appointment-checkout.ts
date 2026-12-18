import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe, calculateApplicationFeeCents } from "@/lib/stripe";
import { ensureLemyBranding } from "@/lib/stripe-branding";

// Arranca el cobro real de una cita recién creada (status pending_payment) —
// Direct charge: la Checkout Session se crea EN la cuenta conectada del
// terapeuta ({ stripeAccount: accountId }), así que el dinero llega directo
// a él y él es quien factura. Lemy se queda con application_fee_amount.
// Se usa el service client porque esto corre justo después de crear la
// cita (antes de que el navegador del paciente haya vuelto a cargar nada
// con su propia sesión) y necesita leer datos del terapeuta sin depender
// de RLS de lectura pública.
export async function startAppointmentCheckout(appointmentId: string): Promise<string | null> {
  const stripe = getStripe();
  const supabase = createServiceClient();

  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, therapist_id, price, scheduled_at")
    .eq("id", appointmentId)
    .maybeSingle();

  if (!appointment) return null;

  const { data: therapist } = await supabase
    .from("therapists")
    .select("stripe_connect_account_id, stripe_connect_charges_enabled, display_name, slug")
    .eq("id", appointment.therapist_id)
    .maybeSingle();

  if (!therapist?.stripe_connect_account_id || !therapist.stripe_connect_charges_enabled) {
    return null;
  }

  const h = await headers();
  const host = h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  const base = host ? `${proto}://${host}` : process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx";

  const priceMxn = Number(appointment.price) || 0;
  const feeCents = calculateApplicationFeeCents(priceMxn);

  await ensureLemyBranding(stripe, therapist.stripe_connect_account_id, therapist.display_name);

  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "mxn",
            unit_amount: Math.round(priceMxn * 100),
            product_data: {
              name: `Consulta con ${therapist.display_name}`,
            },
          },
          quantity: 1,
        },
      ],
      payment_intent_data: {
        application_fee_amount: feeCents,
      },
      metadata: { lemy_kind: "appointment_payment", appointment_id: appointmentId },
      success_url: `${base}/gracias/${appointmentId}`,
      cancel_url: `${base}/${therapist.slug}?pago_cancelado=1#agenda`,
    },
    { stripeAccount: therapist.stripe_connect_account_id }
  );

  if (!session.url) return null;

  await supabase
    .from("appointments")
    .update({ stripe_checkout_session_id: session.id, application_fee_cents: feeCents })
    .eq("id", appointmentId);

  return session.url;
}

// Antes de que el barrido del cron libere un horario por "no se completó el
// pago a tiempo" (20 minutos, ver runNotificationSweep en
// lib/notifications/engine.ts, a petición de Gustavo 2026-09-21), se
// confirma directo con Stripe si esa Checkout Session sí se completó — por
// si nuestro webhook (checkout.session.completed) falló o se retrasó justo
// en esa ventana tan corta. Devuelve true si Stripe dice que el pago SÍ se
// completó (en cuyo caso quien llama debe confirmar la cita en vez de
// cancelarla — ver el uso en engine.ts, que se autorrepara llamando a
// confirmAppointmentAndCreateEvent en ese caso). false ante cualquier duda
// (sesión no encontrada, no pagada, error de red) — mejor cancelar de más
// por error de red que dejar un horario bloqueado para siempre.
// Vence la sesión de pago de una cita cuyo horario se acaba de liberar, para que nadie
// pueda seguir pagando en esa pantalla de Stripe después (por defecto Stripe la deja
// abierta 24 h; ver prepareLatePayment en late-payment.ts, la red de seguridad). Nunca lanza.
export async function expireCheckoutSession(appointmentId: string): Promise<void> {
  try {
    const supabase = createServiceClient();
    const { data: appointment } = await supabase
      .from("appointments")
      .select("therapist_id, stripe_checkout_session_id")
      .eq("id", appointmentId)
      .maybeSingle();
    if (!appointment?.stripe_checkout_session_id) return;
    const { data: therapist } = await supabase
      .from("therapists")
      .select("stripe_connect_account_id")
      .eq("id", appointment.therapist_id)
      .maybeSingle();
    if (!therapist?.stripe_connect_account_id) return;
    await getStripe().checkout.sessions.expire(appointment.stripe_checkout_session_id as string, undefined, {
      stripeAccount: therapist.stripe_connect_account_id as string,
    });
  } catch (err) {
    // Si ya estaba pagada, vencida o completada, Stripe responde error: no importa.
    console.error(`No se pudo vencer la sesión de pago de la cita ${appointmentId}:`, err instanceof Error ? err.message : err);
  }
}

export async function verifyCheckoutSessionPaid(appointmentId: string): Promise<boolean> {
  try {
    const stripe = getStripe();
    const supabase = createServiceClient();

    const { data: appointment } = await supabase
      .from("appointments")
      .select("id, therapist_id, stripe_checkout_session_id")
      .eq("id", appointmentId)
      .maybeSingle();

    if (!appointment?.stripe_checkout_session_id) return false;

    const { data: therapist } = await supabase
      .from("therapists")
      .select("stripe_connect_account_id")
      .eq("id", appointment.therapist_id)
      .maybeSingle();

    if (!therapist?.stripe_connect_account_id) return false;

    const session = await stripe.checkout.sessions.retrieve(
      appointment.stripe_checkout_session_id as string,
      undefined,
      { stripeAccount: therapist.stripe_connect_account_id }
    );

    return session.payment_status === "paid";
  } catch (err) {
    console.error(`Error verificando con Stripe el pago de la cita ${appointmentId}:`, err);
    return false;
  }
}
