"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import { scheduleCancelAtPeriodEnd } from "@/lib/subscription-control";
import { cancelFutureAppointmentsForArchivedTherapist } from "@/lib/archive-therapist";
import { logAdminAction } from "@/lib/admin-audit";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { getResendClient, isResendConfigured, NOTIFICATIONS_FROM_EMAIL, NOTIFICATIONS_REPLY_TO } from "@/lib/resend";
import { verificationRejected, verificationApproved, accountDeactivated, accountReactivated, passwordResetByAdmin } from "@/lib/notifications/emailTemplates";

async function requireAdmin() {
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
  if (profile?.role !== "admin") redirect("/dashboard");

  return { user };
}

// Desactivación reversible (a diferencia del reset masivo de prueba, que sí
// borra todo de verdad) — la cuenta deja de poder entrar (ver auth/callback
// y email-auth-form) pero sus datos siguen intactos por si se reactiva.
export async function deactivateUser(formData: FormData) {
  const { user } = await requireAdmin();
  const targetId = String(formData.get("user_id") || "");
  if (!targetId) redirect("/dashboard/admin?tab=usuarios&error=1");
  if (targetId === user.id) redirect("/dashboard/admin?tab=usuarios&error=self");

  const serviceClient = createServiceClient();
  await serviceClient
    .from("profiles")
    .update({ deactivated_at: new Date().toISOString() })
    .eq("id", targetId);

  // (2026-11-26) Si es un terapeuta con suscripción, también se cancela en
  // Stripe (de inmediato, sin reembolso) y su perfil deja de ser público; antes
  // solo se bloqueaba el acceso y Stripe seguía cobrándole cada mes. No toca
  // Stripe Connect (lo que cobra a sus pacientes). Reactivar la cuenta NO
  // reactiva la suscripción: tendría que contratar el plan de nuevo.
  let stripeResult: "none" | "canceled" | "failed" = "none";
  const { data: therapist } = await serviceClient
    .from("therapists")
    .select("stripe_billing_subscription_id")
    .eq("id", targetId)
    .maybeSingle();
  const subscriptionId = therapist?.stripe_billing_subscription_id as string | null | undefined;
  if (therapist) {
    await serviceClient.from("therapists").update({ is_published: false }).eq("id", targetId);
  }
  if (subscriptionId) {
    try {
      await getStripe().subscriptions.cancel(subscriptionId);
      await serviceClient.from("therapists").update({ subscription_status: "canceled" }).eq("id", targetId);
      stripeResult = "canceled";
    } catch (err) {
      // Si ya estaba cancelada en Stripe, no es un problema.
      const code = (err as { code?: string; statusCode?: number })?.code;
      const status = (err as { statusCode?: number })?.statusCode;
      if (code === "resource_missing" || status === 404) {
        stripeResult = "canceled";
      } else {
        console.error(`Error cancelando la suscripción ${subscriptionId} al desactivar ${targetId}:`, err);
        stripeResult = "failed";
      }
    }
  }

  // Aviso por correo a la persona (siempre, sea terapeuta o paciente). Mejor
  // esfuerzo: si falla, la desactivación ya quedó hecha. relatedId aleatorio para
  // que se avise cada vez que se desactive (el registro de envíos evita repetir
  // por tipo + id).
  try {
    const { data: target } = await serviceClient.from("profiles").select("role, full_name").eq("id", targetId).maybeSingle();
    const { data: t } = await serviceClient.from("therapists").select("display_name").eq("id", targetId).maybeSingle();
    const email = await emailOf(serviceClient, targetId);
    const { subject, html } = accountDeactivated({
      name: (t?.display_name as string | undefined) ?? (target?.full_name as string | undefined) ?? "",
      isTherapist: target?.role === "therapist",
    });
    await dispatch({
      supabase: serviceClient,
      type: "account_deactivated",
      relatedId: randomUUID(),
      recipientId: targetId,
      email,
      phone: null,
      subject,
      html,
      emailOnly: true,
    });
  } catch (err) {
    console.error(`Error mandando el aviso de desactivación a ${targetId}:`, err);
  }

  // Si es terapeuta: se cancelan sus citas futuras, se reembolsa lo pagado con
  // tarjeta y se avisa a cada paciente (ver lib/archive-therapist.ts).
  let citasParam = "";
  if (therapist) {
    const r = await cancelFutureAppointmentsForArchivedTherapist(targetId);
    citasParam = `&citas=${r.cancelled}&reembolsos=${r.refunded}&reembolsos_fallidos=${r.refundFailed}`;
  }

  await logAdminAction({
    actorId: user.id,
    action: "deactivate_user",
    targetId,
    details: { stripe: stripeResult, params: citasParam.replace(/^&/, "") },
  });

  revalidatePath("/dashboard/admin");
  if (stripeResult === "failed") redirect(`/dashboard/admin?tab=usuarios&error=stripe${citasParam}`);
  redirect(`/dashboard/admin?tab=usuarios&desactivado=${stripeResult === "canceled" ? "2" : "1"}${citasParam}`);
}

