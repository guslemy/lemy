// Correos de ciclo de vida del terapeuta: seguimiento a quien se atoró, recordatorio de días festivos
// y checklist de activación. Mismo diseño que el resto (wrap de emailTemplates).

import { wrap } from "./emailTemplates";
import { formatHolidayDate, type HolidayGroup } from "@/lib/holidays-mx";
import type { FollowupKey } from "@/lib/pipeline-stages";

const SITE = "https://lemy.mx";
const AYUDA = `${SITE}/ayuda/terapeutas`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const h1 = (name: string) =>
  `<h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola${name ? `, ${esc(name)}` : ""}</h1>`;
const button = (href: string, label: string) =>
  `<p style="margin: 24px 0 0;"><a href="${href}" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">${label}</a></p>`;
const small = (html: string) => `<p style="font-size: 13px; color: #7C877F; margin-top: 18px;">${html}</p>`;
const helpLink = (slug: string, label: string) =>
  `<a href="${AYUDA}/${slug}" style="color: #21382b;">${label}</a>`;
const videoLine = (url: string | null | undefined) =>
  url ? `<p style="font-size: 14px;">¿Prefieres verlo? Mira este video corto: <a href="${url}" style="color: #21382b;">ver el video</a>.</p>` : "";

// ── 1. Seguimiento a terapeutas atorados ─────────────────────────────────────────────────────────
// Paso 1 = 1 hora después de quedarse en el paso. Paso 2 = al día siguiente. Un solo paso concreto por correo.
export type StuckStep = 1 | 2;

export const STUCK_STEPS_BY_KEY: Record<FollowupKey, StuckStep[]> = {
  // Registro y onboarding ya tienen sus 3 recordatorios (1 h, 24 h y 36 h): aquí solo se avisa al equipo.
  sin_onboarding: [],
  onboarding_detenido: [],
  sin_documentos: [1, 2],
  sin_publicar: [1, 2],
  sin_disponibilidad: [1, 2],
  sin_primera_cita: [1, 2],
  // El periodo de prueba ya tiene sus propios avisos (día 5 y día 1): aquí solo uno, al inicio.
  sin_plan: [1],
};

type StuckCopy = { subject: string; intro: string; detail?: string; cta: string; href: string; help?: string };

