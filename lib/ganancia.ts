// Ganancia real por viaje: precio de los autos − gastos del viaje − costo del chofer.
// La base junta los números (ganancia_viajes); acá se hace la cuenta, siempre en centavos enteros.
// Regla: nunca mostrar un número engañoso. Si faltan datos, la ganancia es "provisoria" y se dice por qué.

import { formatearPlata } from "./formato";

export type ModoChofer = "ninguno" | "por_viaje" | "por_dia" | "porcentaje";
/** valor: centavos para por_viaje y por_dia; centésimos de punto para porcentaje (1250 = 12,5 %). */
export type CostoChofer = { modo: ModoChofer; valor: number };

export const MODOS_CHOFER: { modo: ModoChofer; titulo: string; ayuda: string }[] = [
  { modo: "ninguno", titulo: "No descontar", ayuda: "Cobra sueldo fijo: se paga aparte, no por viaje." },
  { modo: "por_viaje", titulo: "Monto fijo por viaje", ayuda: "Lo mismo en cada viaje, sea largo o corto." },
  { modo: "por_dia", titulo: "Monto por día de viaje", ayuda: "Desde la salida hasta la llegada estimada, contando los dos días." },
  { modo: "porcentaje", titulo: "Porcentaje del precio", ayuda: "Una parte de lo que se cobra por los autos del viaje." },
];

export const esModoChofer = (x: unknown): x is ModoChofer => MODOS_CHOFER.some((m) => m.modo === x);

/** Tope de monto por viaje o por día: $ 100.000.000. */
const MAX_MONTO_CHOFER = 10_000_000_000;

export function validarCostoChofer(c: CostoChofer): string | null {
  if (!esModoChofer(c.modo)) return "Elegí una forma de pago del chofer.";
  if (c.modo === "ninguno") return null;
  if (c.modo === "porcentaje") {
    return Number.isInteger(c.valor) && c.valor > 0 && c.valor <= 10000 ? null : "El porcentaje tiene que ser mayor a 0 y hasta 100.";
  }
  return Number.isSafeInteger(c.valor) && c.valor > 0 && c.valor <= MAX_MONTO_CHOFER ? null : "Cargá un monto mayor a cero.";
}

const porcentaje = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

export function textoCostoChofer(c: CostoChofer): string {
  switch (c.modo) {
    case "por_viaje":
      return `${formatearPlata(c.valor)} por viaje`;
    case "por_dia":
      return `${formatearPlata(c.valor)} por día de viaje`;
    case "porcentaje":
      return `${porcentaje.format(c.valor / 100)} % del precio del viaje`;
    default:
      return "No se descuenta el chofer (sueldo fijo, va aparte)";
  }
}

const DIA_MS = 86_400_000;
const aDia = (f: string) => Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)) - 1, Number(f.slice(8, 10)));

/** Días de viaje contando la salida y la llegada estimada (sin llegada: 1 día). */
export function diasDeViaje(salida: string, llegada: string | null): number {
  if (!llegada) return 1;
  return Math.max(1, Math.round((aDia(llegada) - aDia(salida)) / DIA_MS) + 1);
}

export function costoChofer(c: CostoChofer, d: { ingresos: number; dias: number; conChofer: boolean }): number {
  if (!d.conChofer) return 0; // sin chofer asignado: lo maneja el dueño
  switch (c.modo) {
    case "por_viaje":
      return c.valor;
    case "por_dia":
      return c.valor * d.dias;
    case "porcentaje":
      return Math.round((d.ingresos * c.valor) / 10000);
    default:
      return 0;
  }
}

/** Lo que devuelve la base por viaje (ganancia_viajes). */
export type ViajeGananciaBase = {
  viaje_id: string;
  numero: number;
  fecha_salida: string;
  fecha_llegada_estimada: string | null;
  estado: string;
  origen: string;
  destino: string;
  unidad_id: string | null;
  unidad: string | null;
  chofer_id: string | null;
  chofer: string | null;
  /** Precio de los autos (o la seña retenida si se canceló), por moneda. */
  ingresos_ars: number;
  ingresos_usd: number;
  /** En pesos (los de moneda extranjera, con la cotización del día que se cargaron). Sin anulados. */
  gastos: { combustible: number; peaje: number; viatico: number; otro: number };
  gastos_pendientes: number;
  gastos_observados: number;
  cargas_combustible: number;
};

