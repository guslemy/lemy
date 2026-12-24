"use server";

import { isCancelReason } from "@/lib/cancel-reasons";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import {
  getStripe,
  STRIPE_PRICE_BASE,
  STRIPE_PRICE_PLUS,
  STRIPE_COUPON_FOUNDER,
  STRIPE_COUPON_REFERRAL_NEW_USER,
} from "@/lib/stripe";
import { scheduleCancelAtPeriodEnd, resumeSubscription } from "@/lib/subscription-control";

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

async function siteUrl() {
  const h = await headers();
  const host = h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx";
}

// Crea (o reutiliza) el Customer de Stripe del terapeuta y arranca una
// Checkout Session real en modo suscripción. Si es de los primeros 30
// fundadores, aplica el cupón de 30% x 3 meses automáticamente.
export async function createSubscriptionCheckout(formData: FormData) {
  const stripe = getStripe();
  const { supabase, user } = await requireTherapist();
  const plan = String(formData.get("plan") || "base") === "plus" ? "plus" : "base";
  const fromWizard = formData.get("return_to") === "bienvenida";
  const priceId = plan === "plus" ? STRIPE_PRICE_PLUS : STRIPE_PRICE_BASE;

  const { data: therapist } = await supabase
    .from("therapists")
    .select("stripe_billing_customer_id, is_founding_member, display_name, referred_by, trial_ends_at")
    .eq("id", user.id)
    .maybeSingle();

  let customerId = therapist?.stripe_billing_customer_id ?? null;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email ?? undefined,
      name: therapist?.display_name ?? undefined,
      metadata: { lemy_user_id: user.id },
    });
    customerId = customer.id;
    await supabase
      .from("therapists")
      .update({ stripe_billing_customer_id: customerId })
      .eq("id", user.id);
  }

  const base = await siteUrl();

  // Stripe Checkout solo permite un descuento a la vez. Prioridad: cupón de
  // fundador (30% x3 meses + precio bloqueado 1 año) por encima del de
  // referido nuevo (30% x2 meses) — en la práctica casi no se cruzan, pero
  // si alguien es ambas cosas, se queda con el beneficio mayor.
  const discounts = therapist?.is_founding_member && STRIPE_COUPON_FOUNDER
    ? [{ coupon: STRIPE_COUPON_FOUNDER }]
    : therapist?.referred_by && STRIPE_COUPON_REFERRAL_NEW_USER
      ? [{ coupon: STRIPE_COUPON_REFERRAL_NEW_USER }]
      : undefined;

  // Quien se suscribe durante su prueba gratis no la pierde: se registra la
  // tarjeta ahora, pero Stripe no cobra hasta que termine la prueba. Stripe exige
  // que trial_end quede al menos 48 h en el futuro; con menos tiempo se cobra ya.
  const trialEndMs = therapist?.trial_ends_at ? new Date(therapist.trial_ends_at as string).getTime() : 0;
  // Stripe exige que trial_end quede al menos 48 h adelante. Si la prueba sigue activa pero
  // le quedan menos de ~49 h, se extiende hasta ahora+49 h (nunca se cobra antes de tiempo).
  const trialEnd = trialEndMs > Date.now() ? Math.floor(Math.max(trialEndMs, Date.now() + 49 * 3600 * 1000) / 1000) : null;

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    discounts,
    // Desde el asistente de bienvenida se regresa ahí, no al panel.
    success_url: fromWizard ? `${base}/bienvenida` : `${base}/dashboard?tab=suscripcion&sus_ok=1`,
    cancel_url: fromWizard ? `${base}/bienvenida` : `${base}/dashboard?tab=suscripcion&sus_cancelado=1`,
    metadata: { lemy_user_id: user.id, plan },
    subscription_data: { metadata: { lemy_user_id: user.id, plan }, ...(trialEnd ? { trial_end: trialEnd } : {}) },
  });

  if (!session.url) redirect("/dashboard?tab=suscripcion&sus_error=1");
  redirect(session.url);
}

