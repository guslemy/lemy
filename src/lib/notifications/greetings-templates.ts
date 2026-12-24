import { wrap } from "@/lib/notifications/emailTemplates";

// Felicitaciones de temporada (Navidad y Año Nuevo) para toda la base de Lemy.
// Dos correos (uno por fecha) y, en cada uno, una versión para pacientes y otra
// para terapeutas. Tono: cálido, breve, sin vender nada fuerte (tú, arroba inclusiva).

export type GreetingOccasion = "navidad" | "anio_nuevo";
export type GreetingAudience = "patient" | "therapist";

const BTN =
  "display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;";

export function seasonalGreeting(params: { occasion: GreetingOccasion; audience: GreetingAudience; name: string }) {
  const { occasion, audience, name } = params;
  const hi = `<h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola, ${name}</h1>`;

  if (occasion === "navidad") {
    if (audience === "patient") {
      return {
        subject: "Feliz Navidad de parte de Lemy",
        html: wrap(`
      ${hi}
      <p style="font-size: 17px; color: #21382b; font-family: Georgia, serif;">Feliz Navidad.</p>
      <p>Estas fechas no se sienten igual para todas las personas: hay quien las disfruta y hay quien las atraviesa como puede. Cualquiera que sea tu caso, está bien.</p>
      <p>Que estos días te encuentren con calma, con alguien que te escuche y con un poco de descanso. Gracias por confiar en Lemy este año.</p>
      <p style="color: #5A665F;">Te mandamos un abrazo.</p>
    `),
      };
    }
    return {
      subject: "Feliz Navidad, gracias por acompañar a tanta gente",
      html: wrap(`
      ${hi}
      <p style="font-size: 17px; color: #21382b; font-family: Georgia, serif;">Feliz Navidad.</p>
      <p>Este año acompañaste a personas en momentos que no siempre son fáciles de sostener. Gracias por hacerlo con cuidado, y gracias por construir Lemy con nosotros desde el principio.</p>
      <p>En estos días, procura también tu propio descanso: te lo has ganado. Si vas a cerrar fechas en tu agenda, lo haces en un minuto desde tu panel.</p>
      <p style="margin: 22px 0 0;"><a href="https://lemy.mx/dashboard/disponibilidad" style="${BTN}">Revisar mi disponibilidad →</a></p>
    `),
    };
  }

  // Año Nuevo
  if (audience === "patient") {
    return {
      subject: "Feliz año nuevo: un paso a la vez",
      html: wrap(`
      ${hi}
      <p style="font-size: 17px; color: #21382b; font-family: Georgia, serif;">Feliz año nuevo.</p>
      <p>No hace falta tener todo resuelto para empezar un año: a veces basta con un primer paso pequeño, y cuidar de ti ya es uno.</p>
      <p>Si este año quieres acompañarte con terapia, o retomarla, aquí estamos. Y si no, también: gracias por ser parte de Lemy.</p>
      <p style="margin: 22px 0 0;"><a href="https://lemy.mx/buscar" style="${BTN}">Encontrar a mi terapeuta →</a></p>
    `),
    };
  }
  return {
    subject: "Feliz año nuevo: gracias por ser de los primeros en Lemy",
    html: wrap(`
      ${hi}
      <p style="font-size: 17px; color: #21382b; font-family: Georgia, serif;">Feliz año nuevo.</p>
      <p>Gracias por ser parte de los primeros terapeutas de Lemy. Lo que nos has dicho y lo que has probado este año nos ha ayudado a construir una herramienta mejor para ti y para tus pacientes.</p>
      <p>Para 2027 queremos que Lemy te quite trabajo administrativo y te traiga pacientes que sí buscan lo que tú ofreces. Si hay algo que te haga falta, respóndenos a este correo: lo leemos.</p>
      <p style="margin: 22px 0 0;"><a href="https://lemy.mx/dashboard" style="${BTN}">Ir a mi panel →</a></p>
    `),
  };
}