// Cancela SOLO la suscripción de un terapeuta, al final del periodo ya pagado.
// Conserva el acceso a su cuenta (puede volver a suscribirse). Le avisa por correo.
export async function cancelUserSubscription(formData: FormData) {
  const { user } = await requireAdmin();
  const targetId = String(formData.get("user_id") || "");
  if (!targetId) redirect("/dashboard/admin?tab=usuarios&error=1");

  const res = await scheduleCancelAtPeriodEnd(targetId);
  revalidatePath("/dashboard/admin");
  if (!res.ok) redirect(`/dashboard/admin?tab=usuarios&error=${res.error === "stripe" ? "stripecancel" : "sinsub"}`);
  await logAdminAction({ actorId: user.id, action: "cancel_subscription", targetId, details: { endLabel: res.endLabel } });
  redirect("/dashboard/admin?tab=usuarios&desactivado=3");
}

export async function reactivateUser(formData: FormData) {
  const { user } = await requireAdmin();
  const targetId = String(formData.get("user_id") || "");
  if (!targetId) redirect("/dashboard/admin?tab=usuarios&error=1");

  const serviceClient = createServiceClient();
  // Quita tanto el archivado (admin) como el cierre hecho por el propio usuario.
  await serviceClient.from("profiles").update({ deactivated_at: null, account_closed_at: null, closure_reason: null }).eq("id", targetId);
  await logAdminAction({ actorId: user.id, action: "reactivate_user", targetId });

  // Aviso por correo (mejor esfuerzo). relatedId aleatorio: se avisa cada vez.
  try {
    const { data: target } = await serviceClient.from("profiles").select("role, full_name").eq("id", targetId).maybeSingle();
    const { data: t } = await serviceClient.from("therapists").select("display_name").eq("id", targetId).maybeSingle();
    const email = await emailOf(serviceClient, targetId);
    const { subject, html } = accountReactivated({
      name: (t?.display_name as string | undefined) ?? (target?.full_name as string | undefined) ?? "",
      isTherapist: target?.role === "therapist",
    });
    await dispatch({
      supabase: serviceClient,
      type: "account_reactivated",
      relatedId: randomUUID(),
      recipientId: targetId,
      email,
      phone: null,
      subject,
      html,
      emailOnly: true,
    });
  } catch (err) {
    console.error(`Error mandando el aviso de reactivación a ${targetId}:`, err);
  }

  revalidatePath("/dashboard/admin");
  redirect("/dashboard/admin?tab=usuarios&reactivado=1");
}

// El badge de "Cédula verificada" / "Perfil no verificado" en el perfil
// público NO está ligado a que el terapeuta haya subido documentos — se
// habilita a mano, aquí, después de que alguien del equipo los revisó desde
// el popup de verificación (ver VerificationReviewButton). Guarda quién y
// cuándo aprobó (verified_by/verified_at) para el letrero "Verificado por…".
//
// OJO permisos: por ahora esto sigue gateado por profiles.role = 'admin'
// (requireAdmin), igual que el resto del panel — no agregamos todavía un
// chequeo aparte por dominio @lemy.mx. Gustavo ya tiene la convención de
// que las cuentas @lemy.mx se marcan role='admin' a mano (ver memoria del
// equipo); si alguien de ahí necesita revisar verificaciones mantiendo su
// perfil como terapeuta de prueba, lo más simple por ahora es el mismo
// truco manual, no un segundo sistema de permisos por dominio de correo.
export async function setVerificationStatus(formData: FormData) {
  const { user } = await requireAdmin();
  const targetId = String(formData.get("therapist_id") || "");
  const status = String(formData.get("status") || "");
  if (!targetId || !["verified", "pending", "rejected"].includes(status)) {
    redirect("/dashboard/admin?tab=usuarios&error=1");
  }
  // Aprobar exige confirmar que los documentos están vigentes (casilla del popup).
  if (status === "verified" && formData.get("docs_vigentes") !== "on") {
    redirect("/dashboard/admin?tab=usuarios&error=1");
  }

  const serviceClient = createServiceClient();
  await serviceClient
    .from("therapists")
    .update({
      verification_status: status,
      verified_at: status === "verified" ? new Date().toISOString() : null,
      verified_by: status === "verified" ? user.id : null,
    })
    .eq("id", targetId);
  await logAdminAction({
    actorId: user.id,
    action: status === "verified" ? "verification_approved" : status === "rejected" ? "verification_rejected" : "verification_reset",
    targetId,
    details: status === "verified" ? { documentosVigentesConfirmados: true } : undefined,
  });

  // A petición de Gustavo (2026-09-27): antes solo existía el correo de
  // rechazo, así que un terapeuta aprobado no se enteraba salvo que
  // entrara a checar su perfil. relatedId = uuid nuevo por la misma razón
  // que rejectVerification (puede volver a verificarse más adelante si se
  // le retira y se le vuelve a dar el badge).
  if (status === "verified") {
    try {
      const { data: therapistRow } = await serviceClient
        .from("therapists")
        .select("display_name")
        .eq("id", targetId)
        .maybeSingle();
      const email = await emailOf(serviceClient, targetId);
      if (email) {
        const { subject, html } = verificationApproved({
          name: therapistRow?.display_name || "ahí",
        });
        await dispatch({
          supabase: serviceClient,
          type: "verification_approved",
          relatedId: randomUUID(),
          recipientId: targetId,
          email,
          phone: null,
          subject,
          html,
          emailOnly: true,
        });
      }
    } catch (err) {
      console.error("Error mandando correo de verificación aprobada:", err);
    }
  }

  revalidatePath("/dashboard/admin");
  revalidatePath("/dashboard");
  redirect("/dashboard/admin?tab=usuarios&verificacion_actualizada=1");
}

