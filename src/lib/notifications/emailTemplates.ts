// Plantillas de correo — texto plano/HTML simple, tono cálido y coloquial
// consistente con el resto de Lemy. Cada función regresa { subject, html }.

import { PLAN_FEATURES_BASE, PLAN_FEATURES_PLUS } from "@/lib/plan-features";

const BRAND = "Lemy";

// Logotipo horizontal nuevo (2026-09-30, subido por Gustavo a
// public/brand/): ya trae el texto "Lemy" horneado en la imagen, con su
// propia tipografía — a diferencia del ícono+texto en Fraunces de antes, acá
// no importa si el cliente de correo carga fuentes web o no, el texto ya
// está "pintado" en el PNG. Se referencia como URL absoluta a lemy.mx porque
// un correo no puede leer archivos del proyecto, solo direcciones
// accesibles desde internet.
const LOGO_URL = "https://lemy.mx/brand/LemyLogoHoriz_White.png";
// Encabezado como IMAGEN (fondo verde + logo ya compuestos): los clientes con modo oscuro (Gmail iOS)
// invierten los colores de fondo CSS, y el encabezado verde oscuro se veía verde pálido con logo blanco.
// Una imagen no se invierte.
const HEADER_URL = "https://lemy.mx/brand/email-header.png";

// Diseño con tablas (no <div> con flex/grid) a propósito: es lo único que
// Outlook de escritorio renderiza de forma confiable — el resto de clientes
// de correo (Gmail, Apple Mail, etc.) también lo soportan sin problema, así
// que tablas es la opción segura para los tres.
export function wrap(bodyHtml: string) {
  return `<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><div style="background: #f2f5ef; padding: 32px 16px; font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 20px; overflow: hidden; border: 1px solid #E4E9DF;">
      <tr>
        <td bgcolor="#21382b" style="background: #21382b; padding: 0; line-height: 0;">
          <img src="${HEADER_URL}" alt="${BRAND}" width="520" style="display: block; width: 100%; max-width: 520px; height: auto; border: 0;" />
        </td>
      </tr>
      <tr>
        <td style="padding: 32px 32px 8px; color: #1F2A22; font-size: 15px; line-height: 1.55;">
          ${bodyHtml}
        </td>
      </tr>
      <tr>
        <td style="padding: 8px 32px 28px;">
          <div style="border-top: 1px solid #E4E9DF; padding-top: 18px;">
            <p style="margin: 0; font-size: 13px; color: #8B978F;">— El equipo de Lemy</p>
            <p style="margin: 6px 0 0; font-size: 12px; color: #B7C0BA;">Este es un correo automático. Si necesitas ayuda, responde a este mensaje o escríbenos a <a href="mailto:hola@lemy.mx" style="color: #8B978F;">hola@lemy.mx</a>.</p>
          </div>
        </td>
      </tr>
    </table>
  </div>`;
}

// Cuando el equipo de Lemy rechaza los documentos de verificación de un
// terapeuta desde /dashboard/admin — reason es opcional (textarea libre en
// el popup de revisión).
export function verificationRejected(params: { name: string; reason?: string }) {
  const { name, reason } = params;
  return {
    subject: "Tu verificación en Lemy necesita un ajuste",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Revisamos los documentos que subiste para verificar tu perfil en Lemy, y por ahora no pudimos aprobarlos.</p>
      ${reason ? `<p><strong>Motivo:</strong> ${reason}</p>` : ""}
      <p>Puedes volver a subirlos desde tu panel cuando quieras — solo actualiza el documento que haga falta.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/perfil" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a mi perfil →</a></p>
    `),
  };
}

export function trialEnding(params: { name: string; daysLeft: number }) {
  const { name, daysLeft } = params;
  return {
    subject:
      daysLeft === 1
        ? "Tu prueba gratis en Lemy termina mañana"
        : `Tu prueba gratis en Lemy termina en ${daysLeft} días`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Tu prueba gratis de 15 días en Lemy ${
        daysLeft === 1 ? "termina mañana" : `termina en ${daysLeft} días`
      }. Al terminar la prueba, tu perfil deja de ser público. Si quieres que siga visible para pacientes sin interrupción, suscríbete desde tu panel.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a mi suscripción →</a></p>
    `),
  };
}

