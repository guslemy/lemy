// Calendario de días festivos y no laborables de México, calculado por año (sin listas a mano).
//
// "oficial" = descanso obligatorio por la Ley Federal del Trabajo (art. 74): 1 de enero, primer lunes
// de febrero, tercer lunes de marzo, 1 de mayo, 16 de septiembre, tercer lunes de noviembre, 25 de
// diciembre y el 1 de octubre cuando cambia el Poder Ejecutivo Federal (cada 6 años: 2024, 2030…).
// "costumbre" = días que mucha gente no trabaja aunque no sean de descanso obligatorio (Semana Santa,
// Día de Muertos, Virgen de Guadalupe, Nochebuena y Fin de Año).
//
// Cada GRUPO es un correo: fechas cercanas se avisan juntas (p. ej. Nochebuena, Navidad, Fin de Año y
// Año Nuevo salen en un solo recordatorio).

export type HolidayDate = { iso: string; name: string; kind: "oficial" | "costumbre" };
export type HolidayGroup = { key: string; title: string; dates: HolidayDate[] };

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

// n-ésimo lunes del mes (n = 1, 2, 3…).
function nthMonday(year: number, month: number, n: number) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = domingo
  const offset = (8 - first) % 7; // días hasta el primer lunes
  return iso(year, month, 1 + offset + (n - 1) * 7);
}

// Domingo de Pascua (algoritmo de Meeus/Jones/Butcher).
function easterSunday(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function shift(date: Date, days: number) {
  const d = new Date(date.getTime() + days * 86400000);
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function holidayGroupsForYear(year: number): HolidayGroup[] {
  const easter = easterSunday(year);
  const groups: HolidayGroup[] = [
    {
      key: `constitucion-${year}`,
      title: "Día de la Constitución",
      dates: [{ iso: nthMonday(year, 2, 1), name: "Día de la Constitución", kind: "oficial" }],
    },
    {
      key: `juarez-${year}`,
      title: "Natalicio de Benito Juárez",
      dates: [{ iso: nthMonday(year, 3, 3), name: "Natalicio de Benito Juárez", kind: "oficial" }],
    },
    {
      key: `semana-santa-${year}`,
      title: "Semana Santa",
      dates: [
        { iso: shift(easter, -3), name: "Jueves Santo", kind: "costumbre" },
        { iso: shift(easter, -2), name: "Viernes Santo", kind: "costumbre" },
      ],
    },
    {
      key: `trabajo-${year}`,
      title: "Día del Trabajo",
      dates: [{ iso: iso(year, 5, 1), name: "Día del Trabajo", kind: "oficial" }],
    },
    {
      key: `independencia-${year}`,
      title: "Día de la Independencia",
      dates: [{ iso: iso(year, 9, 16), name: "Día de la Independencia", kind: "oficial" }],
    },
    {
      key: `muertos-${year}`,
      title: "Día de Muertos",
      dates: [{ iso: iso(year, 11, 2), name: "Día de Muertos", kind: "costumbre" }],
    },
    {
      key: `revolucion-${year}`,
      title: "Día de la Revolución",
      dates: [{ iso: nthMonday(year, 11, 3), name: "Día de la Revolución", kind: "oficial" }],
    },
    {
      key: `guadalupe-${year}`,
      title: "Día de la Virgen de Guadalupe",
      dates: [{ iso: iso(year, 12, 12), name: "Día de la Virgen de Guadalupe", kind: "costumbre" }],
    },
    {
      key: `fin-de-ano-${year}`,
      title: "Navidad y Año Nuevo",
      dates: [
        { iso: iso(year, 12, 24), name: "Nochebuena", kind: "costumbre" },
        { iso: iso(year, 12, 25), name: "Navidad", kind: "oficial" },
        { iso: iso(year, 12, 31), name: "Fin de Año", kind: "costumbre" },
        { iso: iso(year + 1, 1, 1), name: "Año Nuevo", kind: "oficial" },
      ],
    },
  ];
  // Cambio de Poder Ejecutivo Federal: 1 de octubre cada 6 años (2024, 2030, 2036…).
  if ((year - 2024) % 6 === 0 && year >= 2024) {
    groups.push({
      key: `poder-ejecutivo-${year}`,
      title: "Transmisión del Poder Ejecutivo Federal",
      dates: [{ iso: iso(year, 10, 1), name: "Transmisión del Poder Ejecutivo Federal", kind: "oficial" }],
    });
  }
  return groups.sort((a, b) => a.dates[0].iso.localeCompare(b.dates[0].iso));
}

// Todas las agrupaciones del año en curso y del siguiente (para cubrir el cambio de año).
export function upcomingHolidayGroups(year: number): HolidayGroup[] {
  return [...holidayGroupsForYear(year), ...holidayGroupsForYear(year + 1)].sort((a, b) =>
    a.dates[0].iso.localeCompare(b.dates[0].iso)
  );
}

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function formatHolidayDate(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[wd]} ${d} de ${MONTHS[m - 1]}`;
}
