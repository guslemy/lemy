// Centro de ayuda de Lemy: artículos y preguntas frecuentes, separados por público (terapeutas / pacientes).
// Todo el contenido vive aquí para editarlo sin tocar componentes.
//
// URLs: /ayuda  →  /ayuda/terapeutas  y  /ayuda/pacientes  →  /ayuda/<público>/<slug>
// Los slugs viejos (cuando existían en /ayuda/<slug>) se listan en `slugsAntiguos` y redirigen (301).
//
// Formato de texto en `pasos`, `cuerpo` y respuestas:
//  - "## Título" al inicio de un párrafo del cuerpo = subtítulo (h2).
//  - [texto](/ruta) = enlace interno; [texto](https://...) = enlace externo; **negritas**.
//
// Reglas de contenido: cada dato debe coincidir con lo que hace el producto (revisar contra el código
// cuando cambie algo: planes, verificación, cobros, Google Calendar). Cada artículo responde UNA búsqueda.

export type Publico = "terapeutas" | "pacientes";

export type AyudaArticulo = {
  slug: string;
  slugsAntiguos?: string[];
  publico: Publico;
  categoria: string;
  /** Título visible (H1): natural y descriptivo. */
  titulo: string;
  /** Título de la pestaña / Google (≈55 caracteres; el sitio agrega « — Lemy»). */
  seoTitulo: string;
  /** Meta descripción y resumen del listado (≈150 caracteres). */
  resumen: string;
  pasos?: string[];
  cuerpo: string[];
  faq?: { pregunta: string; respuesta: string }[];
  /** slugs de artículos del mismo público para "Te puede interesar". */
  relacionados?: string[];
};

export const AYUDA_ACTUALIZADO = "2026-12-19";

export const PUBLICO_INFO: Record<Publico, { nombre: string; titulo: string; descripcion: string; categorias: string[] }> = {
  terapeutas: {
    nombre: "Terapeutas",
    titulo: "Ayuda para terapeutas y psicólogos",
    descripcion:
      "Guías paso a paso para configurar tu perfil, tu agenda, tus cobros y tus expedientes en Lemy, con respuestas a las dudas más comunes.",
    categorias: ["Empezar", "Agenda y citas", "Cobros", "Pacientes y expedientes", "Cuenta y plan"],
  },
  pacientes: {
    nombre: "Pacientes",
    titulo: "Ayuda para pacientes",
    descripcion:
      "Cómo elegir psicólogo o terapeuta, agendar tu cita, pagar tu sesión y qué hacer si algo cambia, explicado paso a paso.",
    categorias: ["Elegir a tu terapeuta", "Agendar y pagar", "Tu cita", "Tu cuenta"],
  },
};

const LINEA_VIDA =
  "Si estás en crisis o piensas en hacerte daño, no esperes a una cita: llama a la Línea de la Vida al 800 911 2000 (gratuita, 24 horas) o al 911.";