export type Motivo = "sin_entregar" | "sin_combustible" | "gastos_pendientes" | "gastos_observados" | "sin_cotizacion";

export type ViajeGanancia = ViajeGananciaBase & {
  ingresos: number;
  gastos_total: number;
  chofer_costo: number;
  ganancia: number;
  /** Porcentaje de ganancia sobre el precio; null si no hubo ingresos. */
  margen: number | null;
  motivos: Motivo[];
  confiable: boolean;
};

const SIN_ENTREGAR = new Set(["programado", "reprogramado", "en_retiro", "en_viaje"]);

export function calcularGanancia(
  v: ViajeGananciaBase,
  chofer: CostoChofer,
  cotizacionUsd: number | null,
): ViajeGanancia {
  const cancelado = v.estado === "cancelado";
  const usdEnPesos = v.ingresos_usd > 0 && cotizacionUsd ? Math.round(v.ingresos_usd * cotizacionUsd) : 0;
  const ingresos = v.ingresos_ars + usdEnPesos;
  const gastosSuma = v.gastos.combustible + v.gastos.peaje + v.gastos.viatico + v.gastos.otro;
  const costo = cancelado
    ? 0
    : costoChofer(chofer, { ingresos, dias: diasDeViaje(v.fecha_salida, v.fecha_llegada_estimada), conChofer: v.chofer_id !== null });
  const ganancia = ingresos - gastosSuma - costo;

  const motivos: Motivo[] = [];
  if (!cancelado && SIN_ENTREGAR.has(v.estado)) motivos.push("sin_entregar");
  if (!cancelado && v.cargas_combustible === 0) motivos.push("sin_combustible");
  if (v.gastos_pendientes > 0) motivos.push("gastos_pendientes");
  if (v.gastos_observados > 0) motivos.push("gastos_observados");
  if (v.ingresos_usd > 0 && !cotizacionUsd) motivos.push("sin_cotizacion");
  // Si todavía no salió, "sin combustible" es obvio: alcanza con decir que no se entregó.
  const finales = motivos.includes("sin_entregar") ? motivos.filter((m) => m !== "sin_combustible") : motivos;

  return {
    ...v,
    ingresos,
    gastos_total: gastosSuma,
    chofer_costo: costo,
    ganancia,
    margen: ingresos > 0 ? (ganancia * 100) / ingresos : null,
    motivos: finales,
    confiable: finales.length === 0,
  };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function textoMotivos(motivos: Motivo[], n: { pendientes: number; observados: number }): string {
  if (motivos.length === 0) return "";
  const partes = motivos.map((m) => {
    switch (m) {
      case "sin_entregar":
        return "el viaje no se entregó todavía";
      case "sin_combustible":
        return "no hay combustible cargado";
      case "gastos_pendientes":
        return `hay ${plural(n.pendientes, "gasto sin revisar", "gastos sin revisar")}`;
      case "gastos_observados":
        return `hay ${plural(n.observados, "gasto observado", "gastos observados")}`;
      case "sin_cotizacion":
        return "falta la cotización del dólar";
    }
  });
  // "hay 1 gasto sin revisar, hay 1 observado" → "hay 1 gasto sin revisar, 1 gasto observado"
  const limpias = partes.map((p, i) => (i > 0 && p.startsWith("hay ") && partes[i - 1].startsWith("hay ") ? p.slice(4) : p));
  const lista = limpias.length === 1 ? limpias[0] : `${limpias.slice(0, -1).join(", ")} y ${limpias[limpias.length - 1]}`;
  return `Provisoria: ${lista}.`;
}

const unDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

export function formatearMargen(m: number | null): string {
  return m === null ? "—" : `${unDecimal.format(Math.round(m * 10) / 10)} %`;
}

/** Un viaje cancelado sin seña ni gastos no movió plata: no cuenta. */
const cuenta = (v: ViajeGanancia) => !(v.estado === "cancelado" && v.ingresos === 0 && v.gastos_total === 0);

export type ResumenGanancia = {
  viajes: number;
  provisorios: number;
  ingresos: number;
  gastos: number;
  chofer: number;
  ganancia_viajes: number;
  mantenimiento: number;
  /** Costos fijos del período en pesos (seguro, patente…) */
  costos_fijos: number;
  /** Costos fijos en dólares que no se pudieron contar porque falta la cotización */
  costos_fijos_sin_cotizacion: number;
  ganancia: number;
  margen: number | null;
};

export type CostosFijosPeriodo = { total: number; sinCotizacion: number };
const SIN_COSTOS_FIJOS: CostosFijosPeriodo = { total: 0, sinCotizacion: 0 };

/** Ganancia del período: todos los viajes que salieron, menos los mantenimientos y los costos fijos del período. */
export function resumenGanancia(filas: ViajeGanancia[], mantenimiento: number, fijos: CostosFijosPeriodo = SIN_COSTOS_FIJOS): ResumenGanancia {
  const v = filas.filter(cuenta);
  const suma = (f: (x: ViajeGanancia) => number) => v.reduce((t, x) => t + f(x), 0);
  const ingresos = suma((x) => x.ingresos);
  const ganancia_viajes = suma((x) => x.ganancia);
  const ganancia = ganancia_viajes - mantenimiento - fijos.total;
  return {
    viajes: v.length,
    provisorios: v.filter((x) => !x.confiable).length,
    ingresos,
    gastos: suma((x) => x.gastos_total),
    chofer: suma((x) => x.chofer_costo),
    ganancia_viajes,
    mantenimiento,
    costos_fijos: fijos.total,
    costos_fijos_sin_cotizacion: fijos.sinCotizacion,
    ganancia,
    margen: ingresos > 0 ? (ganancia * 100) / ingresos : null,
  };
}

export type GananciaUnidad = { unidad_id: string | null; unidad: string; viajes: number; provisorios: number; ingresos: number; ganancia: number; margen: number | null };

export function porUnidad(filas: ViajeGanancia[]): GananciaUnidad[] {
  const grupos = new Map<string, GananciaUnidad>();
  for (const x of filas.filter(cuenta)) {
    const clave = x.unidad_id ?? "";
    const g = grupos.get(clave) ?? { unidad_id: x.unidad_id, unidad: x.unidad ?? "Sin unidad", viajes: 0, provisorios: 0, ingresos: 0, ganancia: 0, margen: null };
    g.viajes += 1;
    g.provisorios += x.confiable ? 0 : 1;
    g.ingresos += x.ingresos;
    g.ganancia += x.ganancia;
    grupos.set(clave, g);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, margen: g.ingresos > 0 ? (g.ganancia * 100) / g.ingresos : null }))
    .sort((a, b) => b.ganancia - a.ganancia);
}