export function renewalReminder(params: { name: string; daysLeft: number; plan: string | null }) {
  const { name, daysLeft, plan } = params;
  return {
    subject:
      daysLeft === 1
        ? "Tu suscripción a Lemy se renueva mañana"
        : `Tu suscripción a Lemy se renueva en ${daysLeft} días`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Te avisamos que tu suscripción${plan ? ` al plan ${plan}` : ""} se renueva ${
        daysLeft === 1 ? "mañana" : `en ${daysLeft} días`
      }. No necesitas hacer nada si todo sigue igual — el cobro es automático con el método de pago que registraste.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mi suscripción →</a></p>
    `),
  };
}

// Al instante, cuando el paciente solicita la cita — no es un recordatorio
// programado, se dispara directo desde la acción de reserva.
export function appointmentRequestedTherapist(params: {
  therapistName: string;
  patientName: string;
  whenLabel: string;
}) {
  const { therapistName, patientName, whenLabel } = params;
  return {
    subject: `Nueva solicitud de cita — ${patientName}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${therapistName}</h1>
      <p><strong>${patientName}</strong> solicitó una cita contigo para el <strong>${whenLabel}</strong>.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a confirmarla →</a></p>
    `),
  };
}

// Recibo inmediato para el paciente — no dice "confirmada" porque, hoy,
// todavía falta que el terapeuta la confirme a mano (transitorio, hasta
// que Stripe cobre el anticipo automáticamente y el espacio quede
// asegurado de una vez al reservar).
export function appointmentRequestedPatient(params: {
  patientName: string;
  therapistName: string;
  whenLabel: string;
}) {
  const { patientName, therapistName, whenLabel } = params;
  return {
    subject: `Recibimos tu solicitud con ${therapistName}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${patientName}</h1>
      <p>Tu solicitud de cita con <strong>${therapistName}</strong> para el <strong>${whenLabel}</strong> quedó registrada.</p>
      <p>En cuanto ${therapistName.split(" ")[0]} la confirme, te avisamos con el enlace de tu sesión.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/mis-citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mis citas →</a></p>
    `),
  };
}

// Al instante, cuando el terapeuta confirma la cita. Si es en línea, trae el
// link real de la sesión (Google Meet o, si no hay Google conectado, la sala
// de respaldo de Jitsi). Si es presencial, trae la dirección del consultorio
// en vez de cualquier link — nunca deben aparecer los dos a la vez, para no
// confundir a nadie sobre dónde es realmente la sesión. Siempre va adjunta
// una invitación de calendario (.ics) que cualquier cliente de correo
// reconoce, sin importar el proveedor.
export function appointmentConfirmed(params: {
  recipientName: string;
  otherPartyName: string;
  whenLabel: string;
  modality: "online" | "presencial";
  meetingLink: string | null;
  address: string | null;
}) {
  const { recipientName, otherPartyName, whenLabel, modality, meetingLink, address } = params;
  return {
    subject: `Cita confirmada — ${whenLabel}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${recipientName}</h1>
      <p>Tu cita <strong>${modality === "online" ? "en línea" : "presencial"}</strong> con <strong>${otherPartyName}</strong> quedó confirmada para el <strong>${whenLabel}</strong>.</p>
      ${
        modality === "online" && meetingLink
          ? `<p style="margin: 24px 0 0;"><a href="${meetingLink}" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Entrar a la videollamada →</a></p>`
          : ""
      }
      ${
        modality === "presencial" && address
          ? `<p><strong>Dirección:</strong> ${address}</p>`
          : ""
      }
      <p>Te dejamos adjunta la invitación de calendario — ábrela para agregarla a Gmail, Outlook, Apple Calendar o el que uses.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/mis-citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mis citas →</a></p>
    `),
  };
}

export function appointmentCancelledNotice(params: {
  recipientName: string;
  otherPartyName: string;
  whenLabel: string;
  cancelledByLabel: string;
}) {
  const { recipientName, otherPartyName, whenLabel, cancelledByLabel } = params;
  return {
    subject: `Cita cancelada — ${whenLabel}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${recipientName}</h1>
      <p>${cancelledByLabel} canceló la cita del <strong>${whenLabel}</strong> con ${otherPartyName}.</p>
    `),
  };
}

// Confirmación para quien canceló (solicitud o cita): antes solo se avisaba a la
// otra parte y quien cancelaba se quedaba sin comprobante.
export function appointmentCancelledConfirmation(params: {
  recipientName: string;
  otherPartyName: string;
  whenLabel: string;
  isPatient: boolean;
}) {
  const { recipientName, otherPartyName, whenLabel, isPatient } = params;
  return {
    subject: `Cancelaste tu consulta — ${whenLabel}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${recipientName}</h1>
      <p>Confirmamos que cancelaste tu consulta con <strong>${otherPartyName}</strong> del <strong>${whenLabel}</strong>. Ya le avisamos.</p>
      ${
        isPatient
          ? `<p>Cuando quieras, puedes volver a agendar desde su perfil en Lemy. Si fue un error, escríbenos a <a href="mailto:hola@lemy.mx" style="color: #21382b;">hola@lemy.mx</a>.</p>`
          : ""
      }
    `),
  };
}

export function appointmentRescheduled(params: {
  recipientName: string;
  otherPartyName: string;
  newWhenLabel: string;
}) {
  const { recipientName, otherPartyName, newWhenLabel } = params;
  return {
    subject: `Tu cita cambió de horario — nuevo horario ${newWhenLabel}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${recipientName}</h1>
      <p>${otherPartyName} movió la cita a un nuevo horario: <strong>${newWhenLabel}</strong>.</p>
    `),
  };
}

// Al instante, cuando el TERAPEUTA agenda directo una cita con un paciente
// suyo (ficha de paciente → "Agendar consulta con este paciente", a
// petición de Gustavo 2026-09-21) — el paciente tiene 24 horas para
// aceptar (y pagar, si aplica con tarjeta) o rechazar antes de que el
// horario se libere solo.
export function appointmentProposedByTherapist(params: {
  patientName: string;
  therapistName: string;
  whenLabel: string;
}) {
  const { patientName, therapistName, whenLabel } = params;
  return {
    subject: `${therapistName} agendó una cita contigo — tienes 24 horas para aceptarla`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${patientName}</h1>
      <p><strong>${therapistName}</strong> agendó una cita contigo para el <strong>${whenLabel}</strong>.</p>
      <p>Tienes <strong>24 horas</strong> para aceptarla o rechazarla. Si no respondes en ese tiempo, el horario se libera automáticamente.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Responder ahora →</a></p>
    `),
  };
}

// Al instante, cuando el paciente acepta una cita propuesta por el
// terapeuta y no requiere pago con tarjeta (efectivo) — todavía falta que
// el terapeuta la confirme desde su panel (mismo paso final que cualquier
// otra solicitud pendiente de confirmar).
export function appointmentAcceptedByPatient(params: { therapistName: string; patientName: string; whenLabel: string }) {
  const { therapistName, patientName, whenLabel } = params;
  return {
    subject: `${patientName} aceptó la cita — ${whenLabel}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${therapistName}</h1>
      <p><strong>${patientName}</strong> aceptó la cita que le propusiste para el <strong>${whenLabel}</strong>.</p>
      <p>Solo falta que la confirmes desde tu panel para dejarla lista.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a confirmarla →</a></p>
    `),
  };
}

// Cuando pasan las 24 horas sin que el paciente responda a una propuesta —
// el barrido del cron cancela la cita sola y le avisa al terapeuta de que
// el horario ya quedó libre otra vez.
export function appointmentProposalExpired(params: { therapistName: string; patientName: string; whenLabel: string }) {
  const { therapistName, patientName, whenLabel } = params;
  return {
    subject: `${patientName} no respondió a tiempo — horario liberado`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${therapistName}</h1>
      <p><strong>${patientName}</strong> no respondió dentro de las 24 horas a la cita que le propusiste para el <strong>${whenLabel}</strong>, así que se canceló y el horario ya quedó libre otra vez.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/pacientes" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mis pacientes →</a></p>
    `),
  };
}

// Cuando una cita EN EFECTIVO (o una con tarjeta que el paciente nunca
// terminó de pagar) no se resuelve dentro de las 24 horas (a petición de
// Gustavo 2026-09-21, ver runNotificationSweep en engine.ts). Un pago con
// tarjeta ya cobrado nunca llega hasta aquí — ese se confirma solo en
// cuanto se cobra, sin pasar por este estado.
export function appointmentConfirmationExpiredPatient(params: {
  patientName: string;
  therapistName: string;
  whenLabel: string;
}) {
  const { patientName, therapistName, whenLabel } = params;
  return {
    subject: `Tu cita con ${therapistName} se canceló — no se confirmó a tiempo`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${patientName}</h1>
      <p>Tu cita con <strong>${therapistName}</strong> para el <strong>${whenLabel}</strong> no se confirmó dentro de las 24 horas, así que se canceló automáticamente.</p>
      <p>Puedes volver a agendar cuando quieras.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/buscar" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Buscar un horario →</a></p>
    `),
  };
}

export function appointmentConfirmationExpiredTherapist(params: {
  therapistName: string;
  patientName: string;
  whenLabel: string;
}) {
  const { therapistName, patientName, whenLabel } = params;
  return {
    subject: `No confirmaste a tiempo — se canceló la cita con ${patientName}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${therapistName}</h1>
      <p>La cita con <strong>${patientName}</strong> para el <strong>${whenLabel}</strong> no se confirmó dentro de las 24 horas, así que se canceló sola y el horario ya quedó libre otra vez.</p>
      <p>Recuerda confirmar tus solicitudes en efectivo dentro de las primeras 24 horas para no perderlas.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a mis citas →</a></p>
    `),
  };
}