export const AYUDA_ARTICULOS: AyudaArticulo[] = [
  // ───────────────────────── TERAPEUTAS ─────────────────────────
  {
    slug: "configurar-perfil-terapeuta-lemy",
    slugsAntiguos: ["primeros-pasos-terapeutas"],
    publico: "terapeutas",
    categoria: "Empezar",
    titulo: "Cómo configurar tu perfil de terapeuta en Lemy: guía paso a paso (unos 25 minutos)",
    seoTitulo: "Configura tu perfil de terapeuta en Lemy: guía",
    resumen:
      "El asistente de configuración de Lemy, paso por paso: perfil, disponibilidad, plan y verificación de cédula. Tarda unos 25 minutos y puedes avanzar por partes.",
    pasos: [
      "**Cuéntanos cómo llegaste a Lemy** y qué buscas. Son dos preguntas rápidas.",
      "**Perfil básico:** tu nombre, tu profesión y tu ciudad.",
      "**Google Calendar (opcional, recomendado):** para crear los eventos de tus citas y evitar choques de horario. Detalles en [Conecta tu Google Calendar](/ayuda/terapeutas/conectar-google-calendar-terapeutas).",
      "**Presentación:** tu foto, una frase corta y una breve biografía. Es lo primero que ve quien te busca.",
      "**Enfoque:** tus especialidades, tus enfoques terapéuticos y a quién atiendes. Con esto aparecerás en los filtros del buscador y en el [test de afinidad](/test).",
      "**Formación:** tu número de cédula profesional y tu universidad.",
      "**Modalidad y tarifas:** si atiendes en línea, presencial o ambas, y cuánto cobras. Aquí mismo puedes dejar listos tus otros servicios.",
      "**Redes y contacto:** tu WhatsApp, para que Lemy y tus pacientes puedan contactarte.",
      "**Disponibilidad:** tus días, tus horarios, la duración de tus sesiones y con cuánta anticipación te pueden reservar. Sin esto nadie puede agendar contigo. Guía: [Configura tu disponibilidad](/ayuda/terapeutas/configurar-disponibilidad-horarios).",
      "**Plan (opcional):** tu prueba gratis de 15 días es con el plan Empieza. Para probar Gestiona, suscríbete: el cargo se hace hasta que terminen tus 15 días. Compara en [Planes Empieza y Gestiona](/ayuda/terapeutas/planes-empieza-y-gestiona).",
      "**Cobros con tarjeta (opcional, solo plan Gestiona):** conecta Stripe para que tus pacientes paguen al agendar. Guía: [Cobrar con tarjeta](/ayuda/terapeutas/cobrar-consultas-con-tarjeta).",
      "**Verificación:** sube tu cédula y una identificación oficial. Guía: [Verificación de cédula](/ayuda/terapeutas/verificacion-cedula-profesional).",
    ],
    cuerpo: [
      "## ¿Cuándo aparece mi perfil?",
      "Tu perfil y tu página personal (lemy.mx/tu-nombre) **no son públicos hasta que el equipo de Lemy verifica tus documentos**. La revisión normalmente tarda uno o dos días hábiles y te avisamos por correo. Mientras tanto puedes terminar de configurar todo lo demás.",
      "Puedes avanzar por partes: el asistente recuerda en qué paso vas y qué falta. Si tu perfil no aparece cuando esperabas, revisa [esta lista](/ayuda/terapeutas/perfil-no-aparece-en-el-buscador).",
    ],
    faq: [
      {
        pregunta: "¿Cuánto tarda configurar mi cuenta de terapeuta en Lemy?",
        respuesta:
          "Unos 25 minutos si tienes a la mano tu cédula, una identificación oficial, una foto y tus tarifas. Puedes hacerlo en varias sesiones.",
      },
      {
        pregunta: "¿Tengo que pagar para empezar?",
        respuesta:
          "No. Tienes 15 días de prueba gratis con el plan Empieza. Si eliges un plan durante la prueba, no se te cobra hasta que termine.",
      },
    ],
    relacionados: [
      "verificacion-cedula-profesional",
      "configurar-disponibilidad-horarios",
      "compartir-tu-pagina-de-reservas",
      "planes-empieza-y-gestiona",
    ],
  },
  {
    slug: "verificacion-cedula-profesional",
    slugsAntiguos: ["verificacion-de-perfil"],
    publico: "terapeutas",
    categoria: "Empezar",
    titulo: "Verificación de cédula profesional en Lemy: qué documentos subir y cuánto tarda",
    seoTitulo: "Verificación de cédula profesional en Lemy",
    resumen:
      "Qué documentos pide Lemy para verificar tu perfil (cédula e identificación), cuánto tarda la revisión y qué pasa mientras tanto.",
    pasos: [
      "Entra a **Editar perfil** y abre la sección **Documentos de verificación**.",
      "Sube la foto o PDF de tu **cédula profesional** y de una **identificación oficial** vigente.",
      "Opcional: sube también tu **título**. No es obligatorio.",
      "Espera la revisión del equipo de Lemy. Te avisamos por correo cuando esté lista.",
    ],
    cuerpo: [
      "## Qué revisamos",
      "Que tus documentos sean **válidos y estén vigentes**. Si algo no se ve bien o falta, te indicamos exactamente qué corregir y puedes volver a subirlo.",
      "## Cuánto tarda",
      "Normalmente uno o dos días hábiles.",
      "## Qué pasa mientras esperas",
      "Mientras tu perfil no esté verificado, **no aparece en el buscador y tu página personal tampoco es pública**. Puedes seguir configurando tu cuenta, tu disponibilidad y tus tarifas para que todo esté listo cuando te verifiquemos.",
      "## Qué ven tus pacientes",
      "Nada de tus documentos. Solo ven la insignia **«Cédula verificada»** en tu perfil. Tus documentos los ve únicamente el equipo de verificación de Lemy.",
      "Para saber cómo explicamos la insignia a quien te busca, mira [¿Qué significa «Cédula verificada»?](/ayuda/pacientes/cedula-verificada-que-significa).",
    ],
    faq: [
      {
        pregunta: "¿Qué documentos necesito para verificar mi perfil de terapeuta?",
        respuesta:
          "Tu cédula profesional y una identificación oficial vigente. El título es opcional.",
      },
      {
        pregunta: "¿Pueden ver mis documentos mis pacientes?",
        respuesta: "No. Solo el equipo de verificación de Lemy. Tus pacientes únicamente ven la insignia «Cédula verificada».",
      },
    ],
    relacionados: ["invitar-pacientes-a-lemy", "configurar-perfil-terapeuta-lemy", "perfil-no-aparece-en-el-buscador"],
  },
  {
    slug: "configurar-disponibilidad-horarios",
    slugsAntiguos: ["configurar-disponibilidad"],
    publico: "terapeutas",
    categoria: "Agenda y citas",
    titulo: "Configurar tu disponibilidad, la duración de tus sesiones y tus horarios de atención",
    seoTitulo: "Configura tu disponibilidad y horarios en Lemy",
    resumen:
      "Cómo definir los días y horas en que te pueden reservar, la duración de tu sesión, el descanso entre citas y cómo bloquear fechas.",
    pasos: [
      "Abre la pestaña [Disponibilidad](/dashboard?tab=disponibilidad) de tu panel.",
      "Activa los días que atiendes y agrega uno o varios bloques de horario por día (por ejemplo, 10:00 a 14:00 y 16:00 a 19:00).",
      "Elige la **duración de tu sesión** (por ejemplo, 50 minutos) y el **descanso** entre citas.",
      "Define con cuánta **anticipación mínima** pueden reservar y hasta cuánto **a futuro**.",
      "Para vacaciones o días libres puntuales usa **Bloquear fechas**, en la misma pestaña.",
    ],
    cuerpo: [
      "## ¿Cómo se calculan los horarios disponibles para tus pacientes?",
      "Los horarios se generan de acuerdo con la duración de tus sesiones y el tiempo de descanso que, de manera opcional, configures entre consultas. Por ejemplo, si estableces sesiones de 50 minutos con 10 minutos de descanso, se ofrecerá una cita cada 60 minutos. Puedes configurar este intervalo según tus necesidades y dinámica de trabajo.",
      "## Si usas Google Calendar",
      "Lemy no ofrece los horarios en los que ya tienes algo ocupado en Google. Para entender qué se controla desde Lemy y qué desde Google, lee [Cómo manejar tus horarios en Lemy y en Google Calendar](/ayuda/terapeutas/horarios-en-lemy-y-google-calendar).",
    ],
    faq: [
      {
        pregunta: "¿Cómo bloqueo un día de vacaciones en Lemy?",
        respuesta:
          "En la pestaña Disponibilidad, sección Bloquear fechas. Eliges el rango y, mientras dure, no se ofrecen horarios; tus bloques semanales no cambian.",
      },
      {
        pregunta: "¿Puedo atender sin descanso entre citas?",
        respuesta: "Sí. En el descanso hay una opción «Sin descanso, citas seguidas».",
      },
    ],
    relacionados: ["bloquear-fechas-vacaciones-dias-libres", "horarios-en-lemy-y-google-calendar", "conectar-google-calendar-terapeutas"],
  },
  {
    slug: "bloquear-fechas-vacaciones-dias-libres",
    publico: "terapeutas",
    categoria: "Agenda y citas",
    titulo: "Cómo bloquear fechas en Lemy para tus vacaciones, días festivos o días libres",
    seoTitulo: "Bloquear fechas en Lemy: vacaciones y días libres",
    resumen:
      "Cierra tu agenda en los días que no vas a atender, ya sean vacaciones, días festivos o descansos puntuales, sin modificar tus horarios semanales.",
    pasos: [
      "Abre la pestaña [Disponibilidad](/dashboard?tab=disponibilidad) de tu panel.",
      "Ve a la sección **Bloquear fechas**.",
      "Elige el día o el rango de fechas en que no vas a atender.",
      "Guarda el bloqueo. Mientras dure, Lemy no ofrecerá horarios a tus pacientes.",
    ],
    cuerpo: [
      "## Qué pasa con tus horarios semanales",
      "Nada. Tus bloques semanales se conservan tal como están y se reanudan automáticamente al terminar el bloqueo.",
      "## Y si ya tienes citas en esas fechas",
      "El bloqueo evita nuevas reservas, pero no cancela las citas que ya están agendadas. Si necesitas moverlas, usa **Reagendar** en la pestaña Consultas para avisar a tu paciente. Más detalle en [Confirmar, reagendar y cancelar citas](/ayuda/terapeutas/confirmar-reagendar-cancelar-citas).",
      "## Si usas Google Calendar",
      "También puedes bloquear con un evento de varios días marcado como **Ocupado** en Google Calendar. Para entender qué se controla desde cada lugar, lee [Cómo manejar tus horarios en Lemy y en Google Calendar](/ayuda/terapeutas/horarios-en-lemy-y-google-calendar).",
      "## Un buen hábito",
      "Antes de los días festivos o puentes, revisa tu calendario y bloquea las fechas en que no atenderás para evitar solicitudes que no podrás recibir. Unos días antes de cada fecha festiva de México, Lemy te envía un recordatorio por correo con las fechas y un acceso directo para cerrarlas; si ya las bloqueaste, no te escribimos.",
    ],
    faq: [
      {
        pregunta: "¿Cómo bloqueo un día de vacaciones o un día libre en Lemy?",
        respuesta:
          "En la pestaña Disponibilidad, sección Bloquear fechas. Eliges el día o el rango y, mientras dure, no se ofrecen horarios; tus bloques semanales no cambian.",
      },
      {
        pregunta: "¿Se cancelan las citas que ya tengo en las fechas bloqueadas?",
        respuesta: "No. El bloqueo solo evita nuevas reservas. Las citas ya agendadas debes reagendarlas o cancelarlas desde Consultas.",
      },
    ],
    relacionados: ["configurar-disponibilidad-horarios", "horarios-en-lemy-y-google-calendar", "confirmar-reagendar-cancelar-citas"],
  },
  {
    slug: "conectar-google-calendar-terapeutas",
    slugsAntiguos: ["conectar-google-calendar"],
    publico: "terapeutas",
    categoria: "Agenda y citas",
    titulo: "Conecta tu Google Calendar como terapeuta para sincronizar tus citas y tus horarios con Lemy",
    seoTitulo: "Conecta Google Calendar con Lemy para terapeutas",
    resumen:
      "Qué hace la conexión con Google Calendar en Lemy, qué permisos pide, qué cambia entre los planes Empieza y Gestiona y cómo desconectarla.",
    pasos: [
      "Al iniciar sesión con Google, acepta el permiso de Calendar, o conéctalo desde **Editar perfil**, en la sección Google Calendar.",
      "Al confirmarse una cita, Lemy crea el evento en tu calendario, con el link de Google Meet si es en línea.",
      "Lemy revisa en tu calendario cuándo estás ocupado para no ofrecer horarios donde ya tienes algo.",
    ],
    cuerpo: [
      "## Qué ve Lemy de tu calendario",
      "Solo si estás **ocupado o libre**. Lemy no ve el título ni los detalles de tus eventos.",
      "## Plan Empieza y plan Gestiona",
      "En **ambos planes**, Lemy crea el evento de cada cita confirmada y evita ofrecer horarios en los que estás ocupado.",
      "En **Gestiona** la conexión es de ida y vuelta: si mueves la hora de una cita desde Google, Lemy la reprograma y avisa a tu paciente (y te avisa si el nuevo horario choca con otra cita). Si borras el evento, Lemy **no cancela la cita sola**: te pide decidir en la pestaña Consultas.",
      "En **Empieza**, los cambios que hagas al evento de una cita en Google no se reflejan en Lemy. Para mover o cancelar una cita usa «Reagendar» o «Cancelar» en Lemy.",
      "## Desconectar o reconectar",
      "Puedes revocar el acceso en cualquier momento desde tu cuenta de Google. Si la conexión se interrumpe, Lemy te avisa para que la vuelvas a conectar.",
      "Más detalle en [Cómo manejar tus horarios en Lemy y en Google Calendar](/ayuda/terapeutas/horarios-en-lemy-y-google-calendar).",
    ],
    faq: [
      {
        pregunta: "¿Qué pasa si borro una cita desde Google Calendar?",
        respuesta:
          "En el plan Gestiona, Lemy no la cancela sola: te avisa y en la pestaña Consultas decides si cancelarla (se avisa al paciente) o conservarla. En Empieza, Lemy no se entera del cambio; cancela desde Lemy.",
      },
      {
        pregunta: "¿Lemy puede ver mis eventos personales?",
        respuesta: "No. Solo sabe en qué horarios estás ocupado, sin título ni detalles.",
      },
    ],
    relacionados: ["horarios-en-lemy-y-google-calendar", "configurar-disponibilidad-horarios"],
  },
  {
    slug: "horarios-en-lemy-y-google-calendar",
    publico: "terapeutas",
    categoria: "Agenda y citas",
    titulo: "Cómo manejar tus horarios en Lemy y en Google Calendar (planes Empieza y Gestiona)",
    seoTitulo: "Horarios en Lemy y Google Calendar: qué cambia",
    resumen:
      "Dónde cambiar tus horarios fijos, tus bloqueos y tus citas: qué controlas desde Lemy, qué desde Google Calendar y qué cambia entre Empieza y Gestiona.",
    cuerpo: [
      "## La regla de oro",
      "Lemy ofrece un horario a un paciente solo si **cae dentro de tus bloques de Lemy y, además, no tienes nada ocupado en Google Calendar** a esa hora.",
      "## Lo que controlas desde Lemy (ambos planes)",
      "En la pestaña [Disponibilidad](/dashboard?tab=disponibilidad): tus bloques semanales, la duración de la sesión, el descanso, la anticipación con la que te pueden reservar y **Bloquear fechas** para vacaciones o días libres.",
      "## Lo que controlas desde Google Calendar (ambos planes)",
      "Si tienes Google Calendar conectado, cualquier evento tuyo marcado como **Ocupado** quita ese horario de lo que Lemy ofrece. Una comida, una cita médica o un viaje funcionan como bloqueo sin entrar a Lemy. Los eventos marcados como «Libre» no bloquean.",
      "Además, cuando se confirma una cita Lemy crea el evento en tu calendario, con el link de Google Meet si es en línea.",
      "## Dónde cambio qué",
      "- **Mis horarios fijos de la semana:** en Lemy (Disponibilidad).",
      "- **Un bloqueo de varios días (vacaciones):** en Lemy (Bloquear fechas) o con un evento de varios días marcado como Ocupado en Google.",
      "- **Un bloqueo de una hora suelta:** lo más rápido es un evento Ocupado en Google.",
      "- **Mover una cita ya agendada, plan Empieza:** solo desde Lemy, con «Reagendar».",
      "- **Mover una cita ya agendada, plan Gestiona:** desde Lemy («Reagendar») o directamente en el evento de Google; Lemy actualiza la cita y avisa al paciente.",
      "- **Cancelación de citas:** debe realizarse desde Lemy. En el plan Gestiona, si eliminas un evento de Google Calendar, deberás confirmar su cancelación en la pestaña Consultas. En el plan Empieza, Lemy no detecta esta eliminación.",
      "## Si no ves un horario que esperabas",
      "Revisa dos cosas: tus bloques en Lemy y si tienes algo marcado como Ocupado en Google a esa hora.",
    ],
    faq: [
      {
        pregunta: "¿Tengo que conectar Google Calendar para usar Lemy?",
        respuesta:
          "No, la vinculación es opcional, pero te recomendamos realizarla para aprovechar al máximo las funcionalidades de Lemy. Integrar tu calendario te permite agilizar la gestión de tus citas, optimizar tus procesos y fortalecer tu imagen profesional mediante el uso de la tecnología. Si decides no vincularlo, Lemy utilizará únicamente los horarios que hayas configurado en el apartado de Disponibilidad.",
      },
    ],
    relacionados: ["configurar-disponibilidad-horarios", "conectar-google-calendar-terapeutas", "confirmar-reagendar-cancelar-citas"],
  },
  {
    slug: "confirmar-reagendar-cancelar-citas",
    slugsAntiguos: ["citas-confirmar-cancelar-reagendar"],
    publico: "terapeutas",
    categoria: "Agenda y citas",
    titulo: "Confirmar, reagendar y cancelar las citas de tus pacientes: qué pasa con el aviso y con el pago",
    seoTitulo: "Confirmar, reagendar y cancelar citas en Lemy",
    resumen:
      "Cómo confirmar solicitudes, reagendar o cancelar citas desde Lemy, cuánto tiempo tienes para responder y qué pasa con el pago y con tu paciente.",
    pasos: [
      "Entra a la pestaña **Consultas** para ver solicitudes y próximas sesiones.",
      "Para aceptar una solicitud, usa **Confirmar y crear evento**.",
      "Para mover una cita, usa **Reagendar**: el paciente recibe el nuevo horario por correo.",
      "Para cancelarla, usa **Cancelar**: se avisa al paciente.",
    ],
    cuerpo: [
      "## Solicitudes pagadas en efectivo",
      "Cuando un paciente reserva y paga en efectivo, la cita llega como **solicitud**. Tienes **24 horas para confirmarla**; si no respondes, se cancela sola y se avisa al paciente.",
      "## Citas pagadas con tarjeta (plan Gestiona)",
      "Se **confirman solas** en cuanto el paciente paga. No tienes que hacer nada.",
      "## Cancelaciones y reembolsos",
      "Si el paciente pagó con tarjeta y **tú cancelas**, el reembolso es completo y lo gestiona Lemy por ti. Si **el paciente cancela** con 24 horas o más de anticipación, también se le reembolsa; con menos tiempo, no.",
      "Si prefieres tus propias reglas de cancelación, puedes agregar el enlace de tu política en tu perfil; en ese caso los reembolsos los gestionas tú.",
    ],
    faq: [
      {
        pregunta: "¿Cuánto tiempo tengo para confirmar una cita en efectivo?",
        respuesta: "24 horas. Si no la confirmas en ese plazo, se cancela automáticamente y se avisa al paciente.",
      },
      {
        pregunta: "¿Quién hace los reembolsos de pagos con tarjeta?",
        respuesta:
          "Con las reglas de Lemy, Lemy se encarga de los reembolsos. Si usas tu propia política de cancelación, los gestionas tú.",
      },
    ],
    relacionados: ["horarios-en-lemy-y-google-calendar", "cobrar-consultas-con-tarjeta"],
  },
  {
    slug: "cobrar-consultas-con-tarjeta",
    slugsAntiguos: ["cobrar-con-tarjeta"],
    publico: "terapeutas",
    categoria: "Cobros",
    titulo: "Cobrar tus consultas con tarjeta como psicólogo o terapeuta: conecta Stripe en Lemy (plan Gestiona)",
    seoTitulo: "Cobra consultas con tarjeta en Lemy (Gestiona)",
    resumen:
      "Cómo activar el cobro con tarjeta al agendar con Stripe, cuándo recibes el dinero y qué comisión cobra Lemy. Función del plan Gestiona.",
    pasos: [
      "Necesitas el plan **Gestiona** (ver [Planes Empieza y Gestiona](/ayuda/terapeutas/planes-empieza-y-gestiona)).",
      "En la pestaña [Cobros por consulta](/dashboard?tab=pagos), inicia la conexión con Stripe.",
      "Completa los datos que Stripe solicita (identidad, datos fiscales y cuenta bancaria para tus depósitos). Lemy nunca ve esos datos.",
      "Cuando Stripe confirme tu cuenta, tus pacientes podrán pagar con tarjeta al agendar.",
    ],
    cuerpo: [
      "## Cuándo llega el dinero",
      "Stripe deposita en tu banco: los primeros pagos tardan alrededor de **7 días** y después normalmente **3 días hábiles**.",
      "## Comisión",
      "Cada vez que se hace un cargo con tarjeta se retienen **$10 MXN + 4 %** (incluye la comisión de Stripe y la de Lemy). Más detalles en los [Términos y condiciones](/terminos).",
      "## Qué recibe cada quien",
      "Tu paciente paga en una pantalla de Stripe con la marca de Lemy y tu nombre (por ejemplo «Lemy · Tu nombre»). El paciente recibe su recibo por correo y tú un aviso por cada pago. También puedes seguir cobrando en efectivo o por transferencia fuera de Lemy: el cobro con tarjeta no es obligatorio.",
      "## Cancelaciones",
      "Los reembolsos de pagos con tarjeta se explican en [Confirmar, reagendar y cancelar citas](/ayuda/terapeutas/confirmar-reagendar-cancelar-citas).",
    ],
    faq: [
      {
        pregunta: "¿Puedo cobrar en efectivo o por transferencia en Lemy?",
        respuesta:
          "Sí. Lemy no te obliga a cobrar con tarjeta. El cobro con tarjeta al agendar es una función del plan Gestiona.",
      },
      {
        pregunta: "¿Cuándo recibo mi dinero de los pagos con tarjeta?",
        respuesta: "Stripe lo deposita en tu banco: los primeros pagos tardan alrededor de 7 días y después normalmente 3 días hábiles.",
      },
    ],
    relacionados: ["planes-empieza-y-gestiona", "confirmar-reagendar-cancelar-citas"],
  },
  {
    slug: "expediente-clinico-digital-notas",
    slugsAntiguos: ["expediente-y-notas"],
    publico: "terapeutas",
    categoria: "Pacientes y expedientes",
    titulo: "Expediente clínico digital y notas de sesión para terapeutas: qué incluye cada plan",
    seoTitulo: "Expediente clínico digital y notas de sesión",
    resumen:
      "Qué puedes guardar de cada paciente en Lemy: notas de seguimiento en Empieza y expediente clínico completo en Gestiona, y cómo se protege.",
    pasos: [
      "Abre [Mis pacientes](/dashboard/pacientes) y elige a la persona.",
      "**Plan Empieza:** lleva tu historial de consultas y tus notas de seguimiento por paciente.",
      "**Plan Gestiona:** completa además su ficha, historia clínica, notas de evolución sesión por sesión, consentimientos informados y documentos.",
    ],
    cuerpo: [
      "## Cómo se protege",
      "El contenido clínico se guarda **cifrado** y solo tú puedes verlo. Tus pacientes no ven tus notas ni tu expediente.",
      "## Tu responsabilidad de resguardo",
      "Como profesional, eres responsable del resguardo del expediente conforme a la NOM-004-SSA3-2012, que pide conservarlo al menos 5 años desde el último acto médico. Si tienes dudas sobre tu caso, consúltalo con tu asesor legal.",
      "## Llévate tus datos",
      "En cualquier plan puedes descargar tu información. Mira [Descargar tu historial y los expedientes](/ayuda/terapeutas/exportar-expedientes-pacientes).",
    ],
    faq: [
      {
        pregunta: "¿Mis pacientes pueden ver mis notas?",
        respuesta: "No. Las notas y el expediente clínico solo los ves tú, y se guardan cifrados.",
      },
    ],
    relacionados: ["exportar-expedientes-pacientes", "importar-pacientes-agendapro-doctoralia", "planes-empieza-y-gestiona"],
  },
  {
    slug: "exportar-expedientes-pacientes",
    slugsAntiguos: ["exportar-expedientes"],
    publico: "terapeutas",
    categoria: "Pacientes y expedientes",
    titulo: "Descargar tu historial y los expedientes de tus pacientes en Excel y PDF",
    seoTitulo: "Descarga expedientes de pacientes en Excel y PDF",
    resumen:
      "Cómo llevarte tus datos de Lemy cuando quieras y en cualquier plan: el historial completo en Excel y el expediente de cada paciente en PDF.",
    pasos: [
      "**De un paciente:** abre su ficha en [Mis pacientes](/dashboard/pacientes) y descarga su expediente en PDF.",
      "**De todos:** en Mis pacientes pulsa **Descargar todo mi historial (Excel)**.",
    ],
    cuerpo: [
      "El Excel trae pacientes, historia clínica, citas, notas de sesión y evaluaciones. Contiene datos sensibles: guárdalo en un lugar seguro.",
      "No necesitas cancelar tu cuenta para descargarlo, y puedes hacerlo en cualquier plan y las veces que quieras.",
    ],
    relacionados: ["expediente-clinico-digital-notas", "cancelar-suscripcion-eliminar-cuenta"],
  },
  {
    slug: "importar-pacientes-agendapro-doctoralia",
    slugsAntiguos: ["importar-pacientes"],
    publico: "terapeutas",
    categoria: "Pacientes y expedientes",
    titulo: "Importar tus pacientes a Lemy desde AgendaPro, Doctoralia o Excel",
    seoTitulo: "Importa pacientes de AgendaPro, Doctoralia o Excel",
    resumen:
      "Cómo traer tu lista de pacientes a Lemy desde AgendaPro, Doctoralia u otra agenda, con un archivo de Excel o CSV, y qué pasa con los contactos importados.",
    pasos: [
      "Descarga la lista de pacientes de tu plataforma anterior (Excel o CSV).",
      "En [Mis pacientes](/dashboard/pacientes), pulsa **Importar pacientes de otra agenda**.",
      "Sube el archivo. Lemy reconoce solo las columnas más comunes (nombre, apellidos, teléfono, correo, fecha de nacimiento, ciudad) y puedes corregirlas.",
      "Revisa la vista previa: Lemy marca duplicados, correos inválidos y menores de edad.",
      "Autoriza la importación y confirma.",
    ],
    cuerpo: [
      "## Qué pasa con tus pacientes importados",
      "Los pacientes importados **no reciben ningún aviso de Lemy hasta que activan su cuenta**. Tú decides cuándo invitarlos: en [Mis pacientes](/dashboard/pacientes) pulsa **Invitar a mis pacientes a Lemy** y marca a quienes quieras invitar (aparecen los que tienen correo, no son menores de edad y a quienes aún no invitaste). Detectamos duplicados para no repetir contactos. Más detalle en [Invitar a tus pacientes a Lemy](/ayuda/terapeutas/invitar-pacientes-a-lemy).",
      "## Menores de edad",
      "Si en el archivo viene una fecha de nacimiento de una persona menor de 18 años, Lemy te pide los datos de su tutor.",
      "## Disponible en todos los planes",
      "La importación está disponible para todos los terapeutas.",
    ],
    faq: [
      {
        pregunta: "¿Puedo importar pacientes desde Doctoralia?",
        respuesta:
          "Sí. Descarga la lista en Excel o CSV desde Doctoralia y súbela en Mis pacientes → Importar pacientes de otra agenda.",
      },
    ],
    relacionados: ["invitar-pacientes-a-lemy", "expediente-clinico-digital-notas", "exportar-expedientes-pacientes"],
  },
  {
    slug: "planes-empieza-y-gestiona",
    slugsAntiguos: ["plan-empieza-vs-gestiona"],
    publico: "terapeutas",
    categoria: "Cuenta y plan",
    titulo: "Planes Empieza y Gestiona de Lemy: diferencias, precios y prueba gratis de 15 días",
    seoTitulo: "Planes Empieza y Gestiona: precios y diferencias",
    resumen:
      "Qué incluye cada plan de Lemy para terapeutas, cuánto cuesta (Empieza $249 y Gestiona $399 MXN al mes) y cómo funciona la prueba gratis de 15 días.",
    cuerpo: [
      "## Plan Empieza — $249 MXN al mes",
      "Perfil en el buscador y en el test de afinidad, tu página personal para compartir, solicitudes de pacientes, reseñas, insignia de perfil verificado, conexión con Google Calendar (creamos eventos y revisamos tu disponibilidad), historial y notas de sesión por paciente, recordatorios por correo y panel con resumen mensual.",
      "## Plan Gestiona — $399 MXN al mes",
      "Todo lo de Empieza, más expediente clínico digital completo, Google Calendar en ambos sentidos (editar la cita desde Google), cobro con tarjeta al agendar con depósito en tu banco y, próximamente, recordatorios por WhatsApp.",
      "## Prueba gratis de 15 días",
      "Tu prueba es con el plan **Empieza**. Para probar Gestiona, suscríbete durante la prueba: el cargo se hace hasta que terminen tus 15 días y puedes cancelar antes sin costo.",
      "## Cambiar de plan o cancelar",
      "Lo haces desde la pestaña [Suscripción](/dashboard?tab=suscripcion). Mira [Cambiar de plan o cancelar](/ayuda/terapeutas/cancelar-suscripcion-eliminar-cuenta).",
    ],
    faq: [
      {
        pregunta: "¿Cuánto cuesta Lemy para terapeutas?",
        respuesta:
          "El plan Empieza cuesta $249 MXN al mes y el plan Gestiona $399 MXN al mes. Tienes 15 días de prueba gratis con el plan Empieza.",
      },
      {
        pregunta: "¿Qué plan necesito para cobrar con tarjeta?",
        respuesta: "El plan Gestiona.",
      },
    ],
    relacionados: ["cobrar-consultas-con-tarjeta", "expediente-clinico-digital-notas", "cancelar-suscripcion-eliminar-cuenta"],
  },
  {
    slug: "cancelar-suscripcion-eliminar-cuenta",
    slugsAntiguos: ["cancelar-suscripcion"],
    publico: "terapeutas",
    categoria: "Cuenta y plan",
    titulo: "Cambiar de plan, cancelar tu suscripción o eliminar tu cuenta de Lemy",
    seoTitulo: "Cambiar de plan, cancelar suscripción o cuenta",
    resumen:
      "Cómo cambiar entre Empieza y Gestiona, cancelar tu suscripción sin perder tus datos y eliminar tu cuenta, y qué pasa con tus citas y tu perfil.",
    pasos: [
      "Abre la pestaña [Suscripción](/dashboard?tab=suscripcion) y despliega **Gestionar cuenta y suscripción**.",
      "**Cambiar de plan:** elige el otro plan; el cambio es inmediato y la diferencia se ajusta en tu siguiente cobro.",
      "**Tarjeta y facturas:** actualiza tu método de pago o descarga tus facturas.",
      "**Cancelar:** pulsa **Quiero cancelar mi suscripción**, elige un motivo y confirma.",
    ],
    cuerpo: [
      "## Qué pasa al cancelar",
      "Conservas tu plan hasta el final del periodo que ya pagaste y no se te vuelve a cobrar. Tus citas ya agendadas se mantienen, tu cuenta y tus datos se quedan y puedes volver a suscribirte cuando quieras. Pasada la fecha de corte, tu perfil deja de aparecer en el buscador.",
      "Si solo necesitas una pausa, escríbenos a hola@lemy.mx y lo vemos juntos.",
      "## Tus datos",
      "Puedes descargar tu historial y tus expedientes en cualquier momento, antes o después de cancelar. Mira [Descargar tu historial](/ayuda/terapeutas/exportar-expedientes-pacientes).",
      "## Eliminar tu cuenta",
      "Eliminar la cuenta es distinto a cancelar la suscripción. Lo encuentras al final de [Editar perfil](/dashboard?tab=perfil), en **Eliminar mi cuenta**.",
    ],
    faq: [
      {
        pregunta: "¿Puedo llevarme mis datos si dejo Lemy?",
        respuesta:
          "Sí, en cualquier momento y en cualquier plan: puedes descargar el historial completo en Excel o el expediente de cada paciente en PDF.",
      },
      {
        pregunta: "Si cancelo, ¿qué pasa con mis citas ya agendadas?",
        respuesta: "Se mantienen. Conservas tu plan hasta el final del periodo pagado.",
      },
    ],
    relacionados: ["planes-empieza-y-gestiona", "exportar-expedientes-pacientes"],
  },
  {
    slug: "invitar-pacientes-a-lemy",
    publico: "terapeutas",
    categoria: "Pacientes y expedientes",
    titulo: "Invitar a tus pacientes a agendar contigo en Lemy: por correo, WhatsApp o desde tu lista importada",
    seoTitulo: "Invita a tus pacientes a agendar contigo en Lemy",
    resumen:
      "Cómo invitar a tus pacientes a agendar contigo en Lemy por correo o WhatsApp, o invitar a toda tu lista importada, y qué recibe cada persona.",
    pasos: [
      "Abre [Mis pacientes](/dashboard/pacientes). Si aún no tienes pacientes, las opciones de invitar ya aparecen abiertas.",
      "Si ya tienes pacientes en la lista, pulsa **Invitar a mis pacientes a Lemy** para desplegar las opciones.",
      "**Por correo:** escribe el nombre y el correo de tu paciente y pulsa **Invitar**.",
      "**Por WhatsApp:** escribe su teléfono a 10 dígitos y pulsa **Abrir WhatsApp**: se abre un mensaje listo con tu enlace para agendar; tú solo das enviar.",
      "**Tu lista importada:** marca a quienes quieras invitar y pulsa **Enviar invitación**.",
    ],
    cuerpo: [
      "## Qué recibe tu paciente",
      "Si **no tiene cuenta** en Lemy, le llega una invitación para crear su cuenta y agendar contigo. Si **ya tiene cuenta**, le llega un correo con el enlace directo a tu página para elegir día y hora. En ambos casos tú ves el mismo mensaje de confirmación.",
      "## Pacientes importados",
      "Si importaste tu lista de otra agenda, nadie recibe nada hasta que tú lo invites. En la lista de invitación solo aparecen quienes tienen correo, no son menores de edad y aún no han recibido invitación. Las invitaciones salen en tandas, así que pueden tardar un poco en llegar.",
      "## Qué pasa cuando agenda",
      "Cuando tu paciente agenda, aparece en Mis pacientes con su ficha e historial de sesiones.",
    ],
    faq: [
      {
        pregunta: "¿Puedo invitar a alguien que ya tiene cuenta en Lemy?",
        respuesta: "Sí. Le llega un correo con el enlace directo a tu página para que agende contigo.",
      },
      {
        pregunta: "¿Mis pacientes importados reciben avisos de Lemy sin que yo los invite?",
        respuesta: "No. Los pacientes importados no reciben ningún aviso hasta que tú los invitas y activan su cuenta.",
      },
    ],
    relacionados: ["importar-pacientes-agendapro-doctoralia", "compartir-tu-pagina-de-reservas"],
  },
  {
    slug: "compartir-tu-pagina-de-reservas",
    publico: "terapeutas",
    categoria: "Empezar",
    titulo: "Comparte tu página de reservas de terapeuta: link, WhatsApp e imagen para historias",
    seoTitulo: "Comparte tu página de reservas de terapeuta",
    resumen:
      "Cómo compartir tu página personal de Lemy (lemy.mx/tu-nombre) por WhatsApp, en tus redes y como imagen para historias de Instagram y Facebook.",
    pasos: [
      "Abre tu [panel](/dashboard): arriba verás la barra **Comparte tu página de reservas**.",
      "**Copiar link:** copia tu dirección (lemy.mx/tu-nombre) para pegarla en tu bio o en tus mensajes.",
      "**WhatsApp:** abre un mensaje listo para enviar con tu link.",
      "**Imagen para historias:** elige **Compartir** (para subirla directo) o **Descargar** (para guardarla en tu teléfono).",
    ],
    cuerpo: [
      "## Imagen para historias",
      "Es una tarjeta vertical con tu foto, tu insignia de verificado, tu calificación, tu frase y un botón para agendar. Al compartirla copiamos tu enlace: al subir la historia, agrégalo con el sticker de «Enlace» (Instagram y Facebook).",
      "## Cuándo funciona tu página",
      "Tu página es pública cuando tu perfil está verificado y publicado. Si no se abre, revisa [esta lista](/ayuda/terapeutas/perfil-no-aparece-en-el-buscador).",
    ],
    relacionados: ["configurar-perfil-terapeuta-lemy", "perfil-no-aparece-en-el-buscador"],
  },
  {
    slug: "perfil-no-aparece-en-el-buscador",
    publico: "terapeutas",
    categoria: "Empezar",
    titulo: "¿Por qué mi perfil de terapeuta no aparece en el buscador de Lemy? Lista para revisar",
    seoTitulo: "Mi perfil no aparece en el buscador: qué revisar",
    resumen:
      "Las cuatro razones por las que tu perfil o tu página personal pueden no verse en Lemy: verificación, publicación, prueba o plan vigentes y perfil completo.",
    cuerpo: [
      "Para que tu perfil aparezca en el buscador y tu página personal sea pública deben cumplirse **todas** estas condiciones:",
      "- **Tu cédula está verificada.** Mientras no lo esté, tu perfil y tu página no son públicos. Mira [Verificación de cédula](/ayuda/terapeutas/verificacion-cedula-profesional).",
      "- **Tu perfil está publicado.** En [Editar perfil](/dashboard?tab=perfil) puedes guardarlo como borrador o publicarlo.",
      "- **Tienes una prueba o un plan vigentes.** Si tu prueba terminó o tu suscripción venció, las reservas nuevas se pausan y tu página muestra un aviso. Tus citas ya agendadas no se tocan. Revisa tu [Suscripción](/dashboard?tab=suscripcion).",
      "- **Tu perfil está completo** y tienes disponibilidad configurada, porque sin horarios nadie puede agendar contigo. Mira [Configura tu disponibilidad](/ayuda/terapeutas/configurar-disponibilidad-horarios).",
      "El asistente de configuración de tu panel te muestra exactamente qué falta.",
    ],
    faq: [
      {
        pregunta: "¿Por qué mi perfil no aparece en el buscador?",
        respuesta:
          "Revisa que tu cédula esté verificada, que tu perfil esté publicado, que tu prueba o plan estén vigentes y que tu perfil y tu disponibilidad estén completos.",
      },
      {
        pregunta: "¿Cuánto tarda la verificación de mi cédula?",
        respuesta: "Normalmente uno o dos días hábiles. Te avisamos por correo; si hay que corregir algo, te decimos qué.",
      },
    ],
    relacionados: ["verificacion-cedula-profesional", "configurar-perfil-terapeuta-lemy"],
  },
  {
    slug: "instalar-lemy-en-tu-celular-terapeutas",
    publico: "terapeutas",
    categoria: "Empezar",
    titulo: "Instala Lemy en tu celular y activa las notificaciones de nuevas citas",
    seoTitulo: "Instala Lemy en tu celular (iPhone y Android)",
    resumen:
      "Cómo agregar Lemy a la pantalla de inicio de tu iPhone o Android y activar las notificaciones para enterarte al instante de nuevas solicitudes de cita.",
    pasos: [
      "**iPhone:** abre lemy.mx en Safari, toca el botón Compartir y elige **Agregar a pantalla de inicio**.",
      "**Android:** abre lemy.mx en Chrome, toca el menú (⋮) y elige **Instalar aplicación** o **Agregar a pantalla de inicio**.",
      "Abre Lemy desde el nuevo ícono e inicia sesión.",
      "Cuando Lemy lo pida, acepta las notificaciones.",
    ],
    cuerpo: [
      "Instalada, Lemy se abre como una app, sin barra del navegador. En iPhone las notificaciones solo funcionan cuando Lemy está instalada en la pantalla de inicio.",
      "Si la pantalla se ve desactualizada, usa el botón **Actualizar** que está junto a Ayuda en tu panel.",
    ],
    relacionados: ["confirmar-reagendar-cancelar-citas", "configurar-perfil-terapeuta-lemy"],
  },

  // ───────────────────────── PACIENTES ─────────────────────────
  {
    slug: "agendar-cita-con-un-psicologo",
    slugsAntiguos: ["reservar-cita-paciente"],
    publico: "pacientes",
    categoria: "Agendar y pagar",
    titulo: "Cómo agendar una cita con un psicólogo o terapeuta en Lemy, paso a paso",
    seoTitulo: "Cómo agendar cita con un psicólogo en Lemy",
    resumen:
      "De buscar terapeuta a recibir tu confirmación: elige horario y modalidad, crea tu cuenta, paga con tarjeta o en efectivo y recibe tu invitación por correo.",
    pasos: [
      "**Encuentra a tu terapeuta** en el [buscador](/buscar) por especialidad, o responde el [test de afinidad](/test) si no sabes por dónde empezar.",
      "Entra a su **perfil**, revisa su formación, su enfoque y sus tarifas.",
      "Elige un **horario disponible**, la **modalidad** (en línea o presencial) y la **forma de pago**.",
      "**Inicia sesión o crea tu cuenta.** Si aún no tienes una, la creas en ese momento y regresas a tu reserva con tus datos ya elegidos.",
      "Confirma tu reserva con un clic.",
      "Recibirás un correo de confirmación con la invitación para tu calendario.",
    ],
    cuerpo: [
      "## Si pagas con tarjeta",
      "Pagas al reservar y tu cita queda **confirmada al instante**. Recibes tu recibo por correo.",
      "## Si pagas en efectivo",
      "Tu cita llega a tu terapeuta como **solicitud** y tiene **24 horas para confirmarla**. Si no la confirma en ese plazo, se cancela sola y te avisamos. Pagas directamente a tu terapeuta.",
      "## Después de reservar",
      "Puedes ver tu cita en **Mis citas**. Si necesitas cancelarla, mira [Cancelar o cambiar tu cita](/ayuda/pacientes/cancelar-o-cambiar-tu-cita).",
      LINEA_VIDA,
    ],
    faq: [
      {
        pregunta: "¿Necesito una cuenta para agendar una cita en Lemy?",
        respuesta:
          "Sí, pero la creas en el momento de reservar. Eliges tu horario, creas tu cuenta y regresas a confirmar tu cita.",
      },
      {
        pregunta: "¿Mi cita queda confirmada al instante?",
        respuesta:
          "Si pagas con tarjeta, sí. Si pagas en efectivo, tu terapeuta tiene 24 horas para confirmarla; si no, se cancela sola y te avisamos.",
      },
    ],
    relacionados: ["como-elegir-psicologo-o-terapeuta", "pagar-tu-sesion-tarjeta-o-efectivo", "primera-sesion-terapia-en-linea"],
  },
  {
    slug: "como-elegir-psicologo-o-terapeuta",
    publico: "pacientes",
    categoria: "Elegir a tu terapeuta",
    titulo: "Cómo elegir psicólogo o terapeuta: qué revisar antes de tu primera sesión",
    seoTitulo: "Cómo elegir psicólogo o terapeuta: qué revisar",
    resumen:
      "Siete cosas que conviene revisar al elegir psicólogo o psicoterapeuta: cédula, enfoque, modalidad, precio, comodidad y qué hacer si la primera sesión no te convence.",
    cuerpo: [
      "No existe el terapeuta «perfecto» para todos, pero sí hay señales que ayudan a decidir mejor.",
      "## 1. Que tenga cédula profesional vigente",
      "La cédula es la licencia que autoriza a ejercer. En Lemy, la insignia **«Cédula verificada»** significa que revisamos que su cédula y su identificación sean válidas y estén vigentes. Puedes entender más en [¿Qué significa «Cédula verificada»?](/ayuda/pacientes/cedula-verificada-que-significa).",
      "## 2. Qué enfoque usa y para qué trabaja",
      "Cada terapeuta tiene especialidades (ansiedad, duelo, pareja, adolescentes…) y enfoques distintos. Si los términos te suenan a jerga, revisa los [enfoques explicados en lenguaje sencillo](/enfoques).",
      "## 3. En línea o presencial",
      "Muchos terapeutas ofrecen ambas modalidades. Elige la que te resulte más cómoda; no es una decisión permanente.",
      "## 4. Precio y forma de pago",
      "Cada perfil muestra sus tarifas. Revisa también si puedes pagar con tarjeta o en efectivo: mira [Cómo pagar tu sesión](/ayuda/pacientes/pagar-tu-sesion-tarjeta-o-efectivo).",
      "## 5. Disponibilidad real",
      "En el perfil ves los horarios libres; puedes reservar en el momento sin intercambiar mensajes.",
      "## 6. Reseñas y presentación",
      "Lee cómo se presenta y, si hay reseñas, qué dicen quienes ya tuvieron sesión.",
      "## 7. Cómo te sientes con esa persona",
      "La comodidad cuenta mucho. En la primera sesión puedes valorar si te sentiste escuchado, y **no estás obligado a continuar**: puedes cambiar de terapeuta si no conectaste.",
      "¿No sabes por dónde empezar? El [test de afinidad](/test) te sugiere perfiles según lo que necesitas. Es una guía, no un diagnóstico.",
      LINEA_VIDA,
    ],
    faq: [
      {
        pregunta: "¿Cómo sé si un psicólogo es de confianza?",
        respuesta:
          "Revisa que tenga cédula profesional vigente. En Lemy, la insignia «Cédula verificada» indica que revisamos su cédula y su identificación. También puedes comprobar la cédula en el registro de la SEP.",
      },
      {
        pregunta: "¿Puedo cambiar de terapeuta si no me siento cómodo?",
        respuesta: "Sí. Puedes probar una primera sesión y decidir si continúas con esa persona o buscas a otra.",
      },
    ],
    relacionados: ["cedula-verificada-que-significa", "test-de-afinidad-terapeuta", "agendar-cita-con-un-psicologo"],
  },
  {
    slug: "cedula-verificada-que-significa",
    publico: "pacientes",
    categoria: "Elegir a tu terapeuta",
    titulo: "¿Qué significa «Cédula verificada» en un perfil de Lemy y cómo comprobar la cédula de un psicólogo?",
    seoTitulo: "Cédula verificada: qué significa y cómo comprobarla",
    resumen:
      "Qué revisa Lemy antes de mostrar un perfil con la insignia «Cédula verificada» y cómo puedes comprobar tú mismo la cédula de un psicólogo en el registro de la SEP.",
    cuerpo: [
      "## Qué significa la insignia",
      "Antes de que un terapeuta aparezca en Lemy, nuestro equipo revisa su **cédula profesional** y una **identificación oficial**, y confirma que sean **válidas y estén vigentes**. Quien no pasa esa revisión no aparece en el buscador, y su página personal no es pública. Por eso, **todos los perfiles que ves en Lemy están verificados**.",
      "## Qué no significa",
      "La verificación no evalúa si un terapeuta es el indicado para ti ni garantiza un resultado: eso lo decides tú en la primera sesión. Tampoco ves los documentos del profesional, que son confidenciales.",
      "## Cómo comprobar tú mismo una cédula profesional",
      "Cualquier persona puede consultar el Registro Nacional de Profesionistas de la SEP, que es gratuito y público:",
      "- Entra a [cedulaprofesional.sep.gob.mx](https://www.cedulaprofesional.sep.gob.mx/).",
      "- Busca por el nombre completo o por el número de cédula.",
      "- Revisa que el nombre, la profesión y la institución coincidan con lo que dice su perfil.",
      "Si el registro no aparece o no coincide, pídele a la persona su número de cédula y vuelve a buscar. Si no te lo quiere compartir, es una señal de alerta.",
    ],
    faq: [
      {
        pregunta: "¿Cómo sé que el terapeuta es profesional?",
        respuesta:
          "Busca la insignia «Cédula verificada»: significa que Lemy revisó que su cédula profesional y su identificación sean válidas y estén vigentes. También puedes comprobar la cédula en el registro de la SEP.",
      },
    ],
    relacionados: ["como-elegir-psicologo-o-terapeuta", "psicologo-psicoterapeuta-psiquiatra-diferencias"],
  },
  {
    slug: "test-de-afinidad-terapeuta",
    publico: "pacientes",
    categoria: "Elegir a tu terapeuta",
    titulo: "Test de afinidad: encuentra al terapeuta que mejor se ajusta a lo que necesitas",
    seoTitulo: "Test de afinidad para encontrar terapeuta",
    resumen:
      "Qué es el test de afinidad de Lemy, cuánto tarda y cómo usar sus resultados para elegir psicólogo o terapeuta. Es anónimo y no requiere cuenta.",
    pasos: [
      "Abre el [test de afinidad](/test).",
      "Responde las preguntas sobre lo que necesitas y cómo prefieres trabajar.",
      "Revisa los perfiles que te recomienda y entra al que más te llame la atención.",
      "Reserva tu primera sesión desde su perfil.",
    ],
    cuerpo: [
      "El test es un cuestionario corto y **anónimo**: no necesitas cuenta para contestarlo. Recomienda terapeutas según su especialidad y su enfoque.",
      "Es solo una guía para ayudarte a elegir; no es un diagnóstico ni una evaluación clínica.",
      "Si prefieres buscar por tu cuenta, usa el [buscador de terapeutas](/buscar).",
      LINEA_VIDA,
    ],
    relacionados: ["como-elegir-psicologo-o-terapeuta", "agendar-cita-con-un-psicologo"],
  },
  {
    slug: "primera-sesion-terapia-en-linea",
    publico: "pacientes",
    categoria: "Tu cita",
    titulo: "Terapia en línea: cómo es la primera sesión y qué necesitas para conectarte",
    seoTitulo: "Terapia en línea: cómo es la primera sesión",
    resumen:
      "Qué esperar de tu primera sesión de terapia en línea y cómo prepararte: conexión, cámara y micrófono, un lugar tranquilo y qué contar.",
    cuerpo: [
      "## Qué pasa en la primera sesión",
      "Suele servir para conocerse: tu terapeuta te explica cómo trabaja, tú cuentas lo que te trae y definen qué quieren trabajar. No necesitas preparar un discurso ni tener claro qué te pasa.",
      "## Qué necesitas para conectarte",
      "- Una conexión a internet estable.",
      "- Un teléfono, tablet o computadora con **cámara y micrófono**.",
      "- Un lugar donde puedas hablar con tranquilidad, con audífonos si ayudan a tu privacidad.",
      "- Conectarte unos minutos antes y con la batería cargada.",
      "## Dónde está el enlace de la videollamada",
      "Lo recibes en tu correo de confirmación y en la invitación de calendario, o directamente de tu terapeuta. Tus citas también aparecen en **Mis citas**.",
      "## Al final de la sesión",
      "Es buen momento para preguntarte si te sentiste cómodo y escuchado. Si no, puedes buscar a otra persona; no estás obligado a continuar.",
      "¿Aún no reservas? Mira [Cómo agendar una cita](/ayuda/pacientes/agendar-cita-con-un-psicologo).",
      LINEA_VIDA,
    ],
    faq: [
      {
        pregunta: "¿Qué necesito para una sesión de terapia en línea?",
        respuesta: "Conexión a internet estable, un dispositivo con cámara y micrófono y un lugar tranquilo donde puedas hablar.",
      },
    ],
    relacionados: ["agendar-cita-con-un-psicologo", "cancelar-o-cambiar-tu-cita"],
  },
  {
    slug: "psicologo-psicoterapeuta-psiquiatra-diferencias",
    publico: "pacientes",
    categoria: "Elegir a tu terapeuta",
    titulo: "Psicólogo, psicoterapeuta o psiquiatra: ¿cuál es la diferencia y con quién empezar?",
    seoTitulo: "Psicólogo, psicoterapeuta o psiquiatra: diferencias",
    resumen:
      "Qué hace cada profesional de salud mental, en qué se diferencian y cómo decidir con quién empezar. Información general, no sustituye una valoración.",
    cuerpo: [
      "Esta guía es informativa y general; no sustituye una valoración profesional.",
      "## Psicólogo",
      "Es una persona con licenciatura en psicología. Acompaña procesos emocionales y de conducta a través de la conversación y otras técnicas. **No receta medicamentos.**",
      "## Psicoterapeuta",
      "Es un profesional (con frecuencia, psicólogo) que se formó específicamente en psicoterapia, usualmente en uno o más enfoques. Es un término que se usa mucho, pero con menos regulación uniforme que el de psicólogo, así que conviene revisar su cédula y su formación.",
      "## Psiquiatra",
      "Es un **médico** especializado en salud mental. Puede diagnosticar y **recetar medicamentos** cuando hacen falta. Muchas personas combinan psiquiatra para la parte médica y psicólogo o psicoterapeuta para la terapia.",
      "## ¿Con quién empiezo?",
      "- Si quieres hablar, entender lo que sientes y trabajar en ello, lo habitual es empezar con un psicólogo o psicoterapeuta.",
      "- Si sientes que necesitas una valoración médica o medicación, consulta a un psiquiatra.",
      "- Si no estás seguro, una primera sesión con un psicólogo puede ayudarte a orientarte y, si hace falta, canalizarte.",
      "En Lemy, cada perfil muestra la profesión de la persona, su formación y su cédula verificada. Mira [Cómo elegir psicólogo o terapeuta](/ayuda/pacientes/como-elegir-psicologo-o-terapeuta).",
      LINEA_VIDA,
    ],
    faq: [
      {
        pregunta: "¿Cuál es la diferencia entre un psicólogo y un psiquiatra?",
        respuesta:
          "El psicólogo ofrece psicoterapia y no receta medicamentos. El psiquiatra es médico y puede diagnosticar y recetar medicamentos.",
      },
    ],
    relacionados: ["como-elegir-psicologo-o-terapeuta", "cedula-verificada-que-significa"],
  },
  {
    slug: "pagar-tu-sesion-tarjeta-o-efectivo",
    publico: "pacientes",
    categoria: "Agendar y pagar",
    titulo: "Cómo pagar tu sesión de terapia en Lemy: con tarjeta o en efectivo",
    seoTitulo: "Cómo pagar tu sesión de terapia en Lemy",
    resumen:
      "Formas de pago al reservar una sesión en Lemy, qué cambia entre pagar con tarjeta y en efectivo, y cuándo recibes tu recibo.",
    cuerpo: [
      "Al reservar verás las formas de pago que acepta tu terapeuta. Puede ofrecer tarjeta, efectivo o ambas.",
      "## Con tarjeta",
      "Pagas al reservar, de forma segura a través de Stripe, y tu cita queda **confirmada al instante**. Recibes tu recibo por correo.",
      "## En efectivo",
      "Tu cita se envía al terapeuta como **solicitud** y tiene **24 horas para confirmarla**. Si no la confirma, se cancela sola y te avisamos. El pago lo haces directamente a tu terapeuta.",
      "## Reembolsos",
      "Si pagaste con tarjeta y cancelas con 24 horas o más de anticipación, se te reembolsa. Si el terapeuta cancela, el reembolso es completo. Detalles en [Cancelar o cambiar tu cita](/ayuda/pacientes/cancelar-o-cambiar-tu-cita).",
    ],
    faq: [
      {
        pregunta: "¿Puedo pagar mi sesión en efectivo?",
        respuesta: "Sí, si tu terapeuta lo acepta. La cita se confirma cuando tu terapeuta la acepta, en un máximo de 24 horas.",
      },
    ],
    relacionados: ["agendar-cita-con-un-psicologo", "cancelar-o-cambiar-tu-cita"],
  },
  {
    slug: "cancelar-o-cambiar-tu-cita",
    slugsAntiguos: ["cancelar-cita-paciente"],
    publico: "pacientes",
    categoria: "Tu cita",
    titulo: "Cancelar o cambiar tu cita de terapia en Lemy: reembolsos y plazos",
    seoTitulo: "Cancelar o cambiar tu cita de terapia: reembolsos",
    resumen:
      "Cómo cancelar tu cita desde Mis citas, cuándo te reembolsan el pago con tarjeta y qué hacer si necesitas cambiar el horario.",
    pasos: ["Entra a **Mis citas**.", "Elige la cita y pulsa **Cancelar**."],
    cuerpo: [
      "## Reembolsos",
      "Si pagaste con tarjeta y cancelas con **24 horas o más** de anticipación, se te reembolsa el pago. Con menos tiempo no aplica reembolso, salvo que **el terapeuta cancele**: en ese caso el reembolso es completo.",
      "## Cambiar el horario",
      "Si necesitas otro horario, contacta a tu terapeuta: puede reagendar tu cita desde su panel y recibirás el nuevo horario por correo.",
    ],
    faq: [
      {
        pregunta: "¿Puedo cancelar y que me devuelvan mi pago?",
        respuesta:
          "Si pagaste con tarjeta y cancelas con 24 horas o más de anticipación, sí. Si el terapeuta cancela, el reembolso es completo.",
      },
    ],
    relacionados: ["pagar-tu-sesion-tarjeta-o-efectivo", "agendar-cita-con-un-psicologo"],
  },
  {
    slug: "no-me-llego-el-correo-de-mi-cita",
    publico: "pacientes",
    categoria: "Tu cuenta",
    titulo: "No me llegó el correo de confirmación de mi cita: qué hacer",
    seoTitulo: "No me llegó el correo de mi cita: qué hacer",
    resumen:
      "Qué revisar si no recibiste el correo de confirmación de tu cita en Lemy: carpeta de spam, tu dirección de correo y la sección Mis citas.",
    pasos: [
      "Revisa tu carpeta de **spam** o correo no deseado.",
      "Entra a **Mis citas**: tu cita aparece ahí aunque el correo no haya llegado.",
      "Verifica que tu correo esté bien escrito. Si no es así, tu terapeuta puede ayudarte a corregirlo.",
      "Si sigue sin llegar, escríbenos a hola@lemy.mx.",
    ],
    cuerpo: [
      "Si tu cita fue en efectivo, recuerda que tu terapeuta tiene hasta 24 horas para confirmarla; la confirmación llega cuando la acepta.",
    ],
    faq: [
      {
        pregunta: "No me llegó el correo de confirmación, ¿qué hago?",
        respuesta:
          "Revisa tu carpeta de spam y entra a Mis citas, donde aparece tu cita. Si tu correo está mal escrito, tu terapeuta puede ayudarte a corregirlo.",
      },
    ],
    relacionados: ["agendar-cita-con-un-psicologo", "cancelar-o-cambiar-tu-cita"],
  },
  {
    slug: "instalar-lemy-en-tu-celular-pacientes",
    publico: "pacientes",
    categoria: "Tu cuenta",
    titulo: "Instala Lemy en tu celular para ver tus citas más rápido",
    seoTitulo: "Instala Lemy en tu celular para ver tus citas",
    resumen:
      "Cómo agregar Lemy a la pantalla de inicio de tu iPhone o Android para abrir tus citas con un toque.",
    pasos: [
      "**iPhone:** abre lemy.mx en Safari, toca el botón Compartir y elige **Agregar a pantalla de inicio**.",
      "**Android:** abre lemy.mx en Chrome, toca el menú (⋮) y elige **Instalar aplicación** o **Agregar a pantalla de inicio**.",
      "Abre Lemy desde el nuevo ícono e inicia sesión.",
    ],
    cuerpo: [
      "Instalada, Lemy se abre como una app, sin barra del navegador, y tus citas quedan a un toque en **Mis citas**.",
    ],
    relacionados: ["agendar-cita-con-un-psicologo", "primera-sesion-terapia-en-linea"],
  },
];

