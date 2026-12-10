/**
 * Avisos de soporte a los usuarios (migración 20261230000000): un mensaje para todas las empresas
 * o para una, con fecha y hora de inicio y de fin. Argentina no tiene horario de verano: -03:00 fijo.
 */
export type TonoAvisoPlataforma = "info" | "advertencia" | "urgente";
export const TONOS_AVISO: { valor: TonoAvisoPlataforma; texto: string }[] = [
  { valor: "info", texto: "Información" },
  { valor: "advertencia", texto: "Atención" },
  { valor: "urgente", texto: "Urgente" },
];

/** Lo que ve el usuario arriba de la pantalla. */
export type AvisoVigente = { id: string; texto: string; tono: TonoAvisoPlataforma; hasta: string };

/** Lo que lista el backoffice. */
export type AvisoPlataforma = {
  id: string;
  empresa: string | null;
  texto: string;
  tono: TonoAvisoPlataforma;
  desde: string;
  hasta: string;
  terminado_en: string | null;
  creado_en: string;
};

/** Una fila del registro de prendidos y apagados (incluye los avisos eliminados). */
export type EventoAviso = {
  id: string;
  aviso_id: string;
  evento: "publicado" | "terminado" | "eliminado";
  en: string;
  empresa: string | null;
  texto: string;
  tono: TonoAvisoPlataforma;
  desde: string;
  hasta: string;
};

export type EstadoAviso = "programado" | "vigente" | "terminado";

export function estadoAviso(a: Pick<AvisoPlataforma, "desde" | "hasta" | "terminado_en">, ahora: Date): EstadoAviso {
  if (a.terminado_en || new Date(a.hasta) <= ahora) return "terminado";
  return new Date(a.desde) > ahora ? "programado" : "vigente";
}

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "2026-12-10T22:00" (campo fecha y hora, en hora argentina) → ISO con -03:00. null si no es válido. */
export function aIsoArgentina(valor: string): string | null {
  const m = LOCAL.exec(valor.trim());
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00-03:00`;
  const d = new Date(iso);
  // Descarta fechas que no existen (31 de febrero, 25:00): al pasar a la hora local tiene que dar lo mismo.
  if (Number.isNaN(d.getTime()) || aCampoArgentina(d) !== `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`) return null;
  return iso;
}

/** Un instante → "2026-12-10T22:00" en hora argentina (para el valor inicial de un campo fecha y hora). */
export function aCampoArgentina(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Clave para recordar en este navegador que el usuario cerró un aviso. */
export const claveCerrado = (id: string) => `aviso-cerrado-${id}`;
