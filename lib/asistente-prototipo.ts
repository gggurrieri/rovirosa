import { formatearPlata } from "@/lib/formato";
import type { TonoChip } from "@/components/ui";

/**
 * Prototipo del asistente (docs/asistente-propuesta.md): respuestas FIJAS con datos de ejemplo,
 * sin IA y sin leer la base. Sirve para mostrarle la pantalla a un dueño y ver si la entiende y
 * la usaría antes de gastar en la API. Nada de esto son datos reales.
 */

export type Fila = { texto: string; monto?: string; chip?: { texto: string; tono: TonoChip }; boton?: string };

export type Respuesta = {
  clave: string;
  /** Una o dos oraciones: lo primero que lee el dueño. */
  resumen: string[];
  filas?: Fila[];
  /** Acción principal sugerida (en el prototipo no hace nada). */
  accion?: string;
  /** Pregunta de vuelta con opciones, cuando la pregunta es ambigua. */
  opciones?: string[];
};

const $ = (pesos: number) => formatearPlata(pesos * 100);

export const SUGERENCIAS = ["¿Quién me debe más?", "¿Qué viajes salen mañana?", "¿Quién me pagó esta semana?"] as const;

const RESPUESTAS: Record<string, Respuesta> = {
  ambiguo: {
    clave: "ambiguo",
    resumen: ["Tenés dos clientes que se llaman parecido. ¿Cuál?"],
    opciones: ["¿Cuánto me debe Pérez Autos?", "¿Cuánto me debe Pérez Hnos.?"],
  },
  perezAutos: {
    clave: "perezAutos",
    resumen: [`Pérez Autos te debe ${$(1_850_000)} en 3 autos.`, "El más viejo se entregó el 02/11 (37 días)."],
    filas: [
      { texto: "Ford Mustang · 02/11", monto: $(850_000), chip: { texto: "Vencido", tono: "peligro" }, boton: "Ver viaje" },
      { texto: "BMW M3 · 10/11", monto: $(600_000), chip: { texto: "Vencido", tono: "peligro" }, boton: "Ver viaje" },
      { texto: "Audi RS3 · 01/12", monto: $(400_000), chip: { texto: "Pendiente", tono: "neutro" }, boton: "Ver viaje" },
    ],
    accion: "Recordar por WhatsApp",
  },
  perezHnos: {
    clave: "perezHnos",
    resumen: ["Pérez Hnos. no te debe nada.", `Su último pago fue el 28/11, ${$(720_000)}.`],
  },
  deuda: {
    clave: "deuda",
    resumen: [`Te deben ${$(4_310_000)} entre 4 clientes. ${$(2_650_000)} ya están vencidos.`, "Quien más te debe es Pérez Autos."],
    filas: [
      { texto: "Pérez Autos · 3 autos", monto: $(1_850_000), chip: { texto: "Vencido", tono: "peligro" }, boton: "Ver cliente" },
      { texto: "Classic Garage · 2 autos", monto: $(1_200_000), chip: { texto: "Vencido", tono: "peligro" }, boton: "Ver cliente" },
      { texto: "Concesionaria Norte · 1 auto", monto: $(860_000), chip: { texto: "Pendiente", tono: "neutro" }, boton: "Ver cliente" },
      { texto: "Martín Gómez · 1 auto", monto: $(400_000), chip: { texto: "Pendiente", tono: "neutro" }, boton: "Ver cliente" },
    ],
    accion: "Ver cobros vencidos",
  },
  viajes: {
    clave: "viajes",
    resumen: ["Mañana sale 1 viaje. La Amarok queda libre."],
    filas: [
      { texto: "Mosquito 1 · José C. Paz → Córdoba · 8 autos · Juan", chip: { texto: "Programado", tono: "neutro" }, boton: "Ver viaje" },
      { texto: "Mosquito 2 · vuelve de Rosario a la tarde", chip: { texto: "En viaje", tono: "info" }, boton: "Ver viaje" },
    ],
    accion: "Ver calendario",
  },
  cobros: {
    clave: "cobros",
    resumen: [`Esta semana te pagaron ${$(3_200_000)} en 4 pagos.`, `${$(1_100_000)} eran de autos que ya estaban vencidos.`],
    filas: [
      { texto: "Classic Garage · lunes 07/12", monto: $(1_100_000), chip: { texto: "Recuperado", tono: "exito" } },
      { texto: "Pérez Hnos. · martes 08/12", monto: $(720_000) },
      { texto: "Concesionaria Norte · martes 08/12", monto: $(980_000) },
      { texto: "Martín Gómez · miércoles 09/12", monto: $(400_000) },
    ],
    accion: "Ver cobros",
  },
  combustible: {
    clave: "combustible",
    resumen: [`En noviembre gastaste ${$(2_140_000)} en combustible, 12 % más que en octubre (${$(1_910_000)}).`, "El Mosquito 2 cargó 9 % más de lo esperado para sus kilómetros."],
    filas: [
      { texto: "Mosquito 1", monto: $(1_020_000), chip: { texto: "Normal", tono: "exito" } },
      { texto: "Mosquito 2", monto: $(890_000), chip: { texto: "9 % de más", tono: "advertencia" } },
      { texto: "Amarok", monto: $(230_000), chip: { texto: "Normal", tono: "exito" } },
    ],
    accion: "Ver gastos",
  },
  mantenimiento: {
    clave: "mantenimiento",
    resumen: ["Al Mosquito 2 le toca el service en 1.200 km, unos 2 viajes.", "El seguro de la Amarok vence el 20/12."],
    accion: "Ver mantenimiento",
  },
  ganancia: {
    clave: "ganancia",
    resumen: [`En noviembre facturaste ${$(9_800_000)} y gastaste ${$(5_350_000)}.`, `Te quedó una ganancia de ${$(4_450_000)} (45 %).`],
    filas: [
      { texto: "Facturado", monto: $(9_800_000) },
      { texto: "Gastos de viaje y choferes", monto: $(3_900_000) },
      { texto: "Costos fijos", monto: $(1_450_000) },
    ],
    accion: "Ver métricas",
  },
  fueraDeTema: {
    clave: "fueraDeTema",
    resumen: ["Solo puedo responder sobre tus viajes, cobros, gastos y camiones."],
    opciones: [...SUGERENCIAS],
  },
  noSe: {
    clave: "noSe",
    resumen: ["Esa todavía no la sé responder en este prototipo.", "En la versión real voy a buscarla en tus viajes, cobros y gastos."],
    opciones: [...SUGERENCIAS],
  },
};

