// Fotos guiadas del auto (retiro y entrega) y ubicación: textos, orden de la secuencia,
// validaciones y el link al mapa. Sin servicios pagos: el mapa es un link común de Google Maps.

import { ZONA_HORARIA } from "./formato";

export type Momento = "retiro" | "entrega";
export type Angulo = "frente" | "trasera" | "lateral_izq" | "lateral_der" | "tablero" | "dano";

/** La secuencia guiada, en el orden en que el chofer camina alrededor del auto. */
export const PASOS: { angulo: Angulo; titulo: string; ayuda: string; obligatoria: boolean }[] = [
  { angulo: "frente", titulo: "Frente", ayuda: "Parate delante del auto y que entre entero, con la patente.", obligatoria: true },
  { angulo: "lateral_izq", titulo: "Lateral izquierdo", ayuda: "Del lado del conductor, el auto entero.", obligatoria: false },
  { angulo: "trasera", titulo: "Trasera", ayuda: "Desde atrás, que entre entero, con la patente.", obligatoria: true },
  { angulo: "lateral_der", titulo: "Lateral derecho", ayuda: "Del lado del acompañante, el auto entero.", obligatoria: false },
  { angulo: "tablero", titulo: "Tablero", ayuda: "Con el auto en contacto: que se lean los km y las luces de aviso.", obligatoria: true },
];

export const OBLIGATORIAS: Angulo[] = PASOS.filter((p) => p.obligatoria).map((p) => p.angulo);
export const MAX_FOTOS_POR_AUTO = 12;
/** Tope que acepta el servidor (el celular las achica a ~150 KB). */
export const MAX_BYTES_FOTO = 1_000_000;
export const MIN_BYTES_FOTO = 2_000;

export const NOMBRE_ANGULO: Record<Angulo, string> = {
  frente: "Frente",
  trasera: "Trasera",
  lateral_izq: "Lateral izquierdo",
  lateral_der: "Lateral derecho",
  tablero: "Tablero",
  dano: "Daño",
};

export const esMomento = (x: unknown): x is Momento => x === "retiro" || x === "entrega";
export const esAngulo = (x: unknown): x is Angulo => typeof x === "string" && x in NOMBRE_ANGULO;

/** Ángulos obligatorios que todavía faltan, en el orden de la secuencia. */
export function faltantes(tomadas: Angulo[]): Angulo[] {
  return OBLIGATORIAS.filter((a) => !tomadas.includes(a));
}

/** "Faltan frente y tablero" para el botón deshabilitado. */
export function textoFaltan(faltan: Angulo[]): string {
  const n = faltan.map((a) => NOMBRE_ANGULO[a].toLowerCase());
  if (n.length === 0) return "";
  if (n.length === 1) return `Falta la foto de ${n[0]}`;
  return `Faltan las fotos de ${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
}

/** ¿Son los bytes de un JPEG? (empieza con FF D8 FF). No alcanza con que el celular diga "image/jpeg". */
export function esJPEG(b: Uint8Array): boolean {
  return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

/** Valida lo que llega al servidor antes de tocar la base. null si está bien. */
export function validarFoto(d: { id: string; item: string; momento: unknown; angulo: unknown; nota: string; bytes: Uint8Array }): string | null {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(d.id) || !uuid.test(d.item)) return "La foto no se pudo identificar. Volvé a sacarla.";
  if (!esMomento(d.momento) || !esAngulo(d.angulo)) return "Foto inválida.";
  if (d.nota.length > 200) return "La nota del daño es muy larga (hasta 200 letras).";
  if (d.bytes.length < MIN_BYTES_FOTO) return "La foto salió vacía. Volvé a sacarla.";
  if (d.bytes.length > MAX_BYTES_FOTO) return "La foto pesa demasiado. Volvé a sacarla.";
  if (!esJPEG(d.bytes)) return "El archivo no es una foto. Volvé a sacarla con la cámara.";
  return null;
}

export type Ubicacion = { lat: number; lng: number; precision: number | null };

/** La ubicación que manda el celular, o null si no sirve (sin permiso, sin GPS o valores imposibles). */
export function limpiarUbicacion(u: unknown): Ubicacion | null {
  if (!u || typeof u !== "object") return null;
  const { lat, lng, precision } = u as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const p = typeof precision === "number" && Number.isFinite(precision) && precision >= 0 ? Math.min(Math.round(precision), 100000) : null;
  return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, precision: p };
}

/** Más de 500 m de error: se guarda, pero se avisa que es aproximada. */
export const PRECISION_APROXIMADA_M = 500;

/** Link común de Google Maps (gratis, sin clave). */
export function linkMapa(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/** "Ubicación exacta (± 12 m)", "Ubicación aproximada (± 1,2 km)" o "Sin ubicación". */
export function textoUbicacion(u: { lat: number | null; precision_m: number | null }): string {
  if (u.lat == null) return "Sin ubicación";
  if (u.precision_m == null) return "Ubicación";
  const p = u.precision_m;
  const cuanto = p >= 1000 ? `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(p / 1000)} km` : `${p} m`;
  return `${p > PRECISION_APROXIMADA_M ? "Ubicación aproximada" : "Ubicación"} (± ${cuanto})`;
}

/** Tamaño final de la foto en el celular: el lado largo a 1280 px como máximo (alcanza para ver rayones). */
export function medidaReducida(ancho: number, alto: number, max = 1280): { ancho: number; alto: number } {
  const escala = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) };
}

/** Agrupa fotos por ángulo en el orden de la secuencia (daños al final). */
export function ordenarFotos<T extends { angulo: Angulo }>(fotos: T[]): T[] {
  const orden: Angulo[] = ["frente", "lateral_izq", "trasera", "lateral_der", "tablero", "dano"];
  return [...fotos].sort((a, b) => orden.indexOf(a.angulo) - orden.indexOf(b.angulo));
}

/** "14:32" en la hora de Argentina. */
export const horaArgentina = (d: Date | string) =>
  new Intl.DateTimeFormat("es-AR", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));