// A los 5 minutos de crear una cita con pago por tarjeta, si el pago
// todavía no se completó (checkout abandonado, tarjeta rechazada, etc.) —
// a petición de Gustavo (2026-09-21). Recordatorio suave, la cita sigue
// viva todavía — el aviso de que se liberó el horario es otro, a los 20 min
// (appointmentPaymentAbandonedCancelled).
export function appointmentPaymentReminder(params: { patientName: string; therapistName: string; whenLabel: string }) {
  const { patientName, therapistName, whenLabel } = params;
  return {
    subject: `¿Qué pasó con tu pago? — cita con ${therapistName}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${patientName}</h1>
      <p>Empezaste a reservar una cita con <strong>${therapistName}</strong> para el <strong>${whenLabel}</strong>, pero no vemos que se haya completado el pago.</p>
      <p>Tienes unos minutos más para terminarlo antes de que se libere el horario — si tu tarjeta fue rechazada o simplemente cambiaste de opinión, no necesitas hacer nada.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mis citas →</a></p>
    `),
  };
}

// A los 20 minutos, si el pago con tarjeta sigue sin completarse — el
// horario ya se liberó.
export function appointmentPaymentAbandonedCancelled(params: { patientName: string; therapistName: string; whenLabel: string }) {
  const { patientName, therapistName, whenLabel } = params;
  return {
    subject: `Se liberó el horario con ${therapistName} — no se completó el pago`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${patientName}</h1>
      <p>Como no se completó el pago de tu cita con <strong>${therapistName}</strong> para el <strong>${whenLabel}</strong>, liberamos el horario para que otra persona pueda tomarlo.</p>
      <p>Puedes volver a agendar cuando quieras.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/buscar" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Buscar un horario →</a></p>
    `),
  };
}

// ─────────────────────────────────────────────
// Cierre de cuenta — ver conversación con Gustavo del 2026-09-22.
// Terapeuta: retención real de 90 días (ver engine.ts), pero el mensaje NO
// lo menciona — se le dice que no se guardará, para que exporte ya.
// Paciente: cierre inmediato, sin promesa de respaldo (no la hay).
// ─────────────────────────────────────────────
export function therapistAccountClosed(params: { name: string }) {
  const { name } = params;
  return {
    subject: "Confirmamos el cierre de tu cuenta en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Confirmamos que cerraste tu cuenta de terapeuta en Lemy. Tu perfil ya no es visible y tu suscripción quedó cancelada.</p>
      <p>Ya no podrás iniciar sesión con esta cuenta. Recuerda que por la NOM-004-SSA3-2012 debes conservar el expediente de tus pacientes por un mínimo de 5 años, y que Lemy no lo conservará por motivos de seguridad.</p>
      <p><strong>¿No alcanzaste a descargar tus expedientes?</strong> Escríbenos cuanto antes a hola@lemy.mx y vemos cómo ayudarte. También puedes escribirnos si cambias de opinión.</p>
    `),
  };
}

// Aviso de que la suscripción quedó cancelada al final del periodo ya pagado
// (la cuenta y el acceso siguen igual).
export function subscriptionCancelScheduled(params: { name: string; endLabel: string | null }) {
  const { name, endLabel } = params;
  return {
    subject: "Cancelamos tu suscripción en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Cancelamos tu suscripción a Lemy. ${
        endLabel ? `Conservas tu plan hasta el <strong>${endLabel}</strong>, y` : "Conservas tu plan hasta el final del periodo ya pagado, y"
      } no se te volverá a cobrar.</p>
      <p>Tu cuenta sigue activa: puedes entrar cuando quieras y volver a suscribirte desde la pestaña Suscripción. Si crees que es un error, contáctanos en <a href="mailto:hola@lemy.mx" style="color: #21382b;">hola@lemy.mx</a>.</p>
    `),
  };
}

// Recordatorio unos días antes de que termine el plan ya cancelado, con la
// opción de reanudarlo en un clic desde la pestaña Suscripción.
export function subscriptionCancelReminder(params: { name: string; endLabel: string }) {
  const { name, endLabel } = params;
  return {
    subject: "Tu plan en Lemy termina pronto",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Te recordamos que tu suscripción a Lemy termina el <strong>${endLabel}</strong>. A partir de ahí tu perfil dejará de aparecer en el buscador; tus citas ya agendadas, tu cuenta y tus datos se quedan como están.</p>
      <p>Si cambiaste de opinión, puedes reanudarla cuando quieras desde la pestaña Suscripción, sin perder nada. Y si algo no te convenció, nos encantaría saberlo en <a href="mailto:hola@lemy.mx" style="color: #21382b;">hola@lemy.mx</a>.</p>
    `),
  };
}

// Al paciente, cuando su terapeuta es archivado y su cita se cancela. Tono
// cálido y sin culpas: no se explica el motivo, se ofrece apoyo y, como
// opción discreta, ayuda para encontrar a otra persona.
export function appointmentCancelledTherapistArchived(params: {
  patientName: string;
  therapistName: string;
  whenLabel: string;
  refunded: boolean;
  paidByCard: boolean;
}) {
  const { patientName, therapistName, whenLabel, refunded, paidByCard } = params;
  const refundLine = refunded
    ? "<p>Como pagaste con tarjeta, te devolvemos el monto completo de esta sesión. Puede tardar unos días hábiles en reflejarse en tu cuenta.</p>"
    : paidByCard
      ? "<p>Como pagaste con tarjeta, el monto de esta sesión te será reembolsado. Si en unos días no lo ves reflejado, escríbenos y lo resolvemos contigo.</p>"
      : "";
  return {
    subject: "Tuvimos que cancelar tu sesión",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola${patientName ? `, ${patientName}` : ""}</h1>
      <p>Lamentamos mucho avisarte que <strong>${therapistName}</strong> ha sido dado de baja temporalmente de Lemy, por lo que, desafortunadamente, tuvimos que cancelar tu sesión del <strong>${whenLabel}</strong>.</p>
      <p>Sabemos que esto puede ser un contratiempo, y queremos que sigas bien acompañado. Puedes contactar directamente a ${therapistName} para buscar una solución.</p>
      ${refundLine}
      <p>Si lo necesitas, con gusto te ayudamos a encontrar a otro profesional en Lemy:</p>
      <p style="margin: 20px 0 0;"><a href="https://lemy.mx/buscar" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver otros terapeutas →</a></p>
    `),
  };
}

// Aviso cuando el equipo de Lemy desactiva una cuenta desde el panel de admin.
export function accountDeactivated(params: { name: string; isTherapist: boolean }) {
  const { name, isTherapist } = params;
  const what = isTherapist ? "tu plan" : "tu cuenta";
  return {
    subject: isTherapist ? "Hemos desactivado tu plan en Lemy" : "Hemos desactivado tu cuenta en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Hemos desactivado ${what}. Si crees que es un error, contáctanos en <a href="mailto:hola@lemy.mx" style="color: #21382b;">hola@lemy.mx</a>.</p>
    `),
  };
}

