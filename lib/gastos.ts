// Lógica de gastos de viaje (combustible, peajes, viáticos): leer lo que escribe el chofer,
// validar antes de mandar a la base, avisar montos raros y resumir por viaje.
// Funciones puras: no tocan la base. La base vuelve a validar todo.

import { parsearPlata } from "./cobros";
import { armarCSV, decimal, monto, type Valor } from "./csv";
import { codigoViaje, formatearFecha, sumarDias } from "./formato";

export type TipoGasto = "combustible" | "peaje" | "viatico" | "otro";
export type Revision = "pendiente" | "aprobado" | "observado";

export const TIPOS_GASTO: { valor: TipoGasto; nombre: string; emoji: string }[] = [
  { valor: "combustible", nombre: "Combustible", emoji: "⛽" },
  { valor: "peaje", nombre: "Peaje", emoji: "🛣️" },
  { valor: "viatico", nombre: "Viático", emoji: "🍽️" },
  { valor: "otro", nombre: "Otro", emoji: "🧾" },
];

export const nombreTipo = (t: TipoGasto) => TIPOS_GASTO.find((x) => x.valor === t)?.nombre ?? t;
export const emojiTipo = (t: TipoGasto) => TIPOS_GASTO.find((x) => x.valor === t)?.emoji ?? "🧾";

export const NOMBRE_REVISION: Record<Revision, string> = {
  pendiente: "Sin revisar",
  aprobado: "Aprobado",
  observado: "Observado",
};

/** Días antes de la salida que todavía se aceptan (por ejemplo, cargar combustible el día previo). */
export const DIAS_ANTES_DE_SALIDA = 7;

/**
 * Monto a partir del cual se pide confirmar (en pesos). No bloquea: avisa un posible cero de más.
 * Valores de 2026; se ajustan acá (más adelante, por empresa).
 */
export const MONTO_INUSUAL_PESOS: Record<TipoGasto, number> = {
  combustible: 3_000_000,
  peaje: 150_000,
  viatico: 500_000,
  otro: 1_500_000,
};

export const montoInusual = (tipo: TipoGasto, centavos: number) => centavos > MONTO_INUSUAL_PESOS[tipo] * 100;

type Parseo<T> = { ok: true; valor: T } | { ok: false; error: string };

/** "210,5" → 210.5 litros. Vacío → null (es opcional). Un decimal como máximo. */
export function parsearLitros(texto: string): Parseo<number | null> {
  const limpio = texto.trim().replace(/\s/g, "");
  if (limpio === "") return { ok: true, valor: null };
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?$/.exec(limpio);
  // "1.500" con punto de miles y sin coma: son 1500 litros, no 1,5
  if (!m) return { ok: false, error: "No entiendo los litros. Escribilos así: 210,5" };
  const litros = Number(m[1].replace(/\./g, "")) + (m[2] ? Number(`0.${m[2]}`) : 0);
  const redondeo = Math.round(litros * 10) / 10;
  if (redondeo <= 0) return { ok: false, error: "Los litros tienen que ser más que cero." };
  if (redondeo > 3000) return { ok: false, error: "Revisá los litros: parecen demasiados." };
  return { ok: true, valor: redondeo };
}

/** "154.320" → 154320 km del tablero. Vacío → null (es opcional). */
export function parsearKm(texto: string): Parseo<number | null> {
  const limpio = texto.trim().replace(/\s/g, "");
  if (limpio === "") return { ok: true, valor: null };
  if (!/^(\d{1,3}(?:\.\d{3})+|\d+)$/.test(limpio)) return { ok: false, error: "Escribí solo los números del tablero, sin decimales." };
  const km = Number(limpio.replace(/\./g, ""));
  if (km > 9_999_999) return { ok: false, error: "Revisá los kilómetros del tablero." };
  return { ok: true, valor: km };
}

export type FormularioGasto = {
  tipo: TipoGasto | "";
  fecha: string;
  monto: string;
  litros: string;
  km: string;
  detalle: string;
};

