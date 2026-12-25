/**
 * Verificador de números: la IA nunca calcula. Cada número que aparece en su respuesta tiene que
 * estar, tal cual, en lo que devolvieron las herramientas (o en la pregunta). Si aparece uno que no
 * está (una suma, un porcentaje, una fecha corrida), la respuesta se descarta y se muestra el resumen
 * armado por código. Los montos se comparan además enteros, con signo y moneda.
 */

/** "1.250.000" → "1.250.000"; "02" → "2"; "12,50" → "12,50". Sin el punto o la coma del final de una oración. */
function normalizar(n: string): string {
  const limpio = n.replace(/[.,]+$/, "");
  return /^\d+$/.test(limpio) ? String(Number(limpio)) : limpio;
}

/** Los números de un texto: secuencias de dígitos con puntos o comas de miles y decimales. */
export function numerosDe(texto: string): string[] {
  return (texto.match(/\d[\d.,]*/g) ?? []).map(normalizar).filter((n) => n !== "");
}

/** 0 y 1 salen solos en el lenguaje ("1 auto", "un viaje"); no prueban nada. */
const SIEMPRE = new Set(["0", "1"]);

/**
 * Los montos con su signo y su moneda: "-$ 500.000", "US$ 1.200". Un número suelto puede estar en los
 * datos, pero con otro signo (pérdida contada como ganancia) o en otra moneda: eso también se descarta.
 */
export function montosDe(texto: string): string[] {
  return [...texto.matchAll(/(-\s?)?(US\$|\$)\s?(\d[\d.,]*\d|\d)/g)].map((m) => `${m[1] ? "-" : ""}${m[2]} ${m[3]}`);
}

/** Fechas enteras (24/12/2026): se verifican como una sola cosa, así el día o el mes sueltos no habilitan cantidades. */
const FECHA = /\b\d{1,2}\/\d{1,2}\/\d{4}\b/g;
/** «5 millones», «2 mil»: un monto sin la cifra exacta de los datos. */
const ESCALA = /\d[\d.,]*\s*(mil|mill[oó]n|millones|palos|lucas)\b/gi;

export type Verificacion = { ok: true } | { ok: false; sobrantes: string[] };

/**
 * ¿Todo lo numérico de `respuesta` está en `fuentes` (datos de las herramientas y, de la pregunta, solo
 * códigos y la fecha de hoy)? Fechas enteras, montos con signo y moneda, y cantidades sueltas.
 */
export function verificarNumeros(respuesta: string, fuentes: string[]): Verificacion {
  const fechas = new Set(fuentes.flatMap((f) => f.match(FECHA) ?? []));
  const montos = new Set(fuentes.flatMap(montosDe));
  const sinFechas = (t: string) => t.replace(FECHA, " ");
  const permitidos = new Set(fuentes.map(sinFechas).flatMap(numerosDe));
  const sobrantes = [
    ...new Set([
      ...(respuesta.match(FECHA) ?? []).filter((f) => !fechas.has(f)),
      ...montosDe(respuesta).filter((m) => !montos.has(m)),
      ...(respuesta.match(ESCALA) ?? []),
      ...numerosDe(sinFechas(respuesta)).filter((n) => !SIEMPRE.has(n) && !permitidos.has(n)),
    ]),
  ];
  return sobrantes.length === 0 ? { ok: true } : { ok: false, sobrantes };
}

/** De la pregunta solo valen los códigos (V-0012, patentes): sus montos o cantidades no prueban nada. */
export function codigosDe(texto: string): string {
  return (texto.match(/\b(?=[A-Za-z0-9-]*[A-Za-z])(?=[A-Za-z0-9-]*\d)[A-Za-z0-9-]{3,}\b/g) ?? []).join(" ");
}
