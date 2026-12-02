import { getStripe } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { cancelAppointmentAsParticipant } from "@/lib/appointments";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { whenLabelFor } from "@/lib/notifications/instant";
import { appointmentCancelledTherapistArchived } from "@/lib/notifications/emailTemplates";

// Cuando Lemy archiva (desactiva) a un terapeuta, sus citas futuras ya no se
// pueden atender: se cancelan, se reembolsa por completo lo pagado con tarjeta
// (sin importar la política de cancelación del terapeuta: aquí la cancelación
// la hace Lemy, no el paciente) y se avisa con calidez a cada paciente.
// Nunca lanza: devuelve conteos para mostrarlos en el admin.
export type ArchiveAppointmentsResult = { cancelled: number; refunded: number; refundFailed: number };

export async function cancelFutureAppointmentsForArchivedTherapist(
  therapistId: string
): Promise<ArchiveAppointmentsResult> {
  const result: ArchiveAppointmentsResult = { cancelled: 0, refunded: 0, refundFailed: 0 };
  try {
    const supabase = createServiceClient();

    const { data: therapist } = await supabase
      .from("therapists")
      .select("display_name, stripe_connect_account_id")
      .eq("id", therapistId)
      .maybeSingle();
    const therapistName = (therapist?.display_name as string | undefined) ?? "tu terapeuta";
    const connectAccount = therapist?.stripe_connect_account_id as string | null | undefined;

    const { data: upcoming } = await supabase
      .from("appointments")
      .select("id, patient_id, scheduled_at")
      .eq("therapist_id", therapistId)
      .not("status", "in", "(cancelled,completed)")
      .gt("scheduled_at", new Date().toISOString());

    for (const appt of upcoming ?? []) {
      const appointmentId = appt.id as string;
      try {
        const cancel = await cancelAppointmentAsParticipant(
          supabase,
          therapistId,
          appointmentId,
          "therapist",
          "cuenta_archivada"
        );
        if (!cancel.ok) continue;
        result.cancelled += 1;

        // Reembolso completo (y comisión de Lemy) si pagó con tarjeta.
        let refunded = false;
        const { data: payment } = await supabase
          .from("card_payments")
          .select("stripe_payment_intent_id, status, refunded_cents, paid_at")
          .eq("appointment_id", appointmentId)
          .maybeSingle();
        const alreadyRefunded =
          payment && (payment.status === "refunded" || ((payment.refunded_cents as number | null) ?? 0) > 0);
        if (payment?.stripe_payment_intent_id && payment.paid_at && !alreadyRefunded) {
          if (!connectAccount) {
            result.refundFailed += 1;
          } else {
            try {
              await getStripe().refunds.create(
                {
                  payment_intent: payment.stripe_payment_intent_id as string,
                  refund_application_fee: true,
                  reason: "requested_by_customer",
                  metadata: { lemy_kind: "refund_on_therapist_archived", appointment_id: appointmentId },
                },
                { stripeAccount: connectAccount, idempotencyKey: `lemy-archive-refund-${appointmentId}` }
              );
              refunded = true;
              result.refunded += 1;
            } catch (err) {
              console.error(`Error reembolsando la cita ${appointmentId} al archivar a ${therapistId}:`, err);
              result.refundFailed += 1;
            }
          }
        } else if (alreadyRefunded) {
          refunded = true;
        }

        // Aviso cálido al paciente.
        const patientId = appt.patient_id as string;
        const [{ data: patientProfile }, email] = await Promise.all([
          supabase.from("profiles").select("full_name").eq("id", patientId).maybeSingle(),
          emailOf(supabase, patientId),
        ]);
        const { subject, html } = appointmentCancelledTherapistArchived({
          patientName: (patientProfile?.full_name as string | undefined) ?? "",
          therapistName,
          whenLabel: whenLabelFor(appt.scheduled_at as string),
          refunded,
          paidByCard: Boolean(payment?.stripe_payment_intent_id && payment.paid_at),
        });
        await dispatch({
          supabase,
          type: "appointment_cancelled_therapist_archived",
          relatedId: appointmentId,
          recipientId: patientId,
          email,
          phone: null,
          subject,
          html,
          emailOnly: true,
        });
      } catch (err) {
        console.error(`Error cancelando la cita ${appointmentId} del terapeuta archivado ${therapistId}:`, err);
      }
    }
  } catch (err) {
    console.error(`Error cancelando citas futuras del terapeuta archivado ${therapistId}:`, err);
  }
  return result;
}
