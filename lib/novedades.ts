// Marca ✨ «Nuevo»: qué sección muestra cada función nueva y cuándo se da por vista.
import type { Funcion } from "./funciones";

/** Solo las funciones que tienen una sección propia en el menú o en «Más» llevan la marca. */
export const RUTA_NOVEDAD: Partial<Record<Funcion, string>> = {
  gastos: "/gastos",
  mantenimiento: "/mantenimiento",
  notificaciones: "/mas/notificaciones",
  calendario_google: "/mas/calendario-google",
};

/** Lo que vino de la base, sin claves desconocidas ni funciones sin sección. */
export function leerNovedades(dato: unknown): Funcion[] {
  if (!Array.isArray(dato)) return [];
  return dato.filter((x): x is Funcion => typeof x === "string" && x in RUTA_NOVEDAD);
}

/** ¿La ruta es la sección de esa novedad (o una pantalla adentro)? */
export function esRutaDe(funcion: Funcion, ruta: string): boolean {
  const base = RUTA_NOVEDAD[funcion];
  return base !== undefined && (ruta === base || ruta.startsWith(`${base}/`));
}

/** La novedad que se da por vista al entrar a esta ruta (si hay). */
export function novedadDeRuta(nuevas: readonly Funcion[], ruta: string): Funcion | undefined {
  return nuevas.find((f) => esRutaDe(f, ruta));
}
