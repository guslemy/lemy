import { wrap } from "@/lib/notifications/emailTemplates";

// Felicitaciones de temporada (Navidad y Año Nuevo) para toda la base de Lemy.
// Dos correos (uno por fecha) y, en cada uno, una versión para pacientes y otra
// para terapeutas. Tono: cálido, breve, sin vender nada fuerte (tú, arroba inclusiva).

export type GreetingOccasion = "navidad" | "anio_nuevo";
export type GreetingAudience = "patient" | "therapist";

const WISH = "font-size: 17px; color: #21382b; font-family: Georgia, serif; margin-top: 18px;";

// Solo el nombre de pila: sin títulos (Mtra., Dr., Lic.…) ni apellidos.
export function greetingFirstName(raw: string | null | undefined): string {
  const words = String(raw ?? "")
    .replace(/[.,]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !/^(mtro|mtra|dr|dra|lic|psic|ps|ma|mc|c|mtr)$/i.test(w));
  return words[0] ?? "";
}

export function seasonalGreeting(params: { occasion: GreetingOccasion; audience: GreetingAudience; name: string }) {
  const { occasion, audience } = params;
  const first = greetingFirstName(params.name);
  const hi = `<h1 style="font-size: 21px; margin: 0 0 14px; color: #21382b; font-weight: 600;">Hola${first ? `, ${first}` : ""}</h1>`;

  if (occasion === "navidad") {
    if (audience === "patient") {
      return {
        subject: "¡Feliz Navidad de parte de Lemy!",
        html: wrap(`
      ${hi}
      <p>¡Llegó la Navidad! 🎄 Esperamos que estos días estén llenos de buena compañía, risas, comida rica y todo lo que más disfrutas. 🎁</p>
      <p>Date tiempo para descansar, convivir con quienes quieres y celebrar. ✨ Gracias por ser parte de Lemy este año. 💚</p>
      <p style="${WISH}">El equipo de Lemy te desea una ¡Feliz Navidad! 🎅</p>
    `),
      };
    }
    return {
      subject: "¡Feliz Navidad, gracias por acompañar a tanta gente!",
      html: wrap(`
      ${hi}
      <p>Este año acompañaste a personas en momentos que no siempre son fáciles de sostener. 🌟 Gracias por cuidar a los tuyos, y gracias por construir Lemy con nosotros desde el principio. 💚</p>
      <p>Esperamos que estos días estén llenos de compañía, risas, comida rica y todo lo que más disfrutas. 🎄</p>
      <p style="${WISH}">El equipo de Lemy te desea una ¡Feliz Navidad! 🎅</p>
    `),
    };
  }

  // Año Nuevo (solo para celebrar: sin botones ni ventas)
  if (audience === "patient") {
    return {
      subject: "¡Feliz año nuevo de parte de Lemy!",
      html: wrap(`
      ${hi}
      <p style="font-size: 17px; color: #21382b; font-family: Georgia, serif;">¡Feliz año nuevo! 🎆</p>
      <p>Que este nuevo año venga lleno de alegrías, sorpresas bonitas y muchos momentos para disfrutar. 🎉 ¡Brindamos por todo lo que viene! 🥂</p>
      <p>Gracias por ser parte de Lemy. 💚</p>
    `),
    };
  }
  return {
    subject: "¡Feliz año nuevo, gracias por ser de los primeros en Lemy!",
    html: wrap(`
      ${hi}
      <p>Gracias por ser parte de los primeros terapeutas de Lemy. 💚 Lo que nos has dicho y lo que has probado este año nos ha ayudado a construir una herramienta mejor para ti y para tus pacientes. 🌱</p>
      <p>Nuestro objetivo este nuevo año es quitarte más trabajo administrativo, y conseguir más pacientes que buscan lo que tú ofreces. 🚀</p>
      <p>Y si podemos ayudarte a cumplir tus objetivos, ¡avísanos! 🙌</p>
      <p style="${WISH}">¡Feliz año nuevo! 🎆</p>
    `),
  };
}