// Rechazo de verificación — a diferencia de "Quitar" (que solo regresa a
// pending sin avisar), esto manda un correo con el motivo. relatedId usa un
// uuid nuevo en cada llamada (no el therapist_id) a propósito: el
// dedup de notification_log es por (tipo, related_id, canal), y un mismo
// terapeuta puede ser rechazado más de una vez (sube de nuevo, se vuelve a
// rechazar) — si usáramos su id fijo, el segundo correo nunca saldría.
export async function rejectVerification(formData: FormData) {
  const { user: adminUser } = await requireAdmin();
  const targetId = String(formData.get("therapist_id") || "");
  const reason = String(formData.get("reason") || "").trim();
  // Sin motivo no se rechaza (la UI ya lo exige; esto cubre un formulario
  // viejo en caché o una llamada directa).
  if (!targetId || reason.length < 5) redirect("/dashboard/admin?tab=usuarios&error=1");

  const serviceClient = createServiceClient();
  await serviceClient
    .from("therapists")
    .update({ verification_status: "rejected", verified_at: null, verified_by: null })
    .eq("id", targetId);
  await logAdminAction({ actorId: adminUser.id, action: "verification_rejected", targetId, details: { reason } });

  try {
    const { data: therapistRow } = await serviceClient
      .from("therapists")
      .select("display_name")
      .eq("id", targetId)
      .maybeSingle();
    const email = await emailOf(serviceClient, targetId);
    if (email) {
      const { subject, html } = verificationRejected({
        name: therapistRow?.display_name || "ahí",
        reason: reason || undefined,
      });
      await dispatch({
        supabase: serviceClient,
        type: "verification_rejected",
        relatedId: randomUUID(),
        recipientId: targetId,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
    }
  } catch (err) {
    console.error("Error mandando correo de rechazo de verificación:", err);
  }

  revalidatePath("/dashboard/admin");
  revalidatePath("/dashboard");
  redirect("/dashboard/admin?tab=usuarios&verificacion_actualizada=1");
}

// Manda al usuario un enlace para elegir una contraseña nueva (cuando pide
// ayuda para entrar). Se genera el enlace de recuperación de Supabase y se
// manda por correo en el momento; el admin nunca ve el enlace ni la contraseña.
export async function sendPasswordResetForUser(formData: FormData) {
  const { user } = await requireAdmin();
  const targetId = String(formData.get("user_id") || "");
  const back = (flag: string) => `/dashboard/admin?tab=usuarios&ficha=${targetId}&${flag}`;
  if (!targetId) redirect("/dashboard/admin?tab=usuarios&error=1");

  const serviceClient = createServiceClient();
  const email = await emailOf(serviceClient, targetId);
  if (!email || !isResendConfigured()) redirect(back("resetpw=error"));

  const { data: link, error } = await serviceClient.auth.admin.generateLink({ type: "recovery", email });
  const hashed = link?.properties?.hashed_token;
  if (error || !hashed) redirect(back("resetpw=error"));

  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx";
  const url = `${origin}/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=recovery&next=${encodeURIComponent("/restablecer-contrasena")}`;

  const { data: profile } = await serviceClient.from("profiles").select("full_name").eq("id", targetId).maybeSingle();
  const { data: t } = await serviceClient.from("therapists").select("display_name").eq("id", targetId).maybeSingle();
  const { subject, html } = passwordResetByAdmin({
    name: ((t?.display_name as string | undefined) ?? (profile?.full_name as string | undefined) ?? "").split(" ")[0] ?? "",
    link: url,
  });

  try {
    await getResendClient().emails.send({ from: NOTIFICATIONS_FROM_EMAIL, replyTo: NOTIFICATIONS_REPLY_TO, to: email, subject, html });
  } catch (err) {
    console.error(`Error mandando el enlace de contraseña a ${targetId}:`, err);
    redirect(back("resetpw=error"));
  }

  await logAdminAction({ actorId: user.id, action: "send_password_reset", targetId });
  redirect(back("resetpw=ok"));
}
