import { hoyEnArgentina, sumarDias } from "@/lib/formato";

/**
 * Prototipo del asistente: entiende órdenes improvisadas de agenda ("guardá viaje para mañana a
 * Salta", "agendá el lunes 14 con la camioneta a Bariloche") sin IA. Saca destino, fecha y unidad
 * del texto ya normalizado (sin tildes ni signos) y dice qué falta. La versión real lo hará el
 * modelo con herramientas; esto sirve para que el prototipo aguante lo que dicte el dueño.
 */

/** Verbos de orden: con ellos, "viaje" deja de ser una pregunta. */
const VERBO =
  /\b(agenda(r|me)?|reserva(r|me)?|programa(r|me)?|anota(r|me)?|guarda(r|me)?|carga(r|me)?|crea(r|me)?|arma(r|me)?|agrega(r|me)?|suma(r|me)?|pone(r|me)?|mete(r|me)?|haceme|hace|necesito|quiero|nuevo)\b/;
const SOBRE_AGENDA = /\b(viaje|viajes|amarok|camioneta|mosquito|camion|unidad)\b/;

/** Empieza como pregunta: "qué viajes…", "está libre…". Sin signos, porque el dictado no los pone. */
const PREGUNTA = /^(que|cual|cuales|cuando|cuanto|cuanta|cuantos|cuantas|quien|quienes|donde|como|esta|estan|hay|tengo|tiene|me|sale|salen|hizo)\b/;

/**
 * Orden de agenda: con verbo ("guardá viaje…") o, sin verbo, cuando dice viaje + destino + fecha o
 * unidad ("lunes que viene viaje a Córdoba con la Amarok"). Una pregunta nunca es orden.
 */
export function esOrden(texto: string, pregunta: string = texto, hoy: string = hoyEnArgentina()): boolean {
  if (pregunta.includes("?") || PREGUNTA.test(texto)) return false;
  if (VERBO.test(texto) && SOBRE_AGENDA.test(texto)) return true;
  if (!/\bviaje\b/.test(texto)) return false;
  const o = interpretarOrden(texto, hoy);
  return Boolean(o.destino && (o.fecha || o.choque || o.unidad || o.unidadAmbigua));
}

export type Unidad = "la Amarok" | "el Mosquito 1" | "el Mosquito 2";
export const UNIDADES: Unidad[] = ["la Amarok", "el Mosquito 1", "el Mosquito 2"];

/** Días que la unidad queda ocupada (ida y vuelta), de ejemplo. La versión real usa los km de la tarifa. */
const DESTINOS: Record<string, { nombre: string; dias: number }> = {
  bariloche: { nombre: "Bariloche", dias: 4 },
  salta: { nombre: "Salta", dias: 4 },
  jujuy: { nombre: "Jujuy", dias: 4 },
  tucuman: { nombre: "Tucumán", dias: 3 },
  mendoza: { nombre: "Mendoza", dias: 3 },
  neuquen: { nombre: "Neuquén", dias: 3 },
  cordoba: { nombre: "Córdoba", dias: 2 },
  rosario: { nombre: "Rosario", dias: 1 },
  "mar del plata": { nombre: "Mar del Plata", dias: 1 },
  "la plata": { nombre: "La Plata", dias: 1 },
  montevideo: { nombre: "Montevideo", dias: 2 },
  santiago: { nombre: "Santiago de Chile", dias: 4 },
};

const DIAS_SEMANA = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const NOMBRE_DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** Palabras que cortan el destino: "a Salta el lunes con la Amarok" → "salta". */
const CORTE = new Set(["el", "la", "los", "con", "para", "de", "del", "manana", "hoy", "pasado", "y", "que", "en", ...DIAS_SEMANA]);

function diaSemana(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}