export type AyudaFaq = { pregunta: string; respuesta: string; para: "terapeutas" | "pacientes" | "ambos" };

export const AYUDA_FAQ: AyudaFaq[] = [
  // Terapeutas
  { para: "terapeutas", pregunta: "¿Cuánto cuesta Lemy para terapeutas?", respuesta: "El plan Empieza cuesta $249 MXN al mes y el plan Gestiona $399 MXN al mes. Tienes 15 días de prueba gratis con el plan Empieza y, si eliges tu plan durante la prueba, no se te cobra hasta que termine." },
  { para: "terapeutas", pregunta: "¿Por qué mi perfil no aparece en el buscador?", respuesta: "Revisa que tu cédula esté verificada, que tu perfil esté publicado, que tu prueba o plan estén vigentes y que tu perfil y tu disponibilidad estén completos. Mientras tu perfil no esté verificado, tu página personal tampoco es pública. El asistente de tu panel te muestra qué falta." },
  { para: "terapeutas", pregunta: "¿Cuánto tarda la verificación de mi cédula?", respuesta: "Normalmente uno o dos días hábiles. Te avisamos por correo; si hay que corregir algo, te decimos qué." },
  { para: "terapeutas", pregunta: "¿Qué documentos necesito para verificar mi perfil?", respuesta: "Tu cédula profesional y una identificación oficial vigente. El título es opcional." },
  { para: "terapeutas", pregunta: "¿Puedo cobrar en efectivo o por transferencia?", respuesta: "Sí. Lemy no te obliga a cobrar con tarjeta. El cobro con tarjeta al agendar es una función del plan Gestiona." },
  { para: "terapeutas", pregunta: "¿Cuándo recibo mi dinero de los pagos con tarjeta?", respuesta: "Stripe lo deposita en tu banco: los primeros pagos tardan alrededor de 7 días y después normalmente 3 días hábiles." },
  { para: "terapeutas", pregunta: "¿Quién hace los reembolsos?", respuesta: "Con las reglas de Lemy, Lemy se encarga de los reembolsos de pagos con tarjeta. Si usas tu propia política de cancelación, los gestionas tú." },
  { para: "terapeutas", pregunta: "¿Cuánto tiempo tengo para confirmar una cita pagada en efectivo?", respuesta: "24 horas. Si no la confirmas en ese plazo, se cancela automáticamente y se avisa al paciente. Las citas pagadas con tarjeta se confirman solas." },
  { para: "terapeutas", pregunta: "¿Qué pasa si borro una cita desde Google Calendar?", respuesta: "En el plan Gestiona, Lemy no la cancela sola: te avisa y en la pestaña Consultas decides si cancelarla (se avisa al paciente) o conservarla. En el plan Empieza, Lemy no se entera del cambio: cancela desde Lemy." },
  { para: "terapeutas", pregunta: "¿Puedo llevarme mis datos si dejo Lemy?", respuesta: "Sí, en cualquier momento y en cualquier plan: puedes descargar el historial completo en Excel o el expediente de cada paciente en PDF." },
  { para: "terapeutas", pregunta: "¿Mis pacientes pueden ver mis notas?", respuesta: "No. Las notas y el expediente clínico solo los ves tú, y se guardan cifrados." },
  { para: "terapeutas", pregunta: "¿Puedo importar mis pacientes de AgendaPro o Doctoralia?", respuesta: "Sí, en todos los planes. Descarga tu lista en Excel o CSV y súbela en Mis pacientes → Importar pacientes de otra agenda." },
  // Pacientes
  { para: "pacientes", pregunta: "¿Cómo sé que el terapeuta es profesional?", respuesta: "Busca la insignia «Cédula verificada»: significa que Lemy revisó que su cédula profesional y su identificación sean válidas y estén vigentes. Solo los terapeutas verificados aparecen en el buscador. Además, puedes comprobar su cédula en el registro de la SEP." },
  { para: "pacientes", pregunta: "¿Necesito una cuenta para agendar una cita?", respuesta: "Sí, pero la creas en el momento de reservar: eliges tu horario, creas tu cuenta y regresas a confirmar tu cita." },
  { para: "pacientes", pregunta: "¿Mi cita queda confirmada al instante?", respuesta: "Si pagas con tarjeta, sí. Si pagas en efectivo, tu terapeuta tiene 24 horas para confirmarla; si no lo hace, la cita se cancela sola y te avisamos." },
  { para: "pacientes", pregunta: "¿Puedo cancelar y que me devuelvan mi pago?", respuesta: "Si pagaste con tarjeta y cancelas con 24 horas o más de anticipación, sí. Si el terapeuta cancela, el reembolso es completo." },
  { para: "pacientes", pregunta: "No me llegó el correo de confirmación, ¿qué hago?", respuesta: "Revisa tu carpeta de spam. Tu cita aparece en Mis citas aunque el correo no llegue. Si el correo está mal escrito, tu terapeuta puede ayudarte a corregirlo." },
  { para: "pacientes", pregunta: "¿Mi información es privada?", respuesta: "Sí. Tus datos se usan solo para gestionar tus citas; consulta el Aviso de Privacidad para más detalle." },
  { para: "pacientes", pregunta: "¿Puedo cambiar de terapeuta si no me siento cómodo?", respuesta: "Sí. Puedes probar una primera sesión y decidir si continúas con esa persona o buscas a otra." },
  // Ambos
  { para: "ambos", pregunta: "¿Cómo contacto al equipo de Lemy?", respuesta: "Escríbenos a hola@lemy.mx y te respondemos lo antes posible." },
];

