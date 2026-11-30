// CSV para Excel en español: BOM, separador ";", coma decimal y fechas argentinas.
// Lo usan la grilla de viajes y la exportación completa.

/** Centavos → "1200000", "1200000,50" o "-0,50": un número que Excel en español puede sumar. */
export function montoExcel(centavos: number): string {
  const signo = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  const pesos = Math.floor(abs / 100);
  const resto = abs % 100;
  return `${signo}${pesos}${resto === 0 ? "" : `,${String(resto).padStart(2, "0")}`}`;
}

/** Valor ya formateado para Excel (un monto, un decimal): va tal cual, sin neutralizar el signo. */
export type Crudo = { crudo: string };
export type Valor = string | number | boolean | null | undefined | Crudo;

/** Monto en centavos para una celda (null queda vacío). */
export const monto = (centavos: number | null | undefined): Crudo | null => (centavos === null || centavos === undefined ? null : { crudo: montoExcel(Number(centavos)) });

/** Número con decimales (por ejemplo, litros) con coma decimal. */
export const decimal = (n: number | string | null | undefined): Crudo | null => (n === null || n === undefined ? null : { crudo: String(n).replace(".", ",") });

/**
 * Una celda. Un texto que empieza con = + - @ (o tabulación / retorno) Excel lo puede ejecutar
 * como fórmula: se neutraliza con un apóstrofo. Los textos los escribe gente (incluso el chofer
 * sin usuario), así que nunca se confía en ellos.
 */
export function celda(valor: Valor): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "object") return valor.crudo;
  if (typeof valor === "boolean") return valor ? "Sí" : "No";
  let texto = String(valor);
  // También con espacios adelante y con los signos "de ancho completo" (＝＋－＠), que algunas planillas aceptan.
  if (typeof valor === "string" && /^[\s\u3000]*[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20]/.test(texto)) texto = `'${texto}`;
  return /[;"\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** Arma el CSV completo (con BOM para que Excel lo abra en UTF-8). */
export function armarCSV(encabezado: string[], filas: Valor[][]): string {
  const lineas = [encabezado.map(celda).join(";"), ...filas.map((f) => f.map(celda).join(";"))];
  return `﻿${lineas.join("\r\n")}`;
}