/** Sin tildes, en minúscula y sin signos: para comparar palabras. */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** El orden importa: "¿cuánto me falta cobrar?" es deuda, "¿quién me pagó?" es cobros. */
const REGLAS: [RegExp, string][] = [
  [/\bperez\b.*\bhnos?\b|\bhermanos\b/, "perezHnos"],
  [/\bperez\b.*\bautos?\b/, "perezAutos"],
  [/\bperez\b/, "ambiguo"],
  [/\b(clima|lluvia|dolar|futbol|chiste|receta)\b/, "fueraDeTema"],
  [/\b(debe|deben|deuda|adeud|vencid|saldo|falta cobrar|me falta)/, "deuda"],
  [/\b(pago|pagaron|pagos|cobre|cobramos|cobraste|cobros|entro plata)/, "cobros"],
  [/\b(combustible|gasoil|diesel|nafta|litros)/, "combustible"],
  [/\b(service|mantenimiento|vtv|seguro|cubiertas|aceite|vence|vencimiento)/, "mantenimiento"],
  [/\b(gane|ganancia|gananci|ganamos|resultado|facture|facturacion|margen|gaste|gastos?)\b/, "ganancia"],
  [/\b(viaje|viajes|sale|salen|manana|semana que viene|camion|camiones|mosquito|amarok|chofer|libre)/, "viajes"],
];

/** Elige la respuesta de ejemplo para lo que escribió o dictó el dueño. */
export function responder(pregunta: string): Respuesta {
  const texto = normalizar(pregunta);
  if (!texto) return RESPUESTAS.noSe;
  for (const [regla, clave] of REGLAS) {
    if (regla.test(texto)) return RESPUESTAS[clave];
  }
  return RESPUESTAS.noSe;
}
