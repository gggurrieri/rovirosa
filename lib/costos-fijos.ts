// Costos fijos mensuales (seguro, patente, GPS, contador…): cuánto pesan en cada mes.
// Los meses van como "2026-11". La base guarda tramos con desde/hasta (el día 1 de cada mes).
import { nombreMes } from "./metricas";

export type FrecuenciaCosto = "mensual" | "anual";

export type CostoFijo = {
  id: string;
  nombre: string;
  unidad_id: string | null;
  unidad: string | null;
  monto_centavos: number;
  moneda: "ARS" | "USD";
  frecuencia: FrecuenciaCosto;
  desde: string;
  hasta: string | null;
  anterior_id: string | null;
};

/** Los nombres de los botones rápidos (después se puede escribir cualquiera). */
export const SUGERIDOS = ["Seguro", "Patente", "GPS", "Contador", "Cochera"] as const;

export const mesDe = (fecha: string) => fecha.slice(0, 7);

export function mesAnterior(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

/** "2026-12" → "dic 2026" */
export const nombreMesCorto = (mes: string) => `${nombreMes(mes)} ${mes.slice(0, 4)}`;

export const vigenteEn = (c: CostoFijo, mes: string) => c.desde <= mes && (c.hasta === null || mes <= c.hasta);

/** Lo que pesa por mes, en su moneda: el anual se reparte en 12. */
export const mensualDe = (c: CostoFijo) => (c.frecuencia === "anual" ? Math.round(c.monto_centavos / 12) : c.monto_centavos);

/**
 * Total del mes en pesos. Los dólares se pasan con la cotización de hoy; sin cotización no se
 * inventa un número: esos costos se cuentan aparte (la ganancia queda provisoria).
 */
export function costosDelMes(costos: CostoFijo[], mes: string, cotizacionUsd: number | null): { total: number; sinCotizacion: number } {
  let total = 0;
  let sinCotizacion = 0;
  for (const c of costos.filter((x) => vigenteEn(x, mes))) {
    if (c.moneda === "ARS") total += mensualDe(c);
    else if (cotizacionUsd) total += Math.round(mensualDe(c) * cotizacionUsd);
    else sinCotizacion += 1;
  }
  return { total, sinCotizacion };
}

/** Para la lista: lo vigente este mes y lo que arranca después (un aumento ya cargado). Por nombre. */
export function vigentesDesde(costos: CostoFijo[], mes: string): CostoFijo[] {
  return costos
    .filter((c) => c.hasta === null || c.hasta >= mes)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || a.desde.localeCompare(b.desde));
}

export function mesSiguiente(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

/** Meses para elegir en un desplegable (funciona igual en todos los navegadores), del más viejo al más nuevo. */
export function opcionesMeses(actual: string, antes = 12, despues = 12): { valor: string; texto: string }[] {
  let mes = actual;
  for (let i = 0; i < antes; i++) mes = mesAnterior(mes);
  const opciones: { valor: string; texto: string }[] = [];
  for (let i = 0; i <= antes + despues; i++) {
    opciones.push({ valor: mes, texto: mes === actual ? `${nombreMesCorto(mes)} (este mes)` : nombreMesCorto(mes) });
    mes = mesSiguiente(mes);
  }
  return opciones;
}

/** "2026-11" válido (de 2020 a 2100), como lo manda el formulario. */
export const esMes = (texto: string) => /^(20[2-9]\d|2100)-(0[1-9]|1[0-2])$/.test(texto);