// Aviso cuando el equipo reactiva una cuenta archivada. Para terapeutas aclara
// que el perfil vuelve oculto hasta que renueven su plan.
export function accountReactivated(params: { name: string; isTherapist: boolean }) {
  const { name, isTherapist } = params;
  return {
    subject: "Hemos reactivado tu cuenta en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Hemos reactivado tu cuenta en Lemy: ya puedes volver a entrar con tu correo de siempre y toda tu información sigue ahí.</p>
      ${
        isTherapist
          ? `<p>Tu perfil volverá a aparecer en el buscador cuando renueves tu plan desde la pestaña Suscripción; mientras tanto permanece oculto.</p>`
          : ""
      }
      <p>Si tienes dudas, escríbenos a <a href="mailto:hola@lemy.mx" style="color: #21382b;">hola@lemy.mx</a>.</p>
    `),
  };
}

export function passwordResetByAdmin(params: { name: string; link: string }) {
  const { name, link } = params;
  return {
    subject: "Restablece tu contraseña de Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola${name ? `, ${name}` : ""}</h1>
      <p>Nuestro equipo te mandó este enlace porque pediste ayuda para entrar a tu cuenta de Lemy. Con él puedes elegir una contraseña nueva:</p>
      <p style="margin: 22px 0;"><a href="${link}" style="background: #21382b; color: #ffffff; padding: 12px 22px; border-radius: 999px; text-decoration: none; font-weight: 600;">Elegir mi contraseña</a></p>
      <p style="font-size: 13px; color: #5A665F;">El enlace funciona una sola vez y caduca pronto. Si no lo pediste, ignora este correo: tu contraseña actual no cambia.</p>
      <p>Si tienes dudas, escríbenos a <a href="mailto:hola@lemy.mx" style="color: #21382b;">hola@lemy.mx</a>.</p>
    `),
  };
}

export function patientAccountClosed(params: { name: string }) {
  const { name } = params;
  return {
    subject: "Confirmamos el cierre de tu cuenta en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Confirmamos que cerraste tu cuenta en Lemy. Ya no podrás iniciar sesión con ella.</p>
      <p>Tu salud mental es importante. Si en algún momento quieres retomar un proceso terapéutico, aquí vas a encontrar a quien pueda acompañarte.</p>
    `),
  };
}

// Aviso al terapeuta cuando un paciente lleva ~1 mes sin visitarlo —
// recordatorio de exportar el expediente para cumplir con la NOM.
export function patientDormancyNotice(params: { therapistName: string; patientName: string }) {
  const { therapistName, patientName } = params;
  return {
    subject: `${patientName} no te ha visitado en el último mes`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${therapistName}</h1>
      <p><strong>${patientName}</strong> no te ha visitado en el último mes. Recuerda que puedes descargar su historial clínico desde su ficha para conservarlo en tus expedientes personales y cumplir con la NOM-004-SSA3-2012.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=pacientes" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a mis pacientes →</a></p>
    `),
  };
}

// Tabla comparativa en HTML de tabla (no flex/grid — la mayoría de clientes
// de correo los ignoran) para el correo de bienvenida de terapeuta nuevo.
function planComparisonTable() {
  const extrasPlus = PLAN_FEATURES_PLUS.slice(1); // se salta el "Todo lo anterior, más:"
  const rows = [...PLAN_FEATURES_BASE.map((f) => ({ label: f.label, base: true, plus: true }))];
  for (const f of extrasPlus) rows.push({ label: f.label, base: false, plus: true });

  const check = (yes: boolean) =>
    `<td style="padding: 6px 8px; text-align: center; color: ${yes ? "#21382b" : "#D8DED9"};">${yes ? "✓" : "—"}</td>`;

  return `
    <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 16px 0;">
      <thead>
        <tr>
          <td style="padding: 6px 8px;"></td>
          <td style="padding: 6px 8px; text-align: center; font-weight: 600; color: #1F2A22;">Empieza<br/>$249</td>
          <td style="padding: 6px 8px; text-align: center; font-weight: 600; color: #1F2A22;">Gestiona<br/>$399</td>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (r) => `
          <tr style="border-top: 1px solid #E7E2D8;">
            <td style="padding: 6px 8px; color: #3E4B44;">${r.label}</td>
            ${check(r.base)}
            ${check(r.plus)}
          </tr>`
          )
          .join("")}
      </tbody>
    </table>
  `;
}

// Bienvenida al crear la cuenta de terapeuta (sin pago todavía) — invita a
// elegir un plan con la tabla comparativa completa. Se dispara una sola vez,
// justo cuando se activa la cuenta de terapeuta (ver becomeTherapist).
export function therapistWelcome(params: { name: string }) {
  const { name } = params;
  return {
    subject: `¡Bienvenido a Lemy, ${name.split(" ")[0]}!`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Tu cuenta de terapeuta en Lemy ya está lista. Tienes 15 días de prueba gratis para armar tu
      perfil y ver cómo funciona todo, sin compromiso.</p>
      <p>Cuando quieras dar el siguiente paso, así se comparan los dos planes:</p>
      ${planComparisonTable()}
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Elegir mi plan →</a></p>
      <p style="font-size: 13px; color: #7C877F;">Para no perderte ningún aviso, agrega <strong>notificaciones@lemy.mx</strong> a tus contactos. Si algún correo nuestro llega a la carpeta de spam, márcalo como "No es spam".</p>
    `),
  };
}

// Bienvenida al momento en que la suscripción se activa con pago real
// (webhook de Stripe). El contenido varía según el plan al que se
// suscribió — solo se invita a hacer upgrade si se quedó en Empieza,
// nunca si ya está en el plan más alto.
export function subscriptionWelcome(params: { name: string; plan: "base" | "plus" }) {
  const { name, plan } = params;
  const planLabel = plan === "plus" ? "Gestiona" : "Empieza";
  const features = plan === "plus" ? PLAN_FEATURES_PLUS : PLAN_FEATURES_BASE;

  return {
    subject: `¡Bienvenido al plan ${planLabel} de Lemy!`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Tu suscripción al plan <strong>${planLabel}</strong> ya está activa. Esto es lo que tienes disponible:</p>
      <ul style="padding-left: 18px; color: #3E4B44;">
        ${features.map((f) => `<li style="margin-bottom: 6px;">${f.label}</li>`).join("")}
      </ul>
      ${
        plan === "base"
          ? `<p>Cuando quieras más control — expediente clínico completo, cobros en línea y, muy pronto, recordatorios por
             WhatsApp — puedes hacer upgrade a Gestiona cuando gustes, sin perder nada de lo que ya tienes.</p>
             <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver el plan Gestiona →</a></p>`
          : `<p>Gracias por confiar en Lemy para hacer crecer tu práctica.</p>`
      }
    `),
  };
}