function stuckCopy(key: FollowupKey, step: StuckStep, p: { slug: string | null; videoUrl?: string | null }): StuckCopy {
  const profileUrl = p.slug ? `${SITE}/${p.slug}` : SITE;
  const copy: Record<FollowupKey, [StuckCopy, StuckCopy]> = {
    sin_onboarding: [
      {
        subject: "¿Te ayudamos a empezar en Lemy?",
        intro: "Creaste tu cuenta de terapeuta en Lemy, pero aún no has empezado a configurar tu perfil.",
        detail: "Son unos minutos: tus datos básicos, tu presentación y tu disponibilidad. Puedes pausarlo y retomarlo donde lo dejaste.",
        cta: "Empezar mi configuración →",
        href: `${SITE}/bienvenida`,
      },
      {
        subject: "Tu lugar en Lemy sigue reservado",
        intro: "Sabemos que el día a día no deja mucho tiempo. Tu cuenta de Lemy sigue lista para que la configures cuando te acomode.",
        detail: "Si algo te frenó o tienes dudas, respóndenos este correo y te ayudamos.",
        cta: "Retomar mi configuración →",
        href: `${SITE}/bienvenida`,
      },
    ],
    onboarding_detenido: [
      {
        subject: "Tu perfil en Lemy está a medias",
        intro: "Ya avanzaste con tu perfil, pero aún falta un tramo para que puedas aparecer en el buscador.",
        detail: "Retómalo justo donde lo dejaste: te toma pocos minutos.",
        cta: "Continuar mi configuración →",
        href: `${SITE}/bienvenida`,
      },
      {
        subject: "¿Algo te detuvo con tu perfil?",
        intro: "Tu perfil de Lemy lleva unos días sin terminarse. Si hubo algo confuso, queremos saberlo.",
        detail: "Respóndenos este correo contándonos qué pasó; cualquier duda, la resolvemos contigo.",
        cta: "Terminar mi perfil →",
        href: `${SITE}/bienvenida`,
      },
    ],
    sin_documentos: [
      {
        subject: "Falta tu cédula e identificación para verificarte",
        intro: "Tu perfil ya casi está listo. Para que sea público en el buscador necesitamos verificar tu identidad profesional: sube tu cédula y una identificación oficial.",
        detail: "Es lo que da confianza a quien te busca. Una vez que subes los documentos, nuestro equipo los revisa y te avisamos por correo.",
        cta: "Subir mis documentos →",
        href: `${SITE}/dashboard/perfil`,
        help: helpLink("verificacion-cedula-profesional", "Cómo funciona la verificación"),
      },
      {
        subject: "Tu verificación en Lemy sigue pendiente",
        intro: "Mientras falten tu cédula e identificación, tu perfil no aparece en el buscador ni puede recibir pacientes.",
        detail: "Si tienes dudas sobre qué documentos subir o cómo, respóndenos este correo.",
        cta: "Subir mis documentos →",
        href: `${SITE}/dashboard/perfil`,
        help: helpLink("verificacion-cedula-profesional", "Guía de verificación"),
      },
    ],
    sin_publicar: [
      {
        subject: "Tu perfil ya está verificado: publícalo",
        intro: "Buenas noticias: verificamos tu identidad profesional. Solo falta que publiques tu perfil para aparecer en el buscador de Lemy.",
        cta: "Publicar mi perfil →",
        href: `${SITE}/dashboard/perfil`,
        help: helpLink("perfil-no-aparece-en-el-buscador", "¿Tu perfil no aparece en el buscador?"),
      },
      {
        subject: "Tu perfil verificado sigue sin publicarse",
        intro: "Tu perfil ya fue verificado, pero mientras no lo publiques las personas no pueden encontrarte ni agendar contigo.",
        detail: "Publicarlo toma un clic.",
        cta: "Publicar mi perfil →",
        href: `${SITE}/dashboard/perfil`,
      },
    ],
    sin_disponibilidad: [
      {
        subject: "Configura tu disponibilidad para recibir citas",
        intro: "Tu perfil ya es público, pero aún no tiene horarios: nadie puede agendar contigo.",
        detail: "Elige los días y las horas en que atiendes; puedes cambiarlos cuando quieras y bloquear fechas puntuales.",
        cta: "Configurar mi disponibilidad →",
        href: `${SITE}/dashboard/disponibilidad`,
        help: helpLink("configurar-disponibilidad-horarios", "Guía de disponibilidad"),
      },
      {
        subject: "Sin horarios, no pueden agendarte",
        intro: "Tu perfil está listo, pero sin disponibilidad configurada no se puede reservar contigo.",
        detail: "Si tienes dudas con los horarios o con Google Calendar, respóndenos este correo.",
        cta: "Agregar mis horarios →",
        href: `${SITE}/dashboard/disponibilidad`,
      },
    ],
    sin_primera_cita: [
      {
        subject: "Tu perfil está listo: comparte tu página",
        intro: "Ya tienes todo para recibir pacientes. Lo que más acelera la primera cita es compartir tu página con las personas que ya te conocen.",
        detail: `Tu página es <a href="${profileUrl}" style="color: #21382b;">${profileUrl.replace("https://", "")}</a>: mándala por WhatsApp, ponla en la bio de tus redes o agrégala a tu firma de correo.`,
        cta: "Compartir por WhatsApp →",
        href: `https://wa.me/?text=${encodeURIComponent(`Hola, aquí puedes ver mi perfil y reservar tu consulta conmigo: ${profileUrl}`)}`,
        help: helpLink("compartir-tu-pagina-de-reservas", "Ideas para compartir tu página"),
      },
      {
        subject: "Invita a tus pacientes a agendar contigo en Lemy",
        intro: "Si ya atiendes pacientes, la forma más rápida de tener tu primera cita en Lemy es invitarlos.",
        detail: "Puedes invitar a uno por correo o WhatsApp, o importar tu lista de otra agenda (AgendaPro, Doctoralia…) e invitarlos juntos.",
        cta: "Invitar a mis pacientes →",
        href: `${SITE}/dashboard/pacientes`,
        help: helpLink("importar-pacientes-agendapro-doctoralia", "Cómo importar a mis pacientes"),
      },
    ],
    sin_plan: [
      {
        subject: "Ya recibiste tu primera cita: elige tu plan",
        intro: "¡Ya recibiste tu primera cita en Lemy! Para que tu perfil siga visible cuando termine tu prueba gratis, elige un plan.",
        detail: "Puedes ver qué incluye cada plan y cambiarlo cuando quieras.",
        cta: "Elegir mi plan →",
        href: `${SITE}/dashboard/suscripcion`,
        help: helpLink("planes-empieza-y-gestiona", "Planes Empieza y Gestiona"),
      },
      {
        subject: "Elige tu plan para seguir recibiendo pacientes",
        intro: "Tu prueba gratis sigue corriendo; elige tu plan antes de que termine para no perder la visibilidad de tu perfil.",
        cta: "Elegir mi plan →",
        href: `${SITE}/dashboard/suscripcion`,
      },
    ],
  };
  return copy[key][step - 1];
}