/** "jueves 10/12" */
export function textoFecha(iso: string): string {
  return `${NOMBRE_DIA[diaSemana(iso)]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export type Orden = {
  destino?: string;
  dias: number;
  fecha?: string;
  unidad?: Unidad;
  /** "el camión" cuando hay dos. */
  unidadAmbigua?: boolean;
  /** "lunes 15" cuando el 15 es martes: las dos fechas posibles. */
  choque?: { porDia: string; porNumero: string };
};

function leerDestino(texto: string): string | undefined {
  for (const clave of Object.keys(DESTINOS)) if (new RegExp(`\\b${clave}\\b`).test(texto)) return DESTINOS[clave].nombre;
  // "a <lugar>" o "para <lugar>" que no sea una fecha
  const m = /\b(?:a|hacia|para)\s+([a-zñ]+(?:\s+[a-zñ]+){0,2})/g;
  for (const r of texto.matchAll(m)) {
    const palabras: string[] = [];
    for (const p of r[1].split(" ")) {
      if (CORTE.has(p) || /^\d/.test(p)) break;
      palabras.push(p);
    }
    if (palabras.length && !["la", "el"].includes(palabras[0])) return palabras.map((p) => p[0].toUpperCase() + p.slice(1)).join(" ");
  }
  return undefined;
}

function leerUnidad(texto: string): Pick<Orden, "unidad" | "unidadAmbigua"> {
  if (/\b(amarok|camioneta|carro)\b/.test(texto)) return { unidad: "la Amarok" };
  if (/\b(mosquito|camion) (1|uno)\b/.test(texto)) return { unidad: "el Mosquito 1" };
  if (/\b(mosquito|camion) (2|dos)\b/.test(texto)) return { unidad: "el Mosquito 2" };
  if (/\b(mosquito|camion)\b/.test(texto)) return { unidadAmbigua: true };
  return {};
}

/** Próxima fecha (desde mañana si es un día de la semana) que cumple la condición. */
function proximo(hoy: string, cumple: (iso: string) => boolean, desde = 1): string {
  for (let i = desde; i < 400; i++) {
    const f = sumarDias(hoy, i);
    if (cumple(f)) return f;
  }
  return hoy;
}

function leerFecha(texto: string, hoy: string): Pick<Orden, "fecha" | "choque"> {
  if (/\bpasado manana\b/.test(texto)) return { fecha: sumarDias(hoy, 2) };
  if (/\bmanana\b/.test(texto)) return { fecha: sumarDias(hoy, 1) };
  if (/\bhoy\b/.test(texto)) return { fecha: hoy };

  let porNumero: string | undefined;
  const numMes = /\b(\d{1,2})(?:\s+de)?\s+(\d{1,2}|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\b/.exec(texto);
  const soloNum = /\b(?:el|dia)\s+(\d{1,2})\b/.exec(texto) ?? new RegExp(`\\b(?:${DIAS_SEMANA.join("|")})\\s+(\\d{1,2})\\b`).exec(texto);
  if (numMes) {
    const dia = +numMes[1];
    const mes = /^\d/.test(numMes[2]) ? +numMes[2] : MESES.findIndex((m) => m.startsWith(numMes[2])) + 1;
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) porNumero = proximo(hoy, (f) => +f.slice(8, 10) === dia && +f.slice(5, 7) === mes, 0);
  } else if (soloNum && +soloNum[1] >= 1 && +soloNum[1] <= 31) {
    porNumero = proximo(hoy, (f) => +f.slice(8, 10) === +soloNum[1], 0);
  }

  const nombre = DIAS_SEMANA.findIndex((d) => new RegExp(`\\b${d}\\b`).test(texto));
  const porDia = nombre >= 0 ? proximo(hoy, (f) => diaSemana(f) === nombre) : undefined;

  if (porNumero && nombre >= 0 && diaSemana(porNumero) !== nombre) return { choque: { porDia: porDia!, porNumero } };
  return { fecha: porNumero ?? porDia };
}

export function interpretarOrden(texto: string, hoy: string = hoyEnArgentina()): Orden {
  const destino = leerDestino(texto);
  const clave = Object.keys(DESTINOS).find((k) => DESTINOS[k].nombre === destino);
  return { destino, dias: clave ? DESTINOS[clave].dias : 2, ...leerUnidad(texto), ...leerFecha(texto, hoy) };
}

/** Frase de orden completa a partir de las partes: la usan las opciones para volver a preguntar. */
export function frase(o: { destino?: string; fecha?: string; unidad?: Unidad }): string {
  return ["Agendá un viaje", o.destino && `a ${o.destino}`, o.fecha && `el ${textoFecha(o.fecha)}`, o.unidad && `con ${o.unidad}`]
    .filter(Boolean)
    .join(" ");
}