// 10 minutos después de activar la cuenta de terapeuta — checklist rápido
// para dejar todo listo, más un link de WhatsApp pre-armado para compartir
// el perfil público (no se puede copiar al portapapeles desde un correo,
// así que en su lugar se prellena el mensaje de WhatsApp con el link).
export function therapistOnboardingChecklist(params: {
  name: string;
  profileUrl: string;
  // Estado real de su configuración al momento de enviar (si falta algo, el correo la retoma).
  progress?: { done: number; total: number; nextLabel: string | null } | null;
  hasGestiona?: boolean;
}) {
  const { name, profileUrl, progress, hasGestiona } = params;
  const waText = encodeURIComponent(
    `Ya estoy en Lemy — aquí puedes agendar una consulta conmigo: ${profileUrl}`
  );
  const pending = progress && progress.done < progress.total;
  const button = (href: string, label: string) =>
    `<p style="margin: 24px 0 0;"><a href="${href}" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">${label}</a></p>`;
  if (pending) {
    return {
      subject: "Te falta poco para recibir pacientes",
      html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Ya llevas <strong>${progress!.done} de ${progress!.total} pasos</strong> de la configuración de tu cuenta.${
        progress!.nextLabel ? ` Lo siguiente es: <strong>${progress!.nextLabel}</strong>.` : ""
      }</p>
      <p>Tarda unos minutos y puedes retomarlo justo donde lo dejaste.</p>
      ${button("https://lemy.mx/bienvenida", "Continuar mi configuración →")}
    `),
    };
  }
  return {
    subject: "Tu perfil está listo: compártelo con tus pacientes",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Terminaste de configurar tu cuenta. Tu página personal es <a href="${profileUrl}" style="color: #21382b;">${profileUrl.replace("https://", "")}</a>; compártela por WhatsApp o ponla en la bio de tus redes para que tus pacientes agenden contigo.</p>
      ${hasGestiona ? "" : `<p style="color: #5A665F; font-size: 13px;">Cuando quieras cobrar con tarjeta al agendar y llevar el expediente de tus pacientes, eso viene con el plan Gestiona.</p>`}
      ${button(`https://wa.me/?text=${waText}`, "Compartir mi perfil por WhatsApp →")}
    `),
  };
}

// 3 días después de crear la cuenta, solo a terapeutas que ya tienen
// suscripción activa (pagada) — les recuerda su código de referidos y el
// beneficio para ambos lados (30% x 1 mes para quien invita, 30% x 2 meses
// para la persona invitada). Se dispara desde el barrido del cron.
export function referralInvite(params: { name: string; referralLink: string }) {
  const { name, referralLink } = params;
  return {
    subject: "Invita a otros terapeutas y ahorra en tu mensualidad",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>¿Sabías que puedes ahorrar en tu suscripción a Lemy solo por invitar a otros terapeutas?</p>
      <p>Comparte tu link personal. En cuanto la persona que invitaste active su suscripción:</p>
      <ul style="padding-left: 18px; color: #3E4B44;">
        <li style="margin-bottom: 6px;">Tú obtienes <strong>30% de descuento en tu siguiente mensualidad</strong>.</li>
        <li style="margin-bottom: 6px;">Ella o él obtiene <strong>30% de descuento durante sus primeros 2 meses</strong>.</li>
      </ul>
      <p style="font-size: 13px; color: #8B978F;">Para poder aprovechar tu descuento, tu propia suscripción debe estar activa (no solo en periodo de prueba) en el momento en que tu invitado se suscriba.</p>
      <p style="word-break: break-all; background: #F5F1E8; padding: 10px 12px; border-radius: 10px; font-size: 13px; color: #21382b;">${referralLink}</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a mi panel →</a></p>
    `),
  };
}

// 2 horas después de la sesión (solo citas confirmadas, ver engine.ts) —
// pide reseña al paciente. Copy aprobado por Gustavo (2026-08-24).
export function reviewRequest(params: { name: string; therapistName: string; reviewUrl: string }) {
  const { name, therapistName, reviewUrl } = params;
  return {
    subject: `¿Cómo te fue con ${therapistName}?`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Hace un rato tuviste tu sesión con ${therapistName}. ¿Nos regalas un minuto para contarnos cómo te fue? Tu opinión ayuda a que otras personas que están buscando a alguien como ${therapistName} se animen a dar el paso.</p>
      <p style="margin: 24px 0 0;"><a href="${reviewUrl}" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Dejar mi reseña →</a></p>
      <p style="font-size: 13px; color: #8B978F;">Es rápido y toma menos de un minuto.</p>
    `),
  };
}

// Al instante, cuando un paciente deja una reseña (ver
// /resena/[appointmentId]/actions.ts). No se manda si ya existía una
// reseña para esa cita (solo se dispara una vez, en la creación).
export function reviewReceived(params: {
  therapistName: string;
  rating: number;
  comment: string | null;
  profileUrl: string;
}) {
  const { therapistName, rating, comment, profileUrl } = params;
  const stars = "★".repeat(rating) + "☆".repeat(5 - rating);
  return {
    subject: "Recibiste una nueva reseña en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${therapistName}</h1>
      <p>Un paciente acaba de dejarte una reseña:</p>
      <p style="font-size: 20px; letter-spacing: 2px; color: #c1786a;">${stars}</p>
      ${comment ? `<p style="font-style: italic; color: #3E4B44;">&quot;${comment}&quot;</p>` : ""}
      <p style="margin: 24px 0 0;"><a href="${profileUrl}" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mi perfil público →</a></p>
    `),
  };
}

export function appointmentReminder(params: {
  name: string;
  otherPartyName: string;
  whenLabel: string;
  meetingLink: string | null;
}) {
  const { name, otherPartyName, whenLabel, meetingLink } = params;
  return {
    subject: `Recordatorio: tu sesión es ${whenLabel}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Te recordamos que tu sesión con ${otherPartyName} es ${whenLabel}.</p>
      ${
        meetingLink
          ? `<p style="margin: 24px 0 0;"><a href="${meetingLink}" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Entrar a la videollamada →</a></p>`
          : ""
      }
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/mis-citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mis citas →</a></p>
    `),
  };
}

// ─────────────────────────────────────────────
// Tandas agregadas a petición de Gustavo (2026-09-27) tras revisar el
// inventario completo de notificaciones — 7 huecos reales que encontramos
// (el octavo, resumen mensual, queda pendiente aparte).
// ─────────────────────────────────────────────

// Cuando un admin aprueba la verificación (setVerificationStatus,
// dashboard/admin/actions.ts) — antes solo existía el correo de rechazo, el
// terapeuta no se enteraba de que ya quedó verificado salvo que entrara a
// checar su perfil por su cuenta.
export function verificationApproved(params: { name: string }) {
  const { name } = params;
  return {
    subject: "¡Tu cédula ya está verificada en Lemy!",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Revisamos tus documentos y tu perfil ya tiene el distintivo de <strong>Cédula verificada</strong> — genera más confianza con quien te encuentra en el directorio.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/perfil" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mi perfil →</a></p>
    `),
  };
}

// La suscripción se canceló porque no se logró cobrar tras los reintentos.
// Tono tranquilo: sin culpas, dice qué pasó con el perfil y con las consultas
// ya agendadas, y cómo volver en un paso.
export function subscriptionEndedPaymentFailed(params: { name: string }) {
  const { name } = params;
  return {
    subject: "Tu suscripción a Lemy se canceló",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>No logramos procesar el cobro de tu suscripción después de varios intentos, así que la cancelamos. Tu perfil ya no aparece en el buscador.</p>
      <p>Tus consultas ya agendadas siguen en pie y tu información está a salvo. Cuando quieras volver, elige un plan y tu perfil se publica de nuevo.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Reactivar mi suscripción →</a></p>
    `),
  };
}

