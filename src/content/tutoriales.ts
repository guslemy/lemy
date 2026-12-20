// Lista de video-tutoriales de Lemy. `url: null` = pendiente de grabar: mientras no tenga URL, el
// checklist y los correos NO muestran el botón "Ver video". Cuando grabes uno, pega aquí su URL y
// aparece solo en todos los lugares donde se use (tarjeta del panel y correos).
//
// `usadoEn` indica dónde se mostrará el video para saber qué falta grabar y para qué.

export type Tutorial = {
  key: string;
  titulo: string;
  audiencia: "terapeutas" | "pacientes";
  url: string | null;
  usadoEn: string;
};

export const TUTORIALES: Tutorial[] = [
  { key: "pacientes-agendar", titulo: "Cómo agendar tu primera cita en Lemy", audiencia: "pacientes", url: process.env.NEXT_PUBLIC_TUTORIAL_PACIENTES_URL || null, usadoEn: "Invitaciones a pacientes (correo y WhatsApp)" },
  { key: "compartir-enlace", titulo: "Comparte tu página de reservas (WhatsApp, redes e historias)", audiencia: "terapeutas", url: null, usadoEn: "Checklist: Compartir tu enlace" },
  { key: "conectar-calendar", titulo: "Conecta tu Google Calendar", audiencia: "terapeutas", url: null, usadoEn: "Checklist: Conectar Google Calendar" },
  { key: "invitar-pacientes", titulo: "Invita a tus pacientes a agendar contigo", audiencia: "terapeutas", url: null, usadoEn: "Checklist: Invitar a tus pacientes" },
  { key: "importar-pacientes", titulo: "Importa tus pacientes desde AgendaPro o Doctoralia", audiencia: "terapeutas", url: null, usadoEn: "Mis pacientes (sin pacientes)" },
  { key: "cobros-tarjeta", titulo: "Activa los cobros con tarjeta (Stripe)", audiencia: "terapeutas", url: null, usadoEn: "Checklist: Cobros con tarjeta" },
  { key: "verificacion", titulo: "Verifica tu cédula e identidad", audiencia: "terapeutas", url: null, usadoEn: "Correos de atorados: sin documentos" },
  { key: "disponibilidad", titulo: "Configura tu disponibilidad y bloquea fechas", audiencia: "terapeutas", url: null, usadoEn: "Correos de atorados y festivos" },
  { key: "expediente", titulo: "El expediente clínico digital", audiencia: "terapeutas", url: null, usadoEn: "Futuro: correo de activación" },
  { key: "instalar-app", titulo: "Instala Lemy en tu celular", audiencia: "terapeutas", url: null, usadoEn: "Futuro: checklist" },
];

export function tutorialUrl(key: string): string | null {
  return TUTORIALES.find((t) => t.key === key)?.url ?? null;
}
