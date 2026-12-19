// Correo de invitación a un paciente importado (ver lib/patient-invitations.ts).

import { wrap } from "./emailTemplates";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Felicitación de cumpleaños (ver lib/birthdays.ts). Cálida y breve, sin ofertas ni pedir nada.
export function birthdayGreeting(params: { firstName: string; role: "therapist" | "patient" }) {
  const { firstName, role } = params;
  const hi = firstName ? `, ${esc(firstName)}` : "";
  return {
    subject: firstName ? `Feliz cumpleaños, ${firstName}` : "Feliz cumpleaños de parte de Lemy",
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">¡Feliz cumpleaños${hi}!</h1>
      ${
        role === "therapist"
          ? `<p>Hoy en Lemy queremos agradecerte por el cuidado y la dedicación con la que acompañas a tus pacientes. Ojalá tengas un día lleno de calma y de cosas buenas para ti.</p>`
          : `<p>Hoy es tu día y en Lemy queremos desearte un año lleno de calma, buenos momentos y todo lo que necesitas para sentirte bien. Cuidarte también es motivo de celebrar.</p>`
      }
      <p style="margin-top: 18px;">Con cariño,<br />el equipo de Lemy</p>
    `),
  };
}

// Invitación a agendar para alguien que YA tiene cuenta en Lemy: no hay nada que activar, solo
// llega directo al perfil del terapeuta (y si no ha iniciado sesión, Lemy se la pide al reservar).
export function bookingInvitation(params: {
  patientName?: string | null;
  therapistName: string;
  therapistUrl: string;
  tutorialUrl?: string | null;
}) {
  const { patientName, therapistName, therapistUrl, tutorialUrl } = params;
  const first = (patientName ?? "").trim().split(" ")[0];
  return {
    subject: `${therapistName} te ha invitado a agendar tu consulta en Lemy`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola${first ? `, ${esc(first)}` : ""}</h1>
      <p><strong>${esc(therapistName)}</strong> te ha invitado a agendar tu consulta en Lemy.</p>
      <p>Entra a su perfil, elige el día y la hora que mejor te acomoden y confirma tu solicitud.</p>
      <p style="margin: 24px 0 0;"><a href="${therapistUrl}" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Agendar mi consulta con ${esc(therapistName)} →</a></p>
      ${tutorialUrl ? `<p style="margin-top: 18px; font-size: 14px;">¿Primera vez agendando? Mira este video corto: <a href="${tutorialUrl}" style="color: #21382b;">ver el video</a>.</p>` : ""}
      <p style="margin-top: 22px; font-size: 13px; color: #7C877F;">Si no reconoces a este terapeuta, ignora este mensaje; no pasará nada. Para cualquier duda, escríbenos a <a href="mailto:hola@lemy.mx" style="color: #8B978F;">hola@lemy.mx</a>.</p>
    `),
  };
}

export function patientInvitation(params: {
  patientName: string;
  therapistName: string;
  activationUrl: string;
  therapistUrl?: string | null;
  tutorialUrl?: string | null;
}) {
  const { patientName, therapistName, activationUrl, therapistUrl, tutorialUrl } = params;
  return {
    subject: `${therapistName} te ha invitado a agendar tu consulta en Lemy`,
    html: wrap(`
      <h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${esc(patientName)}</h1>
      <p><strong>${esc(therapistName)}</strong> te ha invitado a agendar tu consulta en Lemy.</p>
      <p>Con tu cuenta puedes ver tus citas, agendar y reagendar sesiones, recibir recordatorios y pagar con tarjeta si tu terapeuta lo ofrece.</p>
      <p style="margin: 24px 0 0;"><a href="${activationUrl}" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Agendar mi consulta con ${esc(therapistName)} →</a></p>
      ${
        therapistUrl
          ? `<p style="margin-top: 18px; font-size: 14px;">Este es el perfil de ${esc(therapistName)}, por si quieres guardarlo: <a href="${therapistUrl}" style="color: #21382b;">${therapistUrl.replace(/^https?:\/\//, "")}</a></p>`
          : ""
      }
      ${tutorialUrl ? `<p style="font-size: 14px;">¿Primera vez? Mira este video corto que te explica cómo agendar: <a href="${tutorialUrl}" style="color: #21382b;">ver el video</a>.</p>` : ""}
      <p style="margin-top: 22px; font-size: 13px; color: #7C877F;">Si no reconoces a este terapeuta, o no quieres una cuenta, ignora este mensaje; no se activará nada. Para que eliminemos tus datos, escríbenos a <a href="mailto:hola@lemy.mx" style="color: #8B978F;">hola@lemy.mx</a>.</p>
    `),
  };
}