// La suscripción terminó en la fecha de corte que la persona pidió.
export function subscriptionEnded(params: { name: string }) {
  const { name } = params;
  return {
    subject: "Tu suscripción a Lemy terminó",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Tu suscripción a Lemy terminó hoy, como lo pediste. Tu perfil ya no aparece en el buscador.</p>
      <p>Tu cuenta y tu información siguen aquí, y tus consultas ya agendadas siguen en pie. Gracias por haber sido parte de Lemy; cuando quieras volver, tu perfil se publica de nuevo al elegir un plan.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Volver a suscribirme →</a></p>
    `),
  };
}

// Cuando un cobro de la suscripción falla (invoice.payment_failed, webhook
// de Stripe) — antes solo se actualizaba subscription_status en la base de
// datos, sin avisarle a nadie. nextAttemptLabel es opcional porque Stripe no
// siempre trae una fecha de reintento (puede ser el último intento).
export function subscriptionPaymentFailed(params: {
  name: string;
  nextAttemptLabel: string | null;
  // Días de gracia (lib/subscription-grace.ts). Si viene, el correo dice cuánto
  // tiempo hay para resolverlo y qué pasa después, para que nadie pueda decir
  // que no se le avisó.
  graceDays?: number;
}) {
  const { name, nextAttemptLabel, graceDays } = params;
  if (graceDays) {
    return {
      subject: "Tu pago en Lemy no se procesó",
      html: wrap(`
        <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
        <p>Tu pago no se procesó adecuadamente. Puede ser una tarjeta vencida, fondos insuficientes o un rechazo del banco.</p>
        <p>Tienes <strong>${graceDays} días</strong> para resolverlo; pasado ese plazo, tu perfil dejará de aparecer en el buscador y, si el cobro sigue sin procesarse, tu suscripción se <strong>cancelará</strong> (podrás volver a contratar un plan cuando quieras). Tus consultas ya agendadas no se ven afectadas.</p>
        <p>${
          nextAttemptLabel
            ? `Volveremos a intentar el cobro automáticamente (próximo intento: ${nextAttemptLabel}), pero lo más rápido es actualizar tu método de pago ahora.`
            : "Lo más rápido es actualizar tu método de pago ahora."
        }</p>
        <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Actualizar mi método de pago →</a></p>
      `),
    };
  }
  return {
    subject: "No pudimos cobrar tu suscripción a Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Intentamos cobrar tu suscripción a Lemy y el pago no pasó — puede ser una tarjeta vencida, fondos insuficientes o que el banco la rechazó.</p>
      <p>${
        nextAttemptLabel
          ? `Vamos a volver a intentarlo automáticamente el ${nextAttemptLabel}. Si quieres, puedes actualizar tu método de pago antes de esa fecha para no arriesgar que tu perfil deje de ser visible.`
          : "Actualiza tu método de pago cuanto antes para que tu perfil no deje de ser visible en el directorio."
      }</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Actualizar mi método de pago →</a></p>
    `),
  };
}

// Aviso de que el perfil público se va a ocultar pronto (a 3 días o menos de
// que termine la prueba o la gracia) por no tener plan. whenLabel ej.
// "mié 25 de noviembre".
export function profileHidingSoon(params: { name: string; whenLabel: string }) {
  const { name, whenLabel } = params;
  return {
    subject: "Tu perfil en Lemy dejará de ser público pronto",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Los perfiles en Lemy son públicos durante la prueba gratis o con un plan activo. Como todavía no tienes un plan, <strong>tu perfil dejará de aparecer en el directorio el ${whenLabel}</strong>, y tus pacientes ya no podrán agendar contigo desde ahí.</p>
      <p>Si eliges un plan antes, tu perfil se mantiene visible sin interrupciones. Y si ya se ocultó, vuelve a aparecer en cuanto te suscribes. No pierdes nada de lo que ya configuraste.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Elegir mi plan →</a></p>
    `),
  };
}

// Aviso de que el perfil no es público porque falta verificar la cédula
// profesional (los perfiles de Lemy son solo de terapeutas verificados).
export function profileHiddenUnverified(params: { name: string }) {
  const { name } = params;
  return {
    subject: "Verifica tu cédula para que tu perfil sea público en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>En Lemy solo mostramos perfiles de terapeutas <strong>verificados</strong>. Tu perfil todavía no está verificado, así que por ahora <strong>no aparece en el directorio</strong> y tus pacientes no pueden agendar desde ahí.</p>
      <p>Para verificarlo, sube tus documentos desde tu panel (cédula profesional e identificación). Los revisamos lo antes posible y, en cuanto quedes verificado, tu perfil vuelve a ser público automáticamente.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=perfil" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Verificar mi cuenta →</a></p>
    `),
  };
}

// Cuando la prueba gratis de 15 días termina sin que el terapeuta se haya
// suscrito — antes el cron solo mandaba los avisos de 5 y 1 día antes, y
// una vez que el plazo pasaba, ese terapeuta simplemente se dejaba de
// procesar (sin avisarle que ya se acabó).
export function trialEnded(params: { name: string }) {
  const { name } = params;
  return {
    subject: "Tu prueba gratis en Lemy ya terminó",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Tus 15 días de prueba gratis en Lemy ya terminaron, así que tu perfil dejó de ser público. Elige un plan para que vuelva a aparecer en el directorio y sigas recibiendo pacientes — no perdiste nada de lo que ya configuraste, todo sigue guardado.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Elegir mi plan →</a></p>
    `),
  };
}

// Cuando el terapeuta marca una cita ya pasada como "no se presentó"
// (markNoShowTherapist, dashboard/citas/actions.ts) — se avisa al paciente,
// con tono neutral (no acusatorio: puede haber sido un malentendido de
// horario, no siempre es "falta" del paciente).
export function appointmentNoShow(params: { patientName: string; therapistName: string; whenLabel: string }) {
  const { patientName, therapistName, whenLabel } = params;
  return {
    subject: `Tu sesión del ${whenLabel} con ${therapistName} se registró como no asistida`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${patientName}</h1>
      <p>${therapistName} registró que no se llevó a cabo tu sesión del ${whenLabel}. Si fue un malentendido de horario o tienes alguna duda, lo mejor es que lo contactes directamente para aclararlo.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/mis-citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mis citas →</a></p>
    `),
  };
}

// Cuando a alguien que refirió a otro terapeuta se le aplica el descuento
// automáticamente (grantReferralBonusIfNeeded, stripe/webhook/route.ts) —
// antes el cupón se aplicaba en silencio; la persona solo lo notaba (o no)
// al ver su siguiente factura.
export function referralBonusGranted(params: { name: string; referredName: string }) {
  const { name, referredName } = params;
  return {
    subject: "Tu descuento por referido ya se aplicó",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>${referredName}, a quien invitaste a Lemy, ya activó su suscripción — como agradecimiento, te aplicamos un <strong>30% de descuento en tu siguiente mensualidad</strong>. Se refleja solo, no tienes que hacer nada.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mi suscripción →</a></p>
    `),
  };
}

// Cuando un admin le asigna un crédito Lemy a un terapeuta (src/lib/lemy-credits.ts).
// El crédito se descuenta solo en su siguiente cobro de suscripción y vence a los 3 meses.
export function creditGranted(params: { name: string; amountLabel: string; reason: string; expiresLabel: string }) {
  const { name, amountLabel, reason, expiresLabel } = params;
  return {
    subject: `Tienes un crédito de ${amountLabel} en Lemy`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Te dimos un <strong>crédito de ${amountLabel}</strong> en Lemy. Motivo: ${reason}.</p>
      <p>No tienes que hacer nada: se descuenta solo de tu siguiente cobro de suscripción. Si no alcanzas a usarlo, vence el ${expiresLabel}.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mi suscripción →</a></p>
    `),
  };
}