/** Los viajes con número confiable que menos dejaron (peor margen primero). */
export function menosRentables(filas: ViajeGanancia[], n = 5): ViajeGanancia[] {
  return filas
    .filter((x) => x.confiable && cuenta(x) && x.margen !== null)
    .sort((a, b) => (a.margen as number) - (b.margen as number) || a.ganancia - b.ganancia)
    .slice(0, n);
}

export type GananciaMes = ResumenGanancia & { mes: string };

/** Ganancia de cada mes ("2026-11"): viajes por fecha de salida, mantenimientos por fecha y los costos fijos de ese mes. */
export function gananciaPorMes(
  filas: ViajeGanancia[],
  mantenimientos: { fecha: string; monto: number }[],
  meses: string[],
  fijosDelMes: (mes: string) => CostosFijosPeriodo = () => SIN_COSTOS_FIJOS,
): GananciaMes[] {
  return meses.map((mes) => ({
    mes,
    ...resumenGanancia(
      filas.filter((f) => f.fecha_salida.slice(0, 7) === mes),
      mantenimientos.filter((m) => m.fecha.slice(0, 7) === mes).reduce((t, m) => t + m.monto, 0),
      fijosDelMes(mes),
    ),
  }));
}

/** "12,5" o "12,5 %" → 1250 (centésimos de punto). Hasta 2 decimales, mayor a 0 y hasta 100. */
export function parsearPorcentaje(texto: string): { ok: true; valor: number } | { ok: false; error: string } {
  const limpio = texto.trim().replace(/\s*%$/, "").replace(/\s/g, "");
  if (limpio === "") return { ok: false, error: "Escribí el porcentaje." };
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(limpio);
  if (!m) return { ok: false, error: "No entiendo ese porcentaje. Escribilo así: 12,5" };
  const valor = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  if (valor <= 0 || valor > 10000) return { ok: false, error: "El porcentaje tiene que ser mayor a 0 y hasta 100." };
  return { ok: true, valor };
}
