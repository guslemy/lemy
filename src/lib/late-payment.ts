import type Stripe from "stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";

// Pago que llega DESPUÉS de que Lemy ya liberó el horario por "no se completó el
// pago en 20 minutos" (caso real, 14-dic-2026: la paciente abandonó el pago, el barrido
// canceló la cita, y 30 minutos después terminó de pagar en la misma pantalla de Stripe;
// se le cobró pero la cita seguía cancelada).
//
// Lo que se hace ahora cuando el cobro llega con la cita cancelada por el sistema:
//   - si el horario sigue libre y es a futuro → se reactiva la cita (queda lista para
//     confirmarse con el flujo normal de pago con tarjeta);
//   - si alguien más ya tomó ese horario (o ya pasó) → reembolso completo automático
//     (incluida la comisión de Lemy), para que nunca quede un cobro sin cita.
// Además, el barrido ahora vence la sesión de pago al liberar el horario (ver
// expireCheckoutSession en appointment-checkout.ts), así que esto es la red de seguridad.

const ACTIVE = ["pending_payment", "pending_patient_acceptance", "confirmed"];

export type LatePaymentState = "normal" | "revived" | "conflict";

export async function prepareLatePayment(appointmentId: string): Promise<LatePaymentState> {
  const supabase = createServiceClient();
  const { data: a } = await supabase
    .from("appointments")
    .select("id, therapist_id, scheduled_at, duration_min, status")
    .eq("id", appointmentId)
    .maybeSingle();
  if (!a || a.status !== "cancelled") return "normal";

  const start = new Date(a.scheduled_at as string).getTime();
  const durMs = Number(a.duration_min ?? 60) * 60 * 1000;
  if (start <= Date.now()) return "conflict";

  // ¿Alguien más ocupa ese horario? (cualquier cita activa que se traslape)
  const { data: others } = await supabase
    .from("appointments")
    .select("id")
    .eq("therapist_id", a.therapist_id as string)
    .in("status", ACTIVE)
    .neq("id", appointmentId)
    .gt("scheduled_at", new Date(start - durMs).toISOString())
    .lt("scheduled_at", new Date(start + durMs).toISOString())
    .limit(1);
  if (others?.length) return "conflict";

  const { data: revived } = await supabase
    .from("appointments")
    .update({ status: "pending_payment", cancelled_by: null, cancellation_reason: null, cancelled_at: null })
    .eq("id", appointmentId)
    .eq("status", "cancelled")
    .select("id");
  if (!revived?.length) return "conflict";
  console.error(`Pago tardío en la cita ${appointmentId}: se reactivó porque el horario seguía libre.`);
  return "revived";
}

// Reembolso completo (con la comisión de Lemy) de un pago que no se pudo conservar.
export async function refundLatePayment(params: { appointmentId: string; session: Stripe.Checkout.Session; connectedAccountId?: string }) {
  try {
    const pi = typeof params.session.payment_intent === "string" ? params.session.payment_intent : params.session.payment_intent?.id;
    if (!pi || !params.connectedAccountId) return;
    await getStripe().refunds.create(
      {
        payment_intent: pi,
        refund_application_fee: true,
        reason: "requested_by_customer",
        metadata: { lemy_kind: "late_payment_refund", appointment_id: params.appointmentId },
      },
      { stripeAccount: params.connectedAccountId, idempotencyKey: `lemy-late-refund-${params.appointmentId}` }
    );
    console.error(`Pago tardío en la cita ${params.appointmentId}: horario ocupado, se reembolsó completo.`);
  } catch (err) {
    console.error(`[pago-tardio] No se pudo reembolsar la cita ${params.appointmentId}; reembolsar a mano:`, err);
  }
}