// Bienvenida a un PACIENTE que se acaba de registrar (ensure-profile.ts) —
// antes solo existía este correo para terapeutas (therapistWelcome); un
// paciente que se registraba sin agendar de inmediato no recibía nada.
export function patientWelcome(params: { name: string }) {
  const { name } = params;
  return {
    subject: `¡Bienvenido a Lemy, ${name.split(" ")[0]}!`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Gracias por registrarte en Lemy. Aquí puedes buscar terapeutas verificados y filtrar por lo que necesitas trabajar — o, si todavía no sabes con quién empezar, nuestro test de afinidad te puede orientar.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/test" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Hacer el test de afinidad →</a></p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/buscar" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Buscar terapeuta →</a></p>
      <p style="font-size: 13px; color: #7C877F;">Para no perderte ningún aviso, agrega <strong>notificaciones@lemy.mx</strong> a tus contactos. Si algún correo nuestro llega a la carpeta de spam, márcalo como "No es spam".</p>
    `),
  };
}

// Cuando falla el refresh token de Google Calendar de un terapeuta al
// intentar confirmar una cita (confirmAppointmentAndCreateEvent,
// lib/appointment-confirm.ts) — antes solo se marcaba
// google_calendar_connected=false en la base de datos y se usaba la sala de
// respaldo (Jitsi) para esa cita puntual, sin que el terapeuta se enterara
// de que su calendario dejó de sincronizar.
export function googleCalendarReconnectNeeded(params: { name: string }) {
  const { name } = params;
  return {
    subject: "Reconecta tu Google Calendar en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Tu conexión con Google Calendar dejó de funcionar — puede ser porque revocaste el acceso o porque expiró. Mientras tanto, tus citas nuevas van a usar nuestra sala de videollamada de respaldo en vez de crear el evento en tu calendario.</p>
      <p>Reconéctalo cuando puedas para que tus citas vuelvan a aparecer solas en tu Google Calendar.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/perfil" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Reconectar Google Calendar →</a></p>
    `),
  };
}

export function googleEventDeleted(params: { name: string; patientName: string; whenLabel: string }) {
  const { name, patientName, whenLabel } = params;
  return {
    subject: "Borraste en Google una cita que sigue activa en Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Vimos que borraste en Google Calendar el evento de tu cita con <strong>${patientName}</strong> (${whenLabel}). En Lemy la cita sigue activa y el paciente no ha recibido ningún aviso.</p>
      <p>Para evitar cancelaciones por accidente (si el paciente pagó con tarjeta, tu cancelación implica un reembolso completo), te pedimos decidir: puedes cancelarla desde Lemy (le avisamos al paciente) o conservarla.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Revisar mi cita →</a></p>
    `),
  };
}

export function googleMoveConflict(params: { name: string; patientName: string; whenLabel: string }) {
  const { name, patientName, whenLabel } = params;
  return {
    subject: "No pudimos mover tu cita: el nuevo horario ya está ocupado",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Moviste en Google Calendar la cita con <strong>${patientName}</strong> a ${whenLabel}, pero en Lemy ya tienes otra cita en ese horario. Dejamos la cita en su hora original y regresamos el evento de Google a esa hora.</p>
      <p>Si quieres cambiarla, hazlo desde Lemy y avisamos al paciente.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a mis citas →</a></p>
    `),
  };
}

// Correos de la prueba (días 3, 7 y 12): cada uno presenta una función de Gestiona.
export function trialUpsell(params: { name: string; stage: 1 | 2 | 3 }) {
  const { name, stage } = params;
  const copy = {
    1: {
      subject: "Cobra tus consultas al agendar, sin perseguir pagos",
      body: "Con <strong>Gestiona</strong> tu paciente paga con tarjeta al reservar y tú recibes el depósito en tu banco en unos 3 días (el primero puede tardar ~7). Lemy se encarga de los reembolsos por ti. Menos mensajes de “¿ya pagaste?” y menos citas en las que no llegan.",
    },
    2: {
      subject: "Tu agenda y tus notas, todo en un solo lugar",
      body: "Con <strong>Gestiona</strong> llevas el expediente y las notas de cada paciente en Lemy, y tu Google Calendar queda sincronizado en ambos sentidos: si mueves una cita desde Google, Lemy la reprograma y avisa a tu paciente.",
    },
    3: {
      subject: "Tu prueba termina pronto: elige tu plan sin pagar hoy",
      body: "Tu prueba termina en unos días. Si eliges <strong>Gestiona</strong> ahora, no se te cobra nada hasta que termine tu prueba, y puedes cancelar antes sin costo. Así no pierdes nada de lo que ya configuraste.",
    },
  }[stage];
  return {
    subject: copy.subject,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>${copy.body}</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=suscripcion" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver los planes →</a></p>
    `),
  };
}

export function patientEmailBounced(params: {
  name: string;
  patientName: string;
  patientEmail: string;
  patientPhone?: string | null;
  // "invalida" = la dirección no existe; "no_entregado" = buzón lleno, bloqueo, etc.
  reason?: "invalida" | "no_entregado";
  // Su solicitud/cita ya se canceló sola (el terapeuta no confirmó a tiempo).
  cancelledBySystem?: boolean;
}) {
  const { name, patientName, patientEmail, patientPhone, reason = "invalida", cancelledBySystem = false } = params;
  const why =
    reason === "invalida"
      ? "parece que la dirección no existe o tiene un error"
      : "no pudimos entregarlo (por ejemplo, buzón lleno o bloqueo del proveedor)";
  const phoneLine = patientPhone
    ? `<p>Su teléfono: <strong>${patientPhone}</strong>.</p>`
    : "";
  const cancelledLine = cancelledBySystem
    ? `<p>Su solicitud de cita se canceló sola porque no se confirmó a tiempo, y <strong>no se enteró</strong>: ningún correo le llegó.</p>`
    : `<p>Por eso no recibirá confirmaciones ni recordatorios de su cita por correo.</p>`;
  return {
    subject: cancelledBySystem
      ? `${patientName} no recibió el aviso de su cita: contáctala por otro medio`
      : `El correo de ${patientName} no llegó: contáctalo por otro medio`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>El correo <strong>${patientEmail}</strong> de <strong>${patientName}</strong> rebotó: ${why}.</p>
      ${cancelledLine}
      ${phoneLine}
      <p>Si ya es tu paciente, lo mejor es que la contactes tú (llamada o WhatsApp) para confirmar su correo y reagendar. Si llegó por tu perfil de Lemy y no la conoces, escríbenos a <a href="mailto:hola@lemy.mx" style="color: #21382b;">hola@lemy.mx</a> y la contactamos nosotros. Si no puedes atenderla, recomiéndanos a otro terapeuta y se lo sugerimos.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mis citas →</a></p>
    `),
  };
}

