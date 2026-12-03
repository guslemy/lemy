// Catálogo estandarizado de estados y ciudades para perfiles de terapeutas y
// pacientes. Es una lista curada de las ciudades principales de cada estado (no
// los ~2,400 municipios); quien no encuentre la suya elige "Otra ciudad" y la
// escribe, y se normaliza igual. Se compara siempre con normalizeCity() para que
// "Ciudad de Mexico", "ciudad de méxico " y "CDMX" cuenten como una sola.

export const OTRA_CIUDAD = "__otra";

export const CIUDADES_POR_ESTADO: Record<string, string[]> = {
  Aguascalientes: ["Aguascalientes"],
  "Baja California": ["Tijuana", "Mexicali", "Ensenada", "Tecate", "Rosarito"],
  "Baja California Sur": ["La Paz", "Los Cabos", "Comondú"],
  Campeche: ["Campeche", "Ciudad del Carmen"],
  Chiapas: ["Tuxtla Gutiérrez", "San Cristóbal de las Casas", "Tapachula", "Comitán de Domínguez", "Palenque"],
  Chihuahua: ["Chihuahua", "Ciudad Juárez", "Cuauhtémoc", "Delicias", "Parral"],
  "Ciudad de México": ["Ciudad de México"],
  Coahuila: ["Saltillo", "Torreón", "Monclova", "Piedras Negras", "Ramos Arizpe"],
  Colima: ["Colima", "Manzanillo", "Tecomán"],
  Durango: ["Durango", "Gómez Palacio", "Lerdo"],
  Guanajuato: ["León", "Guanajuato", "Irapuato", "Celaya", "Salamanca", "San Miguel de Allende", "Silao"],
  Guerrero: ["Acapulco", "Chilpancingo", "Zihuatanejo", "Taxco", "Iguala"],
  Hidalgo: ["Pachuca", "Tulancingo", "Tula de Allende"],
  Jalisco: ["Guadalajara", "Zapopan", "Tlaquepaque", "Tonalá", "Puerto Vallarta", "Tlajomulco de Zúñiga"],
  México: ["Toluca", "Naucalpan", "Ecatepec", "Nezahualcóyotl", "Tlalnepantla", "Metepec", "Texcoco", "Cuautitlán Izcalli", "Atizapán de Zaragoza", "Huixquilucan"],
  Michoacán: ["Morelia", "Uruapan", "Zamora", "Lázaro Cárdenas", "Pátzcuaro"],
  Morelos: ["Cuernavaca", "Cuautla", "Jiutepec", "Temixco"],
  Nayarit: ["Tepic", "Bahía de Banderas", "Xalisco"],
  "Nuevo León": ["Monterrey", "San Pedro Garza García", "San Nicolás de los Garza", "Guadalupe", "Apodaca", "Santa Catarina", "Escobedo"],
  Oaxaca: [
    "Oaxaca de Juárez",
    "Santa Cruz Xoxocotlán",
    "San Agustín de las Juntas",
    "Santa Lucía del Camino",
    "San Sebastián Tutla",
    "Tlalixtac de Cabrera",
    "Salina Cruz",
    "Juchitán de Zaragoza",
    "Santa María Huatulco",
    "San Pedro Mixtepec (Puerto Escondido)",
    "San Juan Bautista Tuxtepec",
    "Heroica Ciudad de Huajuapan de León",
    "Santiago Pinotepa Nacional",
    "Heroica Ciudad de Tlaxiaco",
    "Matías Romero Avendaño",
  ],
  Puebla: ["Puebla", "Tehuacán", "San Andrés Cholula", "San Pedro Cholula", "Atlixco", "Teziutlán"],
  Querétaro: ["Querétaro", "San Juan del Río", "Corregidora", "El Marqués"],
  "Quintana Roo": ["Cancún", "Playa del Carmen", "Chetumal", "Tulum", "Cozumel"],
  "San Luis Potosí": ["San Luis Potosí", "Soledad de Graciano Sánchez", "Ciudad Valles"],
  Sinaloa: ["Culiacán", "Mazatlán", "Los Mochis", "Guasave"],
  Sonora: ["Hermosillo", "Ciudad Obregón", "Nogales", "San Luis Río Colorado", "Guaymas"],
  Tabasco: ["Villahermosa", "Cárdenas", "Comalcalco"],
  Tamaulipas: ["Reynosa", "Tampico", "Matamoros", "Ciudad Victoria", "Nuevo Laredo", "Ciudad Madero"],
  Tlaxcala: ["Tlaxcala", "Apizaco", "Huamantla"],
  Veracruz: ["Veracruz", "Xalapa", "Coatzacoalcos", "Córdoba", "Poza Rica", "Boca del Río", "Orizaba", "Minatitlán"],
  Yucatán: ["Mérida", "Valladolid", "Progreso", "Kanasín"],
  Zacatecas: ["Zacatecas", "Fresnillo", "Guadalupe"],
};

export const ESTADOS = Object.keys(CIUDADES_POR_ESTADO);

// Para comparar ciudades sin que importen acentos, mayúsculas ni espacios.
export function normalizeCity(raw: string | null | undefined): string {
  const t = (raw ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Alias comunes.
  if (["cdmx", "ciudad de mexico", "mexico df", "df", "distrito federal"].includes(t)) return "ciudad de mexico";
  if (t === "oaxaca") return "oaxaca de juarez";
  return t;
}

export function sameCity(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizeCity(a);
  const nb = normalizeCity(b);
  return Boolean(na) && na === nb;
}

// Ordena y limpia lo que escribe alguien en "Otra ciudad".
export function cleanCityInput(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()))
    .join(" ");
}
