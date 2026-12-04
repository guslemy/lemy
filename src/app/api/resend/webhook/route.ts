import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getResendClient, NOTIFICATIONS_FROM_EMAIL } from "@/lib/resend";
import { dispatch } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";
import { classifyBounce } from "@/lib/email-bounces";
import { patientEmailBounced } from "@/lib/notifications/emailTemplates";

export const dynamic = "force-dynamic";

// Webhook de Resend (evento email.bounced). Se registra en Resend con esta URL; RESEND_WEBHOOK_SECRET
// es el "signing secret" que Resend entrega al crearlo.
//  - Dirección inexistente (rebote permanente "NoEmail" o mensaje claro): se avisa UNA vez al/los terapeuta(s)
//    con cita pendiente con ese paciente. Resend ya no vuelve a intentar enviar a esa dirección.
//  - Cualquier otro rebote (bloqueo, spam, buzón lleno, dudas): NO se avisa a terapeutas; se guarda y si se
//    juntan 2 o más "inciertos" en 24 h se alerta al equipo, por si es un tema de reputación nuestra.
export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "no configurado" }, { status: 500 });
  const payload = await req.text();
  let event;
  try {
    event = getResendClient().webhooks.verify({ payload, headers: {
        id: req.headers.get("svix-id") ?? "",
        timestamp: req.headers.get("svix-timestamp") ?? "",
        signature: req.headers.get("svix-signature") ?? "",
      },
      webhookSecret: secret });
  } catch {
    return NextResponse.json({ error: "firma inválida" }, { status: 401 });
  }
  if (event.type !== "email.bounced") return NextResponse.json({ ok: true });

  try {
    const supabase = createServiceClient();
    const d = event.data;
    const to = (d.to?.[0] ?? "").toLowerCase();
    if (!to) return NextResponse.json({ ok: true });
    const classification = classifyBounce(d.bounce?.type, d.bounce?.subType, d.bounce?.message);
    await supabase.from("email_bounces").insert({
      email: to,
      bounce_type: d.bounce?.type ?? null,
      bounce_subtype: d.bounce?.subType ?? null,
      message: (d.bounce?.message ?? "").slice(0, 500),
      resend_email_id: d.email_id ?? null,
      subject: d.subject ?? null,
      classification,
    });

    if (classification === "incierto") {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { count } = await supabase
        .from("email_bounces")
        .select("id", { count: "exact", head: true })
        .eq("classification", "incierto")
        .gte("created_at", since);
      if (count === 2) {
        await getResendClient().emails.send({
          from: NOTIFICATIONS_FROM_EMAIL,
          to: "notificaciones@lemy.mx",
          subject: "ALERTA · Rebotes de correo inciertos (posible tema de reputación)",
          html: `<p>Van 2 rebotes en 24 h que no parecen "dirección inexistente". Revisa en Resend (Emails → Bounced) el motivo; si son de proveedores distintos o mencionan spam/bloqueo, puede ser un tema de reputación de envío. Último motivo: ${(d.bounce?.message ?? "").slice(0, 300)}</p>`,
        });
      }
      return NextResponse.json({ ok: true });
    }

    // Dirección inválida → buscar al paciente y avisar a su(s) terapeuta(s) con cita pendiente.
    let patientId: string | null = null;
    for (let page = 1; page <= 5 && !patientId; page++) {
      const { data } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
      const hit = data?.users.find((u) => u.email?.toLowerCase() === to);
      if (hit) patientId = hit.id;
      if (!data || data.users.length < 1000) break;
    }
    if (!patientId) return NextResponse.json({ ok: true });

    const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", patientId).maybeSingle();
    const { data: appts } = await supabase
      .from("appointments")
      .select("therapist_id")
      .eq("patient_id", patientId)
      .in("status", ["confirmed", "pending_payment"])
      .gte("scheduled_at", new Date().toISOString());
    const therapistIds = Array.from(new Set((appts ?? []).map((a) => a.therapist_id as string)));
    for (const tid of therapistIds) {
      const { data: users } = await supabase.auth.admin.getUserById(tid);
      const tEmail = users?.user?.email ?? null;
      const { data: th } = await supabase.from("therapists").select("display_name").eq("id", tid).maybeSingle();
      const { subject, html } = patientEmailBounced({
        name: (th?.display_name as string | undefined) ?? "",
        patientName: (profile?.full_name as string | undefined) ?? "tu paciente",
        patientEmail: to,
      });
      await dispatch({
        supabase,
        type: "patient_email_bounced",
        relatedId: uuidFromString(`bounce-${tid}-${to}`),
        recipientId: tid,
        email: tEmail,
        phone: null,
        subject,
        html,
        emailOnly: true,
        push: { title: "Correo de paciente rebotó", body: subject, url: "/dashboard/pacientes" },
      });
    }
  } catch (err) {
    console.error("Webhook de Resend:", err);
  }
  return NextResponse.json({ ok: true });
}