export function appointmentRescheduledTherapist(params: { name: string; patientName: string; newWhenLabel: string }) {
  const { name, patientName, newWhenLabel } = params;
  return {
    subject: `Reprogramamos tu cita con ${patientName}: ${newWhenLabel}`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Tu cita con <strong>${patientName}</strong> quedó reprogramada para el <strong>${newWhenLabel}</strong>. Ya le avisamos a tu paciente del nuevo horario.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard?tab=citas" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mis citas →</a></p>
    `),
  };
}

// Alerta interna al equipo de Lemy (no pasa por dispatch(): el destinatario
// es la bandeja del equipo, notificaciones@lemy.mx — a petición de Gustavo,
// no un perfil de usuario dentro de la plataforma — así que no tiene
// sentido pasar por el chequeo de preferencias/canal de un usuario). Se
// manda cada vez que un terapeuta sube o vuelve a subir sus documentos de
// verificación, para que el equipo sepa que hay algo pendiente de revisar
// sin tener que entrar a checar el panel de admin a cada rato.
export function internalVerificationSubmitted(params: { therapistName: string; therapistId: string }) {
  const { therapistName, therapistId } = params;
  return {
    subject: `Documentos de verificación nuevos — ${therapistName}`,
    html: wrap(`
      <p>${therapistName} (id ${therapistId}) subió documentos de verificación y están pendientes de revisión.</p>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard/admin?tab=usuarios" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ir a revisar →</a></p>
    `),
  };
}

// Resumen mensual: el día 1 de cada mes, a todo terapeuta con suscripción
// activa, con lo que pasó en el mes que acaba de cerrar (a petición de
// Gustavo 2026-09-27 — el noveno hueco identificado en el inventario de
// notificaciones, el único que se dejó pendiente a propósito hasta ahora).
// pctChange viene ya calculado (null cuando el mes anterior fue 0, para no
// mostrar un "+∞%" sin sentido).
function pctChangeLabel(pct: number | null): string {
  if (pct === null) return "";
  const sign = pct > 0 ? "+" : "";
  return ` <span style="color: ${pct >= 0 ? "#21382b" : "#8B978F"};">(${sign}${pct}% vs. mes anterior)</span>`;
}

export function monthlySummary(params: {
  name: string;
  monthLabel: string; // ej. "agosto 2026"
  income: number;
  incomePctChange: number | null;
  consultations: number;
  consultationsPctChange: number | null;
  newPatients: number;
  cancellations: number;
  reviewsCount: number;
  reviewsAvgRating: number | null;
}) {
  const {
    name,
    monthLabel,
    income,
    incomePctChange,
    consultations,
    consultationsPctChange,
    newPatients,
    cancellations,
    reviewsCount,
    reviewsAvgRating,
  } = params;
  return {
    subject: `Tu resumen de ${monthLabel} en Lemy`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>
      <p>Así te fue en <strong>${monthLabel}</strong>:</p>
      <table role="presentation" style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #E4E9DF; color: #3E4B44;">Ingresos</td>
          <td style="padding: 10px 0; border-bottom: 1px solid #E4E9DF; text-align: right; font-weight: 600; color: #21382b;">$${Math.round(income)} MXN${pctChangeLabel(incomePctChange)}</td>
        </tr>
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #E4E9DF; color: #3E4B44;">Consultas atendidas</td>
          <td style="padding: 10px 0; border-bottom: 1px solid #E4E9DF; text-align: right; font-weight: 600; color: #21382b;">${consultations}${pctChangeLabel(consultationsPctChange)}</td>
        </tr>
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #E4E9DF; color: #3E4B44;">Pacientes nuevos</td>
          <td style="padding: 10px 0; border-bottom: 1px solid #E4E9DF; text-align: right; font-weight: 600; color: #21382b;">${newPatients}</td>
        </tr>
        <tr>
          <td style="padding: 10px 0; border-bottom: 1px solid #E4E9DF; color: #3E4B44;">Cancelaciones</td>
          <td style="padding: 10px 0; border-bottom: 1px solid #E4E9DF; text-align: right; font-weight: 600; color: #21382b;">${cancellations}</td>
        </tr>
        <tr>
          <td style="padding: 10px 0; color: #3E4B44;">Reseñas recibidas</td>
          <td style="padding: 10px 0; text-align: right; font-weight: 600; color: #21382b;">${reviewsCount}${reviewsAvgRating !== null ? ` (prom. ${reviewsAvgRating.toFixed(1)}★)` : ""}</td>
        </tr>
      </table>
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/dashboard" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Ver mi panel →</a></p>
    `),
  };
}

// Recordatorio de onboarding sin terminar (a la hora, a las 24 h y a las 36 h del
// registro). El tono sube poco a poco, sin presionar.
export function onboardingNudge(params: {
  name: string;
  isTherapist: boolean;
  doneCount?: number;
  totalCount?: number;
  nextLabel?: string;
  stage: 1 | 2 | 3;
}) {
  const { name, isTherapist, doneCount, totalCount, nextLabel, stage } = params;
  const first = name.split(" ")[0] || "";
  const progress =
    isTherapist && totalCount
      ? `<p>Llevas <strong>${doneCount} de ${totalCount} pasos</strong>${nextLabel ? `; el siguiente es: <em>${nextLabel}</em>` : ""}. Te toma unos minutos.</p>`
      : "";
  const subjects = isTherapist
    ? [
        "Tu perfil en Lemy quedó a medias: termínalo en unos minutos",
        "Tu perfil en Lemy sigue esperándote",
        "Último recordatorio: termina tu perfil y empieza a recibir pacientes",
      ]
    : [
        "Te falta un último paso para agendar tu sesión",
        "Tu cuenta de Lemy está casi lista",
        "Cuando quieras, termina tu cuenta de Lemy y agenda tu sesión",
      ];
  const intro = isTherapist
    ? [
        "Empezaste a crear tu perfil de terapeuta en Lemy y quedó a medias. Mientras no lo termines, tu perfil no puede aparecer en el buscador ni recibir pacientes.",
        "Tu perfil de terapeuta en Lemy sigue sin terminar. Cada paso que completas te acerca a aparecer en el buscador y recibir tus primeros pacientes.",
        "Este es nuestro último recordatorio: tu perfil de Lemy está a pocos pasos de quedar listo. Termínalo cuando te acomode y empieza a recibir pacientes.",
      ]
    : [
        "Creaste tu cuenta en Lemy y falta un último paso para poder agendar tu primera sesión. Son solo unas preguntas rápidas.",
        "Tu cuenta de Lemy está casi lista: con unas preguntas rápidas puedes agendar tu primera sesión con un terapeuta verificado.",
        "Cuando estés listo, termina tu cuenta de Lemy y agenda tu primera sesión. Estamos aquí para acompañarte.",
      ];
  return {
    subject: subjects[stage - 1],
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola${first ? `, ${first}` : ""}</h1>
      <p>${intro[stage - 1]}</p>
      ${progress}
      <p style="margin: 24px 0 0;"><a href="https://lemy.mx/bienvenida" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Continuar donde me quedé →</a></p>
      <p style="font-size: 13px; color: #7C877F;">Si necesitas ayuda, responde a este correo.</p>
    `),
  };
}
