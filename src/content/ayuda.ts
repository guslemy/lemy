// Centro de ayuda de Lemy: artículos y preguntas frecuentes. Todo el contenido vive aquí para editarlo
// sin tocar componentes. `slug` es la URL (/ayuda/<slug>); los botones de ayuda dentro del panel
// apuntan a estos slugs.
export type AyudaArticulo = {
  slug: string;
  categoria: "Empezar" | "Agenda y citas" | "Cobros" | "Pacientes y expedientes" | "Cuenta y plan";
  para: "terapeutas" | "pacientes";
  titulo: string;
  resumen: string;
  pasos?: string[];
  cuerpo: string[];
};

export const AYUDA_ARTICULOS: AyudaArticulo[] = [
  {
    slug: "primeros-pasos-terapeutas",
    categoria: "Empezar",
    para: "terapeutas",
    titulo: "Cómo dejar tu perfil listo para recibir pacientes",
    resumen: "El orden recomendado para configurar tu cuenta en unos 15 minutos.",
    pasos: [
      "Completa tu perfil: foto, presentación, especialidades, enfoque y formación.",
      "Define tus tarifas y modalidad (en línea, presencial o ambas).",
      "Configura tu disponibilidad semanal: los días y horas en que atiendes.",
      "Sube tu cédula profesional, título e identificación oficial para la verificación.",
      "Conecta tu Google Calendar (opcional, pero recomendado) para evitar choques de horario.",
      "Comparte tu página personal (lemy.mx/tu-nombre) por WhatsApp o en tus redes.",
    ],
    cuerpo: [
      "Tu perfil se muestra en el buscador cuando el equipo de Lemy verifica tus documentos. La revisión suele tardar uno o dos días hábiles; mientras tanto puedes compartir tu página directamente.",
      "Puedes avanzar por partes: el asistente de configuración recuerda en qué paso vas.",
    ],
  },
  {
    slug: "verificacion-de-perfil",
    categoria: "Empezar",
    para: "terapeutas",
    titulo: "Verificación de cédula: qué subir y cuánto tarda",
    resumen: "Documentos necesarios y qué significa la insignia de perfil verificado.",
    pasos: [
      "Entra a tu perfil y busca la sección de verificación.",
      "Sube la foto o PDF de tu cédula profesional, tu título y una identificación oficial.",
      "Espera la revisión del equipo de Lemy; te avisamos por correo cuando esté lista.",
    ],
    cuerpo: [
      "Los documentos son confidenciales: solo los ve el equipo de verificación de Lemy, nunca tus pacientes.",
      "Si algo no se ve bien o falta, te indicamos qué corregir y puedes volver a subirlo. Los perfiles sin verificar no aparecen en el buscador.",
    ],
  },
  {
    slug: "configurar-disponibilidad",
    categoria: "Agenda y citas",
    para: "terapeutas",
    titulo: "Configurar tu disponibilidad, duración de sesión y descansos",
    resumen: "Cómo define Lemy los horarios que ven tus pacientes.",
    pasos: [
      "Abre la pestaña Disponibilidad de tu panel.",
      "Activa los días que atiendes y agrega uno o varios bloques de horario por día.",
      "Elige la duración de tu sesión (por ejemplo, 50 minutos) y el descanso entre citas.",
      "Define con cuánta anticipación pueden reservar y hasta cuánto a futuro.",
    ],
    cuerpo: [
      "Los horarios que se ofrecen avanzan de acuerdo con la duración de la sesión más el descanso. Por ejemplo, sesiones de 50 minutos con 10 de descanso dan un horario cada 60 minutos; la cita dura 50 minutos y el descanso es para cerrar la sesión.",
      "Para vacaciones o días libres puntuales usa «Bloquear fechas» en la misma pestaña. Si conectaste Google Calendar, también puedes bloquear tiempo directo desde Google.",
    ],
  },
  {
    slug: "conectar-google-calendar",
    categoria: "Agenda y citas",
    para: "terapeutas",
    titulo: "Conectar Google Calendar",
    resumen: "Qué hace la conexión, qué permisos pide y cómo desconectarla.",
    pasos: [
      "Al iniciar sesión con Google, acepta el permiso de Calendar, o conéctalo desde tu perfil.",
      "Al confirmarse una cita, Lemy crea el evento en tu calendario con el link de Google Meet si es en línea.",
      "Lemy revisa solo si estás ocupado (sin ver título ni detalles) para no ofrecer horarios donde ya tienes algo.",
    ],
    cuerpo: [
      "En el plan Gestiona la conexión es en los dos sentidos: si mueves la hora de una cita desde Google, Lemy la reprograma y avisa a tu paciente (con un aviso si el nuevo horario choca con otra cita). Si borras el evento, Lemy no cancela la cita sola: te pide decidir desde la pestaña Citas.",
      "Puedes revocar el acceso en cualquier momento desde tu cuenta de Google. Si se desconecta, Lemy te avisa para que lo vuelvas a conectar.",
    ],
  },
  {
    slug: "citas-confirmar-cancelar-reagendar",
    categoria: "Agenda y citas",
    para: "terapeutas",
    titulo: "Confirmar, reagendar y cancelar citas",
    resumen: "Qué pasa con el paciente y con el pago en cada caso.",
    pasos: [
      "Entra a la pestaña Citas para ver solicitudes y próximas sesiones.",
      "Para mover una cita, usa «Reagendar»: el paciente recibe el nuevo horario por correo.",
      "Para cancelarla, usa «Cancelar»: se avisa al paciente.",
    ],
    cuerpo: [
      "Si el paciente pagó con tarjeta y tú cancelas, el reembolso es completo y lo gestiona Lemy por ti. Si el paciente cancela con 24 horas o más de anticipación, también se le reembolsa; con menos tiempo, no.",
      "Si prefieres tus propias reglas de cancelación, puedes agregar el enlace de tu política en tu perfil; en ese caso los reembolsos los gestionas tú.",
    ],
  },
  {
    slug: "cobrar-con-tarjeta",
    categoria: "Cobros",
    para: "terapeutas",
    titulo: "Cobrar tus consultas con tarjeta (plan Gestiona)",
    resumen: "Cómo conectar tu cuenta de Stripe y cuándo recibes tu dinero.",
    pasos: [
      "En la pestaña de Cobros, inicia la conexión con Stripe.",
      "Completa los datos que Stripe solicita (identidad y cuenta bancaria para tus depósitos).",
      "Cuando Stripe confirme tu cuenta, tus pacientes podrán pagar con tarjeta al agendar.",
    ],
    cuerpo: [
      "Stripe deposita en tu banco: los primeros pagos tardan alrededor de 7 días y después normalmente 3 días hábiles. Lemy cobra una comisión pequeña por transacción, además de la de Stripe.",
      "El paciente recibe su recibo por correo y tú un aviso por cada pago. También puedes seguir cobrando en efectivo o por transferencia fuera de Lemy.",
    ],
  },
  {
    slug: "expediente-y-notas",
    categoria: "Pacientes y expedientes",
    para: "terapeutas",
    titulo: "Expediente clínico y notas de sesión (plan Gestiona)",
    resumen: "Qué incluye el expediente y cómo se protege.",
    pasos: [
      "Abre Mis pacientes y elige a la persona.",
      "Completa su ficha, historia clínica y notas de cada sesión.",
      "Puedes subir documentos y consentimientos informados.",
    ],
    cuerpo: [
      "El contenido clínico se guarda cifrado y solo tú puedes verlo. Eres responsable de su resguardo conforme a la NOM-004-SSA3-2012, que pide conservar el expediente al menos 5 años.",
    ],
  },
  {
    slug: "exportar-expedientes",
    categoria: "Pacientes y expedientes",
    para: "terapeutas",
    titulo: "Descargar tu historial y los expedientes de tus pacientes",
    resumen: "Puedes llevarte tus datos cuando quieras, en cualquier plan.",
    pasos: [
      "Para un paciente: abre su ficha y descarga su expediente en PDF.",
      "Para todos: en Mis pacientes pulsa «Descargar todo mi historial (Excel)».",
    ],
    cuerpo: [
      "El Excel trae pacientes, historia clínica, citas, notas de sesión y evaluaciones. Contiene datos sensibles: guárdalo en un lugar seguro. No necesitas cancelar tu cuenta para descargarlo.",
    ],
  },
  {
    slug: "importar-pacientes",
    categoria: "Pacientes y expedientes",
    para: "terapeutas",
    titulo: "Importar tus pacientes desde otra agenda",
    resumen: "Trae tu lista de pacientes de AgendaPro, Doctoralia u otras plataformas.",
    pasos: [
      "En Mis pacientes, pulsa «Importar pacientes de otra agenda».",
      "Sube el archivo (Excel o CSV) que descargaste de tu plataforma anterior.",
      "Revisa la vista previa, corrige lo que haga falta y confirma.",
    ],
    cuerpo: [
      "Los pacientes importados no reciben ningún aviso de Lemy hasta que activan su cuenta, y puedes invitarlos desde tu panel. Detectamos duplicados para no repetir contactos.",
    ],
  },
  {
    slug: "plan-empieza-vs-gestiona",
    categoria: "Cuenta y plan",
    para: "terapeutas",
    titulo: "Diferencias entre los planes Empieza y Gestiona",
    resumen: "Qué incluye cada plan y cómo funciona la prueba gratuita.",
    cuerpo: [
      "Empieza: perfil en el buscador, tu página personal, solicitudes de pacientes, conexión con Google Calendar (creamos eventos y revisamos tu disponibilidad), reseñas, recordatorios por correo y panel con resumen mensual.",
      "Gestiona: todo lo de Empieza, más expediente clínico digital, Google Calendar en ambos sentidos, cobro con tarjeta al agendar y, próximamente, recordatorios por WhatsApp.",
      "Tienes 15 días de prueba. Si eliges tu plan durante la prueba, no se te cobra hasta que termine y puedes cancelar antes sin costo.",
    ],
  },
  {
    slug: "cancelar-suscripcion",
    categoria: "Cuenta y plan",
    para: "terapeutas",
    titulo: "Cambiar de plan o cancelar tu suscripción",
    resumen: "Qué pasa con tus citas y tu perfil.",
    pasos: [
      "Abre la pestaña Suscripción de tu panel.",
      "Elige cambiar de plan o cancelar; te mostraremos opciones como pausar.",
    ],
    cuerpo: [
      "Al cancelar conservas tu plan hasta el final del periodo ya pagado y tus citas ya agendadas se mantienen. Tus datos y expedientes puedes descargarlos en cualquier momento.",
    ],
  },
  {
    slug: "reservar-cita-paciente",
    categoria: "Empezar",
    para: "pacientes",
    titulo: "Cómo reservar tu primera cita",
    resumen: "De buscar a terapeuta hasta recibir tu confirmación.",
    pasos: [
      "Busca terapeutas por especialidad o responde el test de afinidad si no sabes por dónde empezar.",
      "Entra al perfil del terapeuta, elige un horario disponible y la modalidad.",
      "Confirma tu reserva. Si el terapeuta cobra con tarjeta, pagas en ese momento.",
      "Recibirás la confirmación por correo con la invitación para tu calendario.",
    ],
    cuerpo: [
      "Los terapeutas con insignia de «Cédula verificada» son profesionales cuyos documentos fueron revisados por Lemy.",
    ],
  },
  {
    slug: "cancelar-cita-paciente",
    categoria: "Agenda y citas",
    para: "pacientes",
    titulo: "Cancelar o cambiar mi cita (pacientes)",
    resumen: "Reembolsos y plazos.",
    pasos: ["Entra a Mis citas.", "Elige la cita y pulsa cancelar."],
    cuerpo: [
      "Si pagaste con tarjeta y cancelas con 24 horas o más de anticipación, se te reembolsa el pago. Con menos tiempo no aplica reembolso, salvo que el terapeuta cancele: en ese caso el reembolso es completo.",
      "Si necesitas cambiar el horario, contacta a tu terapeuta; también puede reagendarla desde su panel.",
    ],
  },
];