export type GastoValidado = {
  tipo: TipoGasto;
  fecha: string;
  monto_centavos: number;
  litros: number | null;
  km_tablero: number | null;
  detalle: string | null;
};

/** Valida lo que cargó el chofer o la oficina. `hoy` y `salida` en formato ISO (AAAA-MM-DD). */
export function validarGasto(f: FormularioGasto, ctx: { hoy: string; salida: string }): Parseo<GastoValidado> {
  if (!f.tipo) return { ok: false, error: "Elegí qué tipo de gasto es." };
  const plata = parsearPlata(f.monto);
  if (!plata.ok) return { ok: false, error: plata.error };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return { ok: false, error: "Elegí la fecha del gasto." };
  if (f.fecha > ctx.hoy) return { ok: false, error: "La fecha del gasto no puede ser futura." };
  if (f.fecha < sumarDias(ctx.salida, -DIAS_ANTES_DE_SALIDA)) {
    return { ok: false, error: `La fecha es muy anterior a la salida del viaje (${formatearFecha(ctx.salida)}).` };
  }
  let litros: number | null = null;
  let km: number | null = null;
  if (f.tipo === "combustible") {
    const l = parsearLitros(f.litros);
    if (!l.ok) return l;
    const k = parsearKm(f.km);
    if (!k.ok) return k;
    litros = l.valor;
    km = k.valor;
  }
  const detalle = f.detalle.trim().replace(/\s+/g, " ") || null;
  if (f.tipo === "otro" && !detalle) return { ok: false, error: "Contá en una línea qué fue el gasto." };
  if (detalle && detalle.length > 200) return { ok: false, error: "El detalle es muy largo (200 letras como máximo)." };
  return { ok: true, valor: { tipo: f.tipo, fecha: f.fecha, monto_centavos: plata.centavos, litros, km_tablero: km, detalle } };
}

export type GastoResumible = {
  tipo: TipoGasto;
  monto_centavos: number;
  litros: number | string | null;
  con_foto: boolean;
  revision: Revision;
  anulado_en: string | null;
};

export type ResumenGastos = {
  cantidad: number;
  total_centavos: number;
  por_tipo: Record<TipoGasto, number>;
  litros: number;
  sin_foto: number;
  sin_revisar: number;
  observados: number;
};

/** Totales de un conjunto de gastos (un viaje, un filtro). Los anulados no cuentan. */
export function resumirGastos(gastos: GastoResumible[]): ResumenGastos {
  const r: ResumenGastos = {
    cantidad: 0,
    total_centavos: 0,
    por_tipo: { combustible: 0, peaje: 0, viatico: 0, otro: 0 },
    litros: 0,
    sin_foto: 0,
    sin_revisar: 0,
    observados: 0,
  };
  let decimosDeLitro = 0;
  for (const g of gastos) {
    if (g.anulado_en) continue;
    r.cantidad++;
    r.total_centavos += g.monto_centavos;
    r.por_tipo[g.tipo] += g.monto_centavos;
    if (g.litros !== null) decimosDeLitro += Math.round(Number(g.litros) * 10);
    if (!g.con_foto) r.sin_foto++;
    if (g.revision === "pendiente") r.sin_revisar++;
    if (g.revision === "observado") r.observados++;
  }
  r.litros = decimosDeLitro / 10;
  return r;
}

/** Litros con formato argentino: 210,5 L. */
export const formatearLitros = (litros: number | string) =>
  `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(Number(litros))} L`;

export const formatearKm = (km: number) => `${new Intl.NumberFormat("es-AR").format(km)} km`;

export type FilaGastoCSV = {
  fecha: string;
  viaje_numero: number;
  ruta: string;
  unidad: string | null;
  chofer: string | null;
  tipo: TipoGasto;
  monto_centavos: number;
  litros: number | string | null;
  km_tablero: number | null;
  detalle: string | null;
  con_foto: boolean;
  cargado_por: string;
  revision: Revision;
  revision_nota: string | null;
  anulado_motivo: string | null;
  moneda?: string | null;
  monto_moneda_centavos?: number | string | null;
  cotizacion?: number | string | null;
};

