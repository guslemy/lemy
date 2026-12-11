import Stripe from "stripe";

// Cliente de servidor — nunca importar esto desde un componente de cliente.
//
// OJO: antes esto era `export const stripe = new Stripe(...)` instanciado
// al importar el módulo. Eso hace que Next.js truene TODO el build en
// Vercel ("Neither apiKey nor config.authenticator provided") en el paso
// de "Collecting page data" si STRIPE_SECRET_KEY no está disponible en ese
// momento — aunque el webhook nunca se llegue a ejecutar. Con una función
// diferida, el cliente solo se crea cuando de verdad se usa (en tiempo de
// request), no al cargar el módulo durante el build.
let _stripe: Stripe | null = null;
export function getStripe(): Stripe {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error("Falta la variable de entorno STRIPE_SECRET_KEY.");
    }
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return _stripe;
}

// IDs de los objetos de Stripe (Productos/Precios/Cupón) — se crean una vez
// desde el Dashboard de Stripe (no vía API, para no depender de red saliente
// en este entorno) y se pegan aquí como variables de entorno.
export const STRIPE_PRICE_BASE = process.env.STRIPE_PRICE_BASE!;
export const STRIPE_PRICE_PLUS = process.env.STRIPE_PRICE_PLUS!;
export const STRIPE_COUPON_FOUNDER = process.env.STRIPE_COUPON_FOUNDER;
// Cupón de 30% "once" (aplica solo a la siguiente factura, o sea 1 mes en un
// plan mensual) que se le engancha a la suscripción de quien invitó, cuando
// su referido empieza a pagar de verdad — ver programa de referidos en
// dashboard/actions.ts y el webhook de suscripciones.
export const STRIPE_COUPON_REFERRAL = process.env.STRIPE_COUPON_REFERRAL;
// Cupón de 30% "repeating" x 2 meses que se aplica directo en el Checkout del
// NUEVO usuario, cuando llegó por un link de referido (therapists.referred_by
// ya está guardado desde que se creó su cuenta) — ver createSubscriptionCheckout.
export const STRIPE_COUPON_REFERRAL_NEW_USER = process.env.STRIPE_COUPON_REFERRAL_NEW_USER;

export const FOUNDING_MEMBER_LIMIT = 30;
export const TRIAL_DAYS = 15;

// ─────────────────────────────────────────────
// Stripe Connect — pago directo del paciente al terapeuta (Direct charges,
// estilo Uber/Rappi): el PaymentIntent se crea EN la cuenta conectada del
// terapeuta (él es el "merchant of record" ante el SAT, no Lemy), y Lemy
// se queda con una comisión vía application_fee_amount. Gustavo eligió un
// modelo de fijo + porcentaje (como cobra el propio Stripe) — los números
// exactos quedan en variables de entorno para poder ajustarlos sin tocar
// código ni redeploy de más. $5 MXN + 3% confirmado por Gustavo para el
// lanzamiento (2026-08-05).
// ─────────────────────────────────────────────
// (2026-12-11) Bajó a $7 MXN + 0.4 % (antes $5 + 3 %): sumada a la de Stripe (3.6 % + $3)
// al terapeuta se le retienen aprox. $10 + 4 % por cada cargo con tarjeta.
const CONNECT_FEE_FIXED_MXN_CENTS = Number(process.env.STRIPE_CONNECT_FEE_FIXED_MXN_CENTS ?? 700); // $7 MXN
const CONNECT_FEE_PERCENT = Number(process.env.STRIPE_CONNECT_FEE_PERCENT ?? 0.4); // 0.4%

// priceMxn viene de therapists.price_min (numeric MXN, ej. 600.00).
// Devuelve la comisión de Lemy en centavos, para pasarla directo a
// application_fee_amount. Nunca cobra más comisión que el precio total.
//
// `at` (opcional) es la fecha del cobro: los pagos anteriores al cambio de tarifa se
// siguen evaluando con la fórmula vieja ($5 + 3 %), para que la conciliación de
// Insights no marque como error los cobros hechos antes del ajuste.
const FEE_CHANGE_AT = Date.parse("2026-12-11T06:00:00Z"); // 11-dic-2026 00:00 hora de México
export function calculateApplicationFeeCents(priceMxn: number, at?: Date | string | number): number {
  const priceCents = Math.round(priceMxn * 100);
  const legacy = at !== undefined && new Date(at).getTime() < FEE_CHANGE_AT;
  const fixed = legacy ? 500 : CONNECT_FEE_FIXED_MXN_CENTS;
  const percent = legacy ? 3 : CONNECT_FEE_PERCENT;
  const fee = fixed + Math.round((priceCents * percent) / 100);
  return Math.min(fee, priceCents);
}
