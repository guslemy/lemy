import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { confirmAppointmentAndCreateEvent } from "@/lib/appointment-confirm";
import { recordCardPayment, markPayoutPaid, markPayoutFailed, markChargeRefunded } from "@/lib/card-payments";
import { prepareLatePayment, refundLatePayment } from "@/lib/late-payment";

// Endpoint APARTE del webhook normal (api/stripe/webhook) porque los
// eventos que ocurren DENTRO de una cuenta conectada (Direct charges de
// Stripe Connect: el pago de cada cita) solo llegan si este endpoint está
// registrado en Stripe como "Connect webhook" (Dashboard → Developers →
// Webhooks → "Listen to events on Connected accounts"), con su PROPIO
// signing secret (STRIPE_CONNECT_WEBHOOK_SECRET, distinto de
// STRIPE_WEBHOOK_SECRET). Si solo se registra como webhook normal, estos
// eventos nunca llegan y ninguna cita se marcaría como pagada.
export async function POST(req: Request) {
  const signature = req.headers.get("stripe-signature");
  const rawBody = await req.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      signature!,
      process.env.STRIPE_CONNECT_WEBHOOK_SECRET!
    );
  } catch (err) {
    console.error("Firma de webhook de Stripe Connect inválida:", err);
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  const supabase = createServiceClient();

  try {
    switch (event.type) {
      // El terapeuta terminó (o actualizó) su onboarding de Connect —
      // reflejamos si ya puede recibir cobros de verdad.
      case "account.updated": {
        const account = event.data.object as Stripe.Account;
        await supabase
          .from("therapists")
          .update({
            stripe_connect_charges_enabled: Boolean(account.charges_enabled),
            stripe_connect_details_submitted: Boolean(account.details_submitted),
          })
          .eq("stripe_connect_account_id", account.id);
        break;
      }

      // El paciente pagó su cita (Direct charge en la cuenta del
      // terapeuta). A petición de Gustavo (2026-09-21): un pago con tarjeta
      // YA ES la confirmación — no se le pide al terapeuta ningún clic
      // aparte. Se marca payment_status "paid" y de inmediato se corre la
      // misma lógica que antes solo se disparaba con el clic manual
      // (crear el evento real de Google Calendar o la sala de respaldo, y
      // avisarle a ambos con "cita confirmada" en vez de "nueva solicitud").
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.metadata?.lemy_kind !== "appointment_payment") break;
        const appointmentId = session.metadata?.appointment_id;
        if (!appointmentId) break;

        // Pago tardío: el barrido ya había cancelado la cita por falta de pago. Si el
        // horario sigue libre se reactiva; si no, se reembolsa completo (ver late-payment.ts).
        const late = await prepareLatePayment(appointmentId);

        await supabase.from("appointments").update({ payment_status: "paid" }).eq("id", appointmentId);
        if (late !== "conflict") await confirmAppointmentAndCreateEvent(appointmentId);
        // Registra el cobro (desglose, fecha estimada de depósito) y manda el
        // recibo al paciente y el aviso al terapeuta. Nunca lanza: si algo
        // falla ahí, la cita ya quedó pagada y confirmada.
        await recordCardPayment({ appointmentId, session, connectedAccountId: event.account });
        if (late === "conflict") await refundLatePayment({ appointmentId, session, connectedAccountId: event.account });
        break;
      }

      // Stripe depositó el dinero en el banco del terapeuta (o no pudo).
      // Estos eventos llegan por este mismo endpoint de Connect, siempre que
      // estén marcados en el Dashboard de Stripe (payout.paid y payout.failed).
      case "payout.paid": {
        if (event.account) await markPayoutPaid(event.data.object as Stripe.Payout, event.account);
        break;
      }
      // Reembolso (total o parcial) de un pago de cita.
      case "charge.refunded": {
        await markChargeRefunded(event.data.object as Stripe.Charge);
        break;
      }
      case "payout.failed": {
        if (event.account) await markPayoutFailed(event.data.object as Stripe.Payout, event.account);
        break;
      }

      default:
        break;
    }
  } catch (err) {
    console.error("Error procesando webhook de Stripe Connect:", err);
    return NextResponse.json({ error: "handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