export type AyudaFaq = { pregunta: string; respuesta: string; para: "terapeutas" | "pacientes" | "ambos" };

export const AYUDA_FAQ: AyudaFaq[] = [
  { para: "terapeutas", pregunta: "¿Cuánto cuesta Lemy?", respuesta: "Tienes 15 días de prueba. Después puedes elegir el plan Empieza o Gestiona; los precios actuales están en la pestaña Suscripción de tu panel." },
  { para: "terapeutas", pregunta: "¿Por qué mi perfil no aparece en el buscador?", respuesta: "Para aparecer necesitas tener el perfil completo, un plan o prueba activos y tu cédula verificada. Revisa el asistente de configuración en tu panel para ver qué falta." },
  { para: "terapeutas", pregunta: "¿Cuánto tarda la verificación de mi cédula?", respuesta: "Normalmente uno o dos días hábiles. Te avisamos por correo; si hay que corregir algo te decimos qué." },
  { para: "terapeutas", pregunta: "¿Puedo cobrar en efectivo o por transferencia?", respuesta: "Sí. Lemy no te obliga a cobrar con tarjeta. El cobro con tarjeta al agendar es una función del plan Gestiona." },
  { para: "terapeutas", pregunta: "¿Cuándo recibo mi dinero de los pagos con tarjeta?", respuesta: "Stripe lo deposita en tu banco: los primeros pagos tardan alrededor de 7 días y después normalmente 3 días hábiles." },
  { para: "terapeutas", pregunta: "¿Quién hace los reembolsos?", respuesta: "Con las reglas de Lemy, Lemy se encarga de los reembolsos de pagos con tarjeta. Si usas tu propia política de cancelación, los gestionas tú." },
  { para: "terapeutas", pregunta: "¿Qué pasa si borro una cita desde Google Calendar?", respuesta: "En el plan Gestiona, Lemy no la cancela sola: te avisa y en la pestaña Citas decides si cancelarla (se avisa al paciente) o conservarla." },
  { para: "terapeutas", pregunta: "¿Puedo llevarme mis datos si dejo Lemy?", respuesta: "Sí, en cualquier momento y en cualquier plan: puedes descargar el historial completo en Excel o el expediente de cada paciente en PDF." },
  { para: "terapeutas", pregunta: "¿Mis pacientes pueden ver mis notas?", respuesta: "No. Las notas y el expediente clínico solo los ves tú, y se guardan cifrados." },
  { para: "pacientes", pregunta: "¿Cómo sé que el terapeuta es profesional?", respuesta: "Busca la insignia «Cédula verificada»: significa que Lemy revisó su cédula, título e identificación." },
  { para: "pacientes", pregunta: "¿Puedo cancelar y que me devuelvan mi pago?", respuesta: "Si pagaste con tarjeta y cancelas con 24 horas o más de anticipación, sí. Si el terapeuta cancela, el reembolso es completo." },
  { para: "pacientes", pregunta: "No me llegó el correo de confirmación, ¿qué hago?", respuesta: "Revisa tu carpeta de spam. Si el correo está mal escrito, tu terapeuta puede ayudarte a corregirlo. También puedes ver tu cita en la sección Mis citas." },
  { para: "pacientes", pregunta: "¿Mi información es privada?", respuesta: "Sí. Tus datos se usan solo para gestionar tus citas; consulta el Aviso de Privacidad para más detalle." },
  { para: "ambos", pregunta: "¿Cómo contacto al equipo de Lemy?", respuesta: "Escríbenos a hola@lemy.mx y te respondemos lo antes posible." },
];
