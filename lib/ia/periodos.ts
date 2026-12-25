/**
 * Períodos del asistente: el modelo nunca calcula fechas. Pide "esta_semana" o "mes_pasado" y acá se
 * traduce a fechas (zona horaria de Argentina). La respuesta muestra el texto exacto del período usado.
 */
import { formatearFecha, hoyEnArgentina, sumarDias } from "../formato";

export const PERIODOS = [
  "hoy",
  "manana",
  "esta_semana",
  "semana_que_viene",
  "semana_pasada",
  "este_mes",
  "mes_pasado",
  "mes_que_viene",
  "proximos_30_dias",
  "ultimos_30_dias",
] as const;
export type Periodo = (typeof PERIODOS)[number];

export type Rango = { desde: string; hasta: string; texto: string };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** 0 = lunes … 6 = domingo, para una fecha "AAAA-MM-DD". */
function diaDeSemana(fecha: string): number {
  return (new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7;
}

function rangoMes(anio: number, mes: number): Rango {
  const desde = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const hasta = new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
  return { desde, hasta, texto: `${MESES[mes - 1]} de ${anio}` };
}

const entre = (desde: string, hasta: string, nombre: string): Rango => ({
  desde,
  hasta,
  texto: `${nombre} (del ${formatearFecha(desde)} al ${formatearFecha(hasta)})`,
});

/** El rango de fechas de un período, con "hoy" en Argentina. */
export function rangoDe(periodo: Periodo, ahora: Date = new Date()): Rango {
  const hoy = hoyEnArgentina(ahora);
  const lunes = sumarDias(hoy, -diaDeSemana(hoy));
  const [anio, mes] = hoy.split("-").map(Number);
  switch (periodo) {
    case "hoy":
      return { desde: hoy, hasta: hoy, texto: `hoy (${formatearFecha(hoy)})` };
    case "manana": {
      const m = sumarDias(hoy, 1);
      return { desde: m, hasta: m, texto: `mañana (${formatearFecha(m)})` };
    }
    case "esta_semana":
      return entre(lunes, sumarDias(lunes, 6), "esta semana");
    case "semana_que_viene":
      return entre(sumarDias(lunes, 7), sumarDias(lunes, 13), "la semana que viene");
    case "semana_pasada":
      return entre(sumarDias(lunes, -7), sumarDias(lunes, -1), "la semana pasada");
    case "este_mes":
      return rangoMes(anio, mes);
    case "mes_pasado":
      return mes === 1 ? rangoMes(anio - 1, 12) : rangoMes(anio, mes - 1);
    case "mes_que_viene":
      return mes === 12 ? rangoMes(anio + 1, 1) : rangoMes(anio, mes + 1);
    case "proximos_30_dias":
      return entre(hoy, sumarDias(hoy, 30), "los próximos 30 días");
    case "ultimos_30_dias":
      return entre(sumarDias(hoy, -30), hoy, "los últimos 30 días");
  }
}