// El terapeuta cancela su propia suscripción desde Lemy: queda activa hasta el
// final del periodo ya pagado y no se le vuelve a cobrar. No pierde el acceso a
// su cuenta ni a sus datos. (2026-11-26)
export async function cancelMySubscription(formData: FormData) {
  const { user } = await requireTherapist();
  // Encuesta de salida: una sola pregunta y OPCIONAL; nunca bloquea la baja.
  const rawReason = String(formData.get("reason") || "").trim().slice(0, 60);
  const reason = isCancelReason(rawReason) ? rawReason : "";
  const comment = reason === "otro" ? String(formData.get("comment") || "").trim().slice(0, 1000) : "";
  const res = await scheduleCancelAtPeriodEnd(user.id);
  if (res.ok && reason) {
    // Mejor esfuerzo: guardar el motivo nunca debe impedir la baja.
    try {
      await createServiceClient()
        .from("subscription_cancel_feedback")
        .insert({ therapist_id: user.id, reason, comment: comment || null });
    } catch (err) {
      console.error("Error guardando el motivo de cancelación:", err);
    }
  }
  if (!res.ok) redirect(`/dashboard?tab=suscripcion&sus_error=${res.error === "sin_suscripcion" ? "sin_suscripcion" : "1"}`);
  redirect("/dashboard?tab=suscripcion&sus_ok=baja");
}

// Cambio de plan dentro de Lemy (Empieza <-> Gestiona) sin pasar por el portal de Stripe.
// Se actualiza el precio de la suscripción y su metadata.plan (de ahí el webhook deriva
// el plan); la diferencia se prorratea en la siguiente factura.
export async function changeMyPlan(formData: FormData) {
  const { user } = await requireTherapist();
  const plan = String(formData.get("plan") || "") === "plus" ? "plus" : "base";
  const service = createServiceClient();
  const { data: t } = await service
    .from("therapists")
    .select("stripe_billing_subscription_id, subscription_plan")
    .eq("id", user.id)
    .maybeSingle();
  const subscriptionId = t?.stripe_billing_subscription_id as string | null | undefined;
  if (!subscriptionId) redirect("/dashboard?tab=suscripcion&sus_error=sin_suscripcion");
  if (t?.subscription_plan === plan) redirect("/dashboard?tab=suscripcion");
  try {
    const stripe = getStripe();
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    const item = sub.items.data[0];
    await stripe.subscriptions.update(subscriptionId, {
      items: [{ id: item.id, price: plan === "plus" ? STRIPE_PRICE_PLUS : STRIPE_PRICE_BASE }],
      metadata: { ...sub.metadata, plan },
      proration_behavior: "create_prorations",
    });
    await service.from("therapists").update({ subscription_plan: plan }).eq("id", user.id);
  } catch (err) {
    console.error("Error cambiando de plan:", err);
    redirect("/dashboard?tab=suscripcion&sus_error=1");
  }
  redirect("/dashboard?tab=suscripcion&sus_ok=plan");
}

// Deshace la cancelación programada antes de la fecha de corte.
export async function resumeMySubscription() {
  const { user } = await requireTherapist();
  const res = await resumeSubscription(user.id);
  if (!res.ok) redirect("/dashboard?tab=suscripcion&sus_error=1");
  redirect("/dashboard?tab=suscripcion&sus_ok=reanudada");
}

// Manda al terapeuta al Billing Portal de Stripe (hospedado por ellos) para
// que pueda cambiar de plan, actualizar su tarjeta, ver facturas o darse de
// baja por su cuenta — antes no existía ninguna forma de cancelar dentro de
// Lemy. Necesita que ya exista un Customer de Stripe (o sea, que alguna vez
// haya iniciado una suscripción); si nunca lo ha hecho, no hay nada que
// gestionar todavía.
//
// OJO para Gustavo: en modo Live, el Billing Portal necesita configurarse
// una vez desde Stripe (Settings → Billing → Customer portal → Activate)
// antes de que este botón funcione — si no, Stripe regresa un error.
export async function openBillingPortal() {
  const stripe = getStripe();
  const { supabase, user } = await requireTherapist();

  const { data: therapist } = await supabase
    .from("therapists")
    .select("stripe_billing_customer_id")
    .eq("id", user.id)
    .maybeSingle();

  if (!therapist?.stripe_billing_customer_id) {
    redirect("/dashboard?tab=suscripcion&sus_error=sin_suscripcion");
  }

  const base = await siteUrl();
  const session = await stripe.billingPortal.sessions.create({
    customer: therapist.stripe_billing_customer_id,
    return_url: `${base}/dashboard?tab=suscripcion`,
  });

  redirect(session.url);
}
