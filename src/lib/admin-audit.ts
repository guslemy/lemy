import { createServiceClient } from "@/lib/supabase/service";
import { emailOf } from "@/lib/notifications/engine";

// Bitácora de acciones del admin (tabla admin_audit_log, migración 0056).
// Nunca lanza: si falla, la acción del admin ya se hizo y solo queda un aviso
// en los registros de Vercel.
export type AdminAction =
  | "deactivate_user"
  | "reactivate_user"
  | "cancel_subscription"
  | "verification_approved"
  | "verification_rejected"
  | "verification_reset"
  | "send_password_reset"
  | "export_records"
  | "finance_save"
  | "finance_delete"
  | "recover_appointment"
  | "credit_assign"
  | "credit_cancel"
  | "convert_to_patient";

export const ADMIN_ACTION_LABEL: Record<string, string> = {
  deactivate_user: "Archivó la cuenta (desactivar)",
  reactivate_user: "Reactivó la cuenta",
  cancel_subscription: "Canceló la suscripción (al final del periodo)",
  verification_approved: "Aprobó la verificación",
  verification_rejected: "Rechazó la verificación",
  verification_reset: "Quitó la verificación",
  send_password_reset: "Envió un enlace para restablecer la contraseña",
  export_records: "Exportó los expedientes de un terapeuta",
  finance_save: "Guardó un registro en Finanzas",
  finance_delete: "Eliminó un registro en Finanzas",
  recover_appointment: "Recuperó una cita (evento de Google y avisos de confirmación)",
  credit_assign: "Asignó un crédito Lemy a un terapeuta",
  credit_cancel: "Canceló un crédito Lemy",
  convert_to_patient: "Convirtió una cuenta de terapeuta sin perfil en paciente",
};

export async function logAdminAction(params: {
  actorId: string;
  action: AdminAction;
  targetId: string | null;
  details?: Record<string, unknown>;
}) {
  try {
    const service = createServiceClient();
    const [actorEmail, targetEmail] = await Promise.all([
      emailOf(service, params.actorId),
      params.targetId ? emailOf(service, params.targetId) : Promise.resolve(null),
    ]);
    const { error } = await service.from("admin_audit_log").insert({
      actor_id: params.actorId,
      actor_email: actorEmail,
      action: params.action,
      target_id: params.targetId,
      target_email: targetEmail,
      details: params.details ?? {},
    });
    if (error) console.error("Error guardando la bitácora del admin:", error.message);
  } catch (err) {
    console.error("Error guardando la bitácora del admin:", err);
  }
}
