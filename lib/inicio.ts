/** Textos del encabezado de Inicio (versión nueva): saludo según la hora y fecha larga, en Buenos Aires. */

const ZONA = "America/Argentina/Buenos_Aires";

export function horaEnArgentina(ahora: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("es-AR", { hour: "numeric", hourCycle: "h23", timeZone: ZONA }).format(ahora));
}

/** "Buen día" hasta las 12:59, "Buenas tardes" hasta las 19:59, después "Buenas noches". */
export function saludo(hora: number): string {
  if (hora >= 5 && hora < 13) return "Buen día";
  if (hora >= 13 && hora < 20) return "Buenas tardes";
  return "Buenas noches";
}

/** Solo el nombre de pila: "Rodrigo Pérez" → "Rodrigo". Sin nombre, nada. */
export function nombreDePila(nombre: string | null | undefined): string {
  return (nombre ?? "").trim().split(/\s+/)[0] ?? "";
}

/** "AAAA-MM-DD" → "Miércoles 9 de diciembre". */
export function fechaLarga(iso: string): string {
  const texto = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`))
    .replace(",", "");
  return texto[0].toUpperCase() + texto.slice(1);
}

/* ── Orden inteligente (docs/inicio-orden-inteligente.md) ─────────────────────────────────── */

export type Bloque = "plata" | "atencion" | "enViaje" | "proximos" | "mes" | "libre";

/** Orden base: el que queda debajo del bloque que sube. */
const BASE: Bloque[] = ["plata", "atencion", "enViaje", "proximos", "mes", "libre"];

export type SituacionInicio = {
  rol: "dueno" | "administrativo" | "chofer" | null | undefined;
  hoy: string;
  /** Viajes que debían salir y no salieron. */
  atrasados: number;
  /** Viajes en la ruta (para ver si alguno se entrega hoy). */
  enCurso: { fecha_llegada?: string | null }[];
  /** Viajes que salen hoy. */
  salenHoy: number;
  /** Clientes para reclamar por WhatsApp o para llamar. */
  cobranza: number;
  /** Hay algo en «Necesita tu atención» (también avisos de combustible o mantenimiento). */
  hayAtencion: boolean;
  proximos: number;
};

/** En la ruta y con llegada hoy o antes; sin llegada cargada, cuenta (mejor de más que esconderlo). */
export function paraEntregarHoy(enCurso: { fecha_llegada?: string | null }[], hoy: string): number {
  return enCurso.filter((v) => !v.fecha_llegada || v.fecha_llegada <= hoy).length;
}

/**
 * Orden de los bloques de Inicio en el celular. La primera regla que se cumple elige el bloque de
 * arriba; las tres primeras (lo del día) lo marcan como «Para hoy». Debajo, el orden base, con los
 * bloques vacíos al final.
 */
export function ordenarBloques(s: SituacionInicio): { orden: Bloque[]; paraHoy: Bloque | null } {
  let primero: Bloque = "plata";
  let paraHoy: Bloque | null = null;
  if (s.atrasados > 0) [primero, paraHoy] = ["atencion", "atencion"];
  else if (paraEntregarHoy(s.enCurso, s.hoy) > 0) [primero, paraHoy] = ["enViaje", "enViaje"];
  // El administrativo no saca el camión: para él no sube lo que sale hoy.
  else if (s.salenHoy > 0 && s.rol !== "administrativo") [primero, paraHoy] = ["proximos", "proximos"];
  else if (s.cobranza > 0) primero = "atencion";

  const vacio: Record<Bloque, boolean> = {
    plata: false,
    atencion: !s.hayAtencion,
    enViaje: s.enCurso.length === 0,
    proximos: s.proximos === 0,
    mes: false,
    libre: false,
  };
  const resto = BASE.filter((b) => b !== primero);
  const orden = [primero, ...resto.filter((b) => !vacio[b]), ...resto.filter((b) => vacio[b])];
  return { orden, paraHoy };
}
