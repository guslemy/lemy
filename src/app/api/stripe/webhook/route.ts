import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, STRIPE_COUPON_REFERRAL } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import {
  subscriptionWelcome,
  subscriptionPaymentFailed,
  subscriptionEnded,
  subscriptionEndedPaymentFailed,
  referralBonusGranted,
} from "@/lib/notifications/emailTemplates";
import { uuidFromString } from "@/lib/notifications/ids";
import { GRACE_DAYS } from "@/lib/subscription-grace";

// Fuente de verdad para el estado real de la suscripción: nunca confiamos
// solo en lo que devuelve el Checkout — Stripe puede fallar un cobro, un
// terapeuta puede cancelar desde su portal, etc. Todo eso llega aquí.
export async function POST(req: Request) {
  const signature = req.headers.get("stripe-signature");
  const rawBody = await req.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature!, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err) {
    console.error("Firma de webhook de Stripe inválida:", err);
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  const supabase = createServiceClient();

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.lemy_user_id;
        const plan = session.metadata?.plan ?? null;
        if (userId && session.subscription) {
          const subscription = await stripe.subscriptions.retrieve(String(session.subscription));
          const { data: updated } = await supabase
            .from("therapists")
            .update({
              stripe_billing_subscription_id: subscription.id,
              subscription_status: "active",
              subscription_plan: plan,
              subscription_current_period_end: currentPeriodEndIso(subscription),
            })
            .eq("id", userId)
            .select("display_name")
            .maybeSingle();

          // Con prueba gratis vigente todavía no ha pagado: el bono de referido se
          // da cuando termine la prueba y se haga el primer cobro (ver abajo).
          if (subscription.status !== "trialing") await grantReferralBonusIfNeeded(stripe, supabase, userId);

          // Correo 2 de la secuencia de onboarding: ya pagó de verdad —
          // bienvenida ajustada al plan que eligió (con invitación a upgrade
          // solo si se quedó en Empieza).
          try {
            const email = await emailOf(supabase, userId);
            const { subject, html } = subscriptionWelcome({
              name: updated?.display_name || "ahí",
              plan: plan === "plus" ? "plus" : "base",
            });
            await dispatch({
              supabase,
              type: "subscription_welcome",
              relatedId: userId,
              recipientId: userId,
              email,
              phone: null,
              subject,
              html,
              emailOnly: true,
            });
          } catch (err) {
            console.error("Error mandando correo de bienvenida de suscripción:", err);
          }
        }
        break;
      }

      // Una suscripción creada a mano en el Dashboard de Stripe (ej. cupón
      // de empleado al 100%, ver [[project_lemy_reviews_and_stripe_gating]])
      // nunca pasa por Checkout, así que "checkout.session.completed" nunca
      // dispara para ella — sin este caso, Supabase se queda sin enterarse
      // de que existe. Requiere que quien la cree a mano le ponga
      // metadata.lemy_user_id (y metadata.plan, "base" o "plus") a la
      // suscripción; sin eso no hay forma de saber a qué fila de
      // `therapists` corresponde.
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const userId = subscription.metadata?.lemy_user_id;
        const plan = subscription.metadata?.plan ?? null;
        if (
          userId &&
          event.type === "customer.subscription.updated" &&
          subscription.status === "active" &&
          (event.data.previous_attributes as { status?: string } | undefined)?.status === "trialing"
        ) {
          await grantReferralBonusIfNeeded(stripe, supabase, userId);
        }
        if (userId) {
          await supabase
            .from("therapists")
            .update({
              stripe_billing_subscription_id: subscription.id,
              subscription_status: mapStripeStatus(subscription.status),
              subscription_current_period_end: currentPeriodEndIso(subscription),
              // Cancelación programada (al final del periodo): fecha de corte,
              // o null si no hay / ya terminó / se reanudó.
              subscription_cancel_at:
                subscription.cancel_at && subscription.status !== "canceled"
                  ? new Date(subscription.cancel_at * 1000).toISOString()
                  : null,
              ...(plan ? { subscription_plan: plan } : {}),
            })
            .eq("id", userId);
          await markFirstPaidIfNeeded(stripe, supabase, userId, subscription);
          // Desde cuándo está en pago atrasado (para la gracia de 4 días en la
          // visibilidad del perfil, ver migración 0054). Solo se fija la primera
          // vez; se limpia al salir de past_due.
          if (mapStripeStatus(subscription.status) === "past_due") {
            await supabase
              .from("therapists")
              .update({ subscription_past_due_since: new Date().toISOString() })
              .eq("id", userId)
              .is("subscription_past_due_since", null);
          } else {
            await supabase.from("therapists").update({ subscription_past_due_since: null }).eq("id", userId);
          }

          // La suscripción terminó: se avisa con calidez qué pasó con el perfil.
          // - motivo "payment_failed": se agotaron los reintentos de cobro.
          // - cualquier otro: terminó en la fecha de corte que la persona pidió.
          // Si la cuenta fue desactivada por el admin, ese flujo ya mandó su propio
          // aviso, así que aquí no se duplica.
          if (event.type === "customer.subscription.deleted") {
            try {
              const { data: prof } = await supabase
                .from("profiles")
                .select("deactivated_at")
                .eq("id", userId)
                .maybeSingle();
              if (!prof?.deactivated_at) {
                const { data: th } = await supabase
                  .from("therapists")
                  .select("display_name")
                  .eq("id", userId)
                  .maybeSingle();
                const failed = subscription.cancellation_details?.reason === "payment_failed";
                const name = (th?.display_name as string | undefined) || "ahí";
                const { subject, html } = failed ? subscriptionEndedPaymentFailed({ name }) : subscriptionEnded({ name });
                await dispatch({
                  supabase,
                  type: failed ? "subscription_ended_payment_failed" : "subscription_ended",
                  relatedId: uuidFromString(event.id),
                  recipientId: userId,
                  email: await emailOf(supabase, userId),
                  phone: null,
                  subject,
                  html,
                  emailOnly: true,
                });
              }
            } catch (err) {
              console.error("Error mandando el aviso de suscripción terminada:", err);
            }
          }
        }
        break;
      }

      // Antes un cobro fallido solo se reflejaba como subscription_status
      // pasando a "past_due" en la fila de therapists (via
      // customer.subscription.updated, abajo) — nadie se enteraba hasta
      // que su perfil dejaba de ser visible. A petición de Gustavo
      // (2026-09-27): avisar en el momento. relatedId = invoice.id: Stripe
      // reutiliza el mismo id en reintentos de la misma factura, así que
      // esto manda un solo correo por factura fallida, no uno por cada
      // reintento.
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        // Desde la API "Basil" (2025-03-31, ver nota en currentPeriodEndIso
        // más abajo) invoice.subscription ya no existe — se movió a
        // parent.subscription_details.subscription.
        const invoiceSubscription = invoice.parent?.subscription_details?.subscription;
        const subscriptionId = invoiceSubscription ? String(invoiceSubscription) : null;
        if (subscriptionId) {
          const subscription = await stripe.subscriptions.retrieve(subscriptionId);
          const userId = subscription.metadata?.lemy_user_id;
          if (userId) {
            const { data: therapist } = await supabase
              .from("therapists")
              .select("display_name")
              .eq("id", userId)
              .maybeSingle();
            const email = await emailOf(supabase, userId);
            const { subject, html } = subscriptionPaymentFailed({
              name: therapist?.display_name || "ahí",
              graceDays: GRACE_DAYS,
              nextAttemptLabel: invoice.next_payment_attempt
                ? new Date(invoice.next_payment_attempt * 1000).toLocaleDateString("es-MX", {
                    day: "numeric",
                    month: "long",
                  })
                : null,
            });
            await dispatch({
              supabase,
              type: "subscription_payment_failed",
              // uuid estable derivado del id de la factura (related_id es uuid;
              // con "in_…" crudo el registro de envíos fallaba y se mandaba un
              // correo por cada reintento).
              relatedId: uuidFromString(invoice.id as string),
              recipientId: userId,
              email,
              phone: null,
              subject,
              html,
              emailOnly: true,
            });
          }
        }
        break;
      }

      default:
        break;
    }
  } catch (err) {
    console.error("Error procesando webhook de Stripe:", err);
    return NextResponse.json({ error: "handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

// Desde la API "Basil" de Stripe (2025-03-31), current_period_end ya no
// vive en la suscripción — se movió a cada subscription item. Lo leemos de
// ahí para poder mandar el recordatorio de renovación con la fecha correcta.
function currentPeriodEndIso(subscription: Stripe.Subscription): string | null {
  const item = subscription.items.data[0];
  const unixSeconds = item?.current_period_end;
  return unixSeconds ? new Date(unixSeconds * 1000).toISOString() : null;
}

// Si quien acaba de activar su suscripción llegó por un link de referido
// (therapists.referred_by) y todavía no le hemos dado el bono a quien lo
// invitó, le engancha el cupón de 30% (una sola factura) a la suscripción
// del referente. Solo se dispara una vez por referido — referral_bonus_granted
// evita que se repita si cancela y se vuelve a suscribir después.
async function grantReferralBonusIfNeeded(
  stripe: Stripe,
  supabase: ReturnType<typeof createServiceClient>,
  referredUserId: string
) {
  if (!STRIPE_COUPON_REFERRAL) return;

  const { data: referred } = await supabase
    .from("therapists")
    .select("referred_by, referral_bonus_granted")
    .eq("id", referredUserId)
    .maybeSingle();

  if (!referred?.referred_by || referred.referral_bonus_granted) return;

  const { data: referrer } = await supabase
    .from("therapists")
    .select("stripe_billing_subscription_id")
    .eq("id", referred.referred_by)
    .maybeSingle();

  if (!referrer?.stripe_billing_subscription_id) return;

  await stripe.subscriptions.update(referrer.stripe_billing_subscription_id, {
    discounts: [{ coupon: STRIPE_COUPON_REFERRAL }],
  });

  await supabase
    .from("therapists")
    .update({ referral_bonus_granted: true })
    .eq("id", referredUserId);

  // Antes el cupón se aplicaba en silencio — quien refirió solo lo notaba
  // (o no) al ver su siguiente factura. A petición de Gustavo (2026-09-27).
  try {
    const [{ data: referrerRow }, { data: referredRow }, referrerEmail] = await Promise.all([
      supabase.from("therapists").select("display_name").eq("id", referred.referred_by).maybeSingle(),
      supabase.from("therapists").select("display_name").eq("id", referredUserId).maybeSingle(),
      emailOf(supabase, referred.referred_by),
    ]);
    const { subject, html } = referralBonusGranted({
      name: referrerRow?.display_name || "ahí",
      referredName: referredRow?.display_name || "Alguien que invitaste",
    });
    await dispatch({
      supabase,
      type: "referral_bonus_granted",
      relatedId: referredUserId,
      recipientId: referred.referred_by,
      email: referrerEmail,
      phone: null,
      subject,
      html,
      emailOnly: true,
    });
  } catch (err) {
    console.error("Error mandando correo de bono de referido:", err);
  }
}

function mapStripeStatus(status: Stripe.Subscription.Status): string {
  switch (status) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
      return "past_due";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    default:
      return "inactive";
  }
}


// Primer cobro EXACTO (para el embudo): la primera vez que la suscripción queda "activa" con una factura
// pagada de monto mayor a cero, se guarda la fecha real de pago de Stripe. Las pruebas gratis y los
// descuentos del 100% (monto 0) no cuentan. Nunca lanza: medir no debe romper el cobro.
async function markFirstPaidIfNeeded(
  stripe: Stripe,
  supabase: ReturnType<typeof createServiceClient>,
  userId: string,
  subscription: Stripe.Subscription
) {
  try {
    if (subscription.status !== "active") return;
    const { data: row } = await supabase.from("therapists").select("first_paid_at").eq("id", userId).maybeSingle();
    if (!row || row.first_paid_at) return;
    const latest = subscription.latest_invoice;
    if (!latest) return;
    const invoice = typeof latest === "string" ? await stripe.invoices.retrieve(latest) : latest;
    if (invoice.status !== "paid" || !(invoice.amount_paid > 0)) return;
    const paidAt = invoice.status_transitions?.paid_at;
    await supabase
      .from("therapists")
      .update({ first_paid_at: new Date((paidAt ?? Math.floor(Date.now() / 1000)) * 1000).toISOString() })
      .eq("id", userId)
      .is("first_paid_at", null);
  } catch (err) {
    console.error("No se pudo registrar el primer cobro:", err);
  }
}
