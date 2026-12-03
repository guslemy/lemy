import Link from "next/link";

// Aviso dentro del producto (requisito de la verificación de Google: debe
// verse de forma destacada, junto al punto donde se pide el permiso de
// Calendar). Debe coincidir con lo que dice la sección "Información de
// Google" del Aviso de Privacidad (/privacidad#google) — si se cambia uno,
// cambiar el otro.
export function GoogleCalendarDisclosure({ className = "" }: { className?: string }) {
  return (
    <p className={`text-[0.78rem] leading-relaxed text-[#5A665F] ${className}`}>
      Lemy usa tu Calendario solo para saber qué horarios ya están ocupados, y crear, mover o
      cancelar las citas de tus pacientes de Lemy. Más detalles en el{" "}
      <Link href="/privacidad#google" className="underline">
        Aviso de Privacidad
      </Link>
      .
    </p>
  );
}