export function stuckFollowup(params: { key: FollowupKey; step: StuckStep; name: string; slug: string | null; videoUrl?: string | null }) {
  const c = stuckCopy(params.key, params.step, { slug: params.slug });
  const first = (params.name ?? "").trim().split(" ")[0];
  return {
    subject: c.subject,
    html: wrap(`
      ${h1(first)}
      <p>${c.intro}</p>
      ${c.detail ? `<p>${c.detail}</p>` : ""}
      ${button(c.href, c.cta)}
      ${videoLine(params.videoUrl)}
      ${c.help ? small(c.help) : ""}
      ${small("Si ya lo resolviste, ignora este mensaje. ¿Necesitas ayuda? Responde a este correo.")}
    `),
  };
}

// Aviso interno (a notificaciones@lemy.mx): quién recibió su segundo correo y quién lleva 21+ días sin avanzar.
export type StuckDigestItem = { name: string; email: string; phone: string | null; stage: string; missing: string; days: number; reason: "segundo_correo" | "escalar" };

export function stuckAlertDigest(items: StuckDigestItem[], dateLabel: string) {
  const escalate = items.filter((i) => i.reason === "escalar");
  const second = items.filter((i) => i.reason === "segundo_correo");
  const row = (i: StuckDigestItem) =>
    `<li style="margin: 6px 0;"><strong>${esc(i.name || "Sin nombre")}</strong> — ${esc(i.missing)} (${i.days} días en «${esc(i.stage)}»)<br /><span style="color: #7C877F; font-size: 13px;">${esc(i.email)}${i.phone ? ` · ${esc(i.phone)}` : ""}</span></li>`;
  const section = (title: string, hint: string, list: StuckDigestItem[]) =>
    list.length
      ? `<h3 style="margin: 22px 0 4px; font-size: 15px;">${title} (${list.length})</h3><p style="margin: 0 0 6px; font-size: 13px; color: #7C877F;">${hint}</p><ul style="padding-left: 18px; margin: 0; font-size: 14px;">${list.map(row).join("")}</ul>`
      : "";
  return {
    subject: `Terapeutas atorados — ${escalate.length} por contactar, ${second.length} con 2.º correo`,
    html: `<div style="font-family: Arial, sans-serif; color: #21382b; max-width: 600px; margin: 0 auto; padding: 24px;">
      <h2 style="margin: 0 0 4px;">Seguimiento a terapeutas atorados</h2>
      <p style="margin: 0; color: #7C877F; font-size: 13px;">${dateLabel}</p>
      ${section("Contactar personalmente", "Llevan 3 días en el mismo paso y ya recibieron sus correos: escríbeles por WhatsApp o llámales.", escalate)}
      ${section("Recibieron su segundo correo hoy", "Si no avanzan, entrarán a «Contactar personalmente» al tercer día.", second)}
      <p style="margin: 26px 0 0;"><a href="https://lemy.mx/dashboard/admin?tab=insights" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Abrir el embudo →</a></p>
    </div>`,
  };
}