/** CSV de gastos para Excel (los textos del chofer se neutralizan en `celda`). */
export function csvGastos(filas: FilaGastoCSV[]): string {
  const encabezado = ["Fecha", "Viaje", "Ruta", "Unidad", "Chofer", "Tipo", "Monto", "Litros", "Km tablero", "Detalle", "Ticket", "Cargó", "Revisión", "Nota de revisión", "Anulado", "Moneda", "Monto en la moneda", "Cotización"];
  const datos: Valor[][] = filas.map((g) => [
    formatearFecha(g.fecha),
    codigoViaje(Number(g.viaje_numero)),
    g.ruta,
    g.unidad,
    g.chofer,
    nombreTipo(g.tipo),
    monto(g.monto_centavos),
    decimal(g.litros),
    g.km_tablero,
    g.detalle,
    g.con_foto ? "Con foto" : "Sin foto",
    g.cargado_por,
    g.anulado_motivo ? "Anulado" : NOMBRE_REVISION[g.revision],
    g.revision_nota,
    g.anulado_motivo,
    g.moneda ?? "ARS",
    g.monto_moneda_centavos != null ? monto(Number(g.monto_moneda_centavos)) : null,
    decimal(g.cotizacion != null ? Number(g.cotizacion) : null),
  ]);
  return armarCSV(encabezado, datos);
}

/** Tamaño máximo de la foto del ticket (en letras del data URL): debajo del corte del link público. */
export const FOTO_MAXIMA = 300_000;

export type FiltrosGastos = {
  desde: string;
  hasta: string;
  unidad: string | null;
  chofer: string | null;
  tipo: TipoGasto | null;
  revision: Revision | null;
  anulados: boolean;
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Params = URLSearchParams | Record<string, string | string[] | undefined>;
const leer = (p: Params, k: string) => {
  const v = p instanceof URLSearchParams ? p.get(k) : p[k];
  return (Array.isArray(v) ? v[0] : v) ?? "";
};

/** Filtros de la pantalla Gastos desde la dirección. Por defecto: el mes en curso. */
export function filtrosGastosDesdeURL(p: Params, hoy: string): FiltrosGastos {
  const desde = leer(p, "desde");
  const hasta = leer(p, "hasta");
  const tipo = leer(p, "tipo");
  const revision = leer(p, "revision");
  const unidad = leer(p, "unidad");
  const chofer = leer(p, "chofer");
  const f: FiltrosGastos = {
    desde: FECHA.test(desde) ? desde : `${hoy.slice(0, 8)}01`,
    hasta: FECHA.test(hasta) ? hasta : hoy,
    unidad: ID.test(unidad) ? unidad : null,
    chofer: ID.test(chofer) ? chofer : null,
    tipo: TIPOS_GASTO.some((t) => t.valor === tipo) ? (tipo as TipoGasto) : null,
    revision: Object.hasOwn(NOMBRE_REVISION, revision) ? (revision as Revision) : null,
    anulados: leer(p, "anulados") === "1",
  };
  if (f.desde > f.hasta) [f.desde, f.hasta] = [f.hasta, f.desde];
  return f;
}

/** Los filtros como texto de la dirección (para exportar exactamente lo que se ve). */
export function filtrosGastosAURL(f: FiltrosGastos): string {
  const p = new URLSearchParams({ desde: f.desde, hasta: f.hasta });
  if (f.unidad) p.set("unidad", f.unidad);
  if (f.chofer) p.set("chofer", f.chofer);
  if (f.tipo) p.set("tipo", f.tipo);
  if (f.revision) p.set("revision", f.revision);
  if (f.anulados) p.set("anulados", "1");
  return p.toString();
}