// ───────────────────────── Utilidades ─────────────────────────

export const AYUDA_BASE = "/ayuda";

export function ayudaUrl(a: Pick<AyudaArticulo, "publico" | "slug">) {
  return `${AYUDA_BASE}/${a.publico}/${a.slug}`;
}

export function articulosDe(publico: Publico) {
  return AYUDA_ARTICULOS.filter((a) => a.publico === publico);
}

export function faqDe(publico: Publico) {
  return AYUDA_FAQ.filter((f) => f.para === publico || f.para === "ambos");
}

/** Busca por slug actual o antiguo (para redirecciones y para los botones de ayuda del panel). */
export function buscarArticulo(slug: string) {
  return AYUDA_ARTICULOS.find((a) => a.slug === slug || a.slugsAntiguos?.includes(slug));
}

export function articuloPorRuta(publico: string, slug: string) {
  return AYUDA_ARTICULOS.find((a) => a.publico === publico && a.slug === slug);
}

/** URL completa de un artículo a partir de su slug (nuevo o antiguo); si no existe, el centro de ayuda. */
export function ayudaHref(slug?: string) {
  const a = slug ? buscarArticulo(slug) : undefined;
  return a ? ayudaUrl(a) : AYUDA_BASE;
}

// ───────────────────────── Búsqueda ─────────────────────────

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*/g, "");