// ── 2. Días festivos: recordatorio para cerrar las fechas que no se van a trabajar ──────────────────
export function holidayReminder(params: { name: string; group: HolidayGroup; daysUntil: number }) {
  const { name, group } = params;
  const first = (name ?? "").trim().split(" ")[0];
  const many = group.dates.length > 1;
  const list = group.dates
    .map(
      (d) =>
        `<li style="margin: 5px 0;"><strong>${formatHolidayDate(d.iso)}</strong> — ${esc(d.name)}${d.kind === "oficial" ? "" : ` <span style="color: #8B978F;">(día que muchas personas no trabajan)</span>`}</li>`
    )
    .join("");
  return {
    subject: many ? `${group.title}: cierra en Lemy los días que no vas a atender` : `${group.title}: ¿vas a atender ese día?`,
    html: wrap(`
      ${h1(first)}
      <p>${many ? `Se acercan las fechas de <strong>${esc(group.title)}</strong>` : `Se acerca el <strong>${esc(group.title)}</strong>`}:</p>
      <ul style="padding-left: 18px; color: #3E4B44;">${list}</ul>
      <p>En Lemy tu agenda <strong>sigue abierta</strong> en esos días a menos que los cierres: si no los bloqueas, tus pacientes podrán agendar contigo.</p>
      <p>Si no vas a atender, ciérralos en tu disponibilidad. Toma menos de un minuto y evitas cancelar citas después.</p>
      ${button(`${SITE}/dashboard/disponibilidad`, "Cerrar fechas en mi agenda →")}
      ${small(`${helpLink("bloquear-fechas-vacaciones-dias-libres", "Cómo bloquear fechas y días libres")}. Si piensas atender normalmente, no tienes que hacer nada.`)}
    `),
  };
}

// ── 3. Checklist de activación (etapa 3 del onboarding) ──────────────────────────────────────────────
export type ChecklistItem = { key: string; label: string; hint: string; done: boolean; href: string; videoUrl?: string | null };

export function activationChecklistEmail(params: { name: string; items: ChecklistItem[]; step: 1 | 2 }) {
  const { name, items, step } = params;
  const first = (name ?? "").trim().split(" ")[0];
  const pending = items.filter((i) => !i.done);
  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding: 10px 0; vertical-align: top; width: 28px; font-size: 18px; color: ${i.done ? "#3E6B54" : "#B7C0BA"};">${i.done ? "✓" : "○"}</td>
        <td style="padding: 10px 0; border-bottom: 1px solid #EEF1EA;">
          <p style="margin: 0; font-weight: 600; color: #21382b; ${i.done ? "text-decoration: line-through; opacity: 0.6;" : ""}">${esc(i.label)}</p>
          ${i.done ? "" : `<p style="margin: 3px 0 0; font-size: 13px; color: #5A665F;">${esc(i.hint)} <a href="${i.href}" style="color: #21382b; font-weight: 600;">Hacerlo ahora</a>${i.videoUrl ? ` · <a href="${i.videoUrl}" style="color: #21382b;">ver video</a>` : ""}</p>`}
        </td>
      </tr>`
    )
    .join("");
  return {
    subject:
      step === 1
        ? `${first ? `${first}, ` : ""}${pending.length === 1 ? "te falta 1 paso" : `te faltan ${pending.length} pasos`} para sacarle provecho a Lemy`
        : "Tu checklist de Lemy: lo que te falta para recibir más pacientes",
    html: wrap(`
      ${h1(first)}
      <p>${step === 1 ? "Terminaste de configurar tu cuenta: ¡bien hecho! Estos son los siguientes pasos que más ayudan a recibir citas." : "Un recordatorio amistoso: estos pasos te ayudan a recibir tus primeras citas y a sacarle más provecho a Lemy."}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 8px 0 0;">${rows}</table>
      ${button(`${SITE}/dashboard`, "Ir a mi panel →")}
      ${small("Los pasos se marcan solos cuando los completas. ¿Dudas? Responde a este correo.")}
    `),
  };
}
