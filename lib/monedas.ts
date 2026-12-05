// Gastos en moneda extranjera (viajes a países limítrofes). El monto se guarda en la moneda
// del ticket y en pesos, con la cotización que la oficina cargó (tabla `cotizaciones`).

export type CodigoMoneda = "USD" | "CLP" | "BRL" | "UYU" | "PYG" | "BOB";

export const MONEDAS: { codigo: CodigoMoneda; nombre: string; pais: string }[] = [
  { codigo: "USD", nombre: "Dólar", pais: "Estados Unidos" },
  { codigo: "CLP", nombre: "Peso chileno", pais: "Chile" },
  { codigo: "BRL", nombre: "Real", pais: "Brasil" },
  { codigo: "UYU", nombre: "Peso uruguayo", pais: "Uruguay" },
  { codigo: "PYG", nombre: "Guaraní", pais: "Paraguay" },
  { codigo: "BOB", nombre: "Boliviano", pais: "Bolivia" },
];

export const esMonedaExtranjera = (x: string): x is CodigoMoneda => MONEDAS.some((m) => m.codigo === x);
export const nombreMoneda = (x: string) => MONEDAS.find((m) => m.codigo === x)?.nombre ?? x;

const conDecimales = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sinDecimales = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/** 500000 centavos de CLP → "5.000 CLP"; 12050 de USD → "120,50 USD". */
export function formatearEnMoneda(centavos: number, moneda: string): string {
  const f = centavos % 100 === 0 ? sinDecimales : conDecimales;
  return `${f.format(centavos / 100)} ${moneda}`;
}

/** Centavos en la moneda × pesos por unidad → centavos de peso (redondeo como `round()` de Postgres). */
export const aPesos = (centavosMoneda: number, cotizacion: number) => Math.round(centavosMoneda * cotizacion);

/** "1.250,50" → 1250.5. Hasta 6 decimales (el guaraní vale menos de un peso). */
export function parsearCotizacion(texto: string): { ok: true; valor: number } | { ok: false; error: string } {
  const limpio = texto.trim().replace(/\./g, "").replace(",", ".");
  if (!/^\d{1,8}(\.\d{1,6})?$/.test(limpio)) return { ok: false, error: "Escribí cuántos pesos vale (por ejemplo, 1,3 o 1.250)" };
  const valor = Number(limpio);
  if (!(valor > 0)) return { ok: false, error: "La cotización tiene que ser mayor que cero" };
  return { ok: true, valor };
}