export type ResultadoAyuda = {
  tipo: "articulo" | "pregunta";
  publico: Publico;
  titulo: string;
  resumen: string;
  href: string;
  puntos: number;
};

/** Busca por palabras en artículos y preguntas frecuentes (sin acentos, sin importar mayúsculas). */
export function buscarAyuda(consulta: string, limite = 12): ResultadoAyuda[] {
  const palabras = norm(consulta)
    .split(/\s+/)
    .filter((w) => w.length > 1);
  if (!palabras.length) return [];
  const out: ResultadoAyuda[] = [];

  for (const a of AYUDA_ARTICULOS) {
    const titulo = norm(`${a.titulo} ${a.seoTitulo}`);
    const resumen = norm(a.resumen);
    const cuerpo = norm([...(a.pasos ?? []), ...a.cuerpo, ...(a.faq ?? []).flatMap((f) => [f.pregunta, f.respuesta])].join(" "));
    let puntos = 0;
    let ok = true;
    for (const w of palabras) {
      const p = (titulo.includes(w) ? 6 : 0) + (resumen.includes(w) ? 3 : 0) + (cuerpo.includes(w) ? 1 : 0);
      if (!p) {
        ok = false;
        break;
      }
      puntos += p;
    }
    if (ok) out.push({ tipo: "articulo", publico: a.publico, titulo: a.titulo, resumen: a.resumen, href: ayudaUrl(a), puntos });
  }

  for (const f of AYUDA_FAQ) {
    const pregunta = norm(f.pregunta);
    const respuesta = norm(f.respuesta);
    let puntos = 0;
    let ok = true;
    for (const w of palabras) {
      const p = (pregunta.includes(w) ? 4 : 0) + (respuesta.includes(w) ? 1 : 0);
      if (!p) {
        ok = false;
        break;
      }
      puntos += p;
    }
    if (!ok) continue;
    const publico: Publico = f.para === "pacientes" ? "pacientes" : "terapeutas";
    out.push({
      tipo: "pregunta",
      publico,
      titulo: f.pregunta,
      resumen: f.respuesta.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*/g, ""),
      href: `/ayuda/${publico}#preguntas-frecuentes`,
      puntos,
    });
  }

  return out.sort((x, y) => y.puntos - x.puntos).slice(0, limite);
}
