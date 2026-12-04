// Combustible esperado contra real: cuánto debería haber gastado un viaje, cuánto se cargó
// con tickets, el desvío y el semáforo. Funciones puras (los datos vienen de combustible_viajes).
// Regla: si no hay con qué comparar, no se muestra un porcentaje (nunca un número engañoso).

import type { EstadoViaje } from "./viajes";

export type ViajeCombustible = {
  viaje_id: string;
  numero: number;
  fecha_salida: string;
  estado: EstadoViaje;
  origen: string;
  destino: string;
  unidad_id: string | null;
  unidad: string | null;
  chofer_id: string | null;
  chofer: string | null;
  tarifa_km: number | null;
  km_salida: number | null;
  km_regreso: number | null;
  /** Litros esperados de la ruta para esa unidad, ida y vuelta (numeric: puede llegar como texto). */
  litros_ruta: number | string | null;
  litros_cada_100km: number | string | null;
  litros_cargados: number | string;
  pesos_combustible: number;
  cargas: number;
  cargas_sin_litros: number;
};

export type Umbrales = { amarillo: number; rojo: number };
export type Semaforo = "verde" | "amarillo" | "rojo";
export type Fuente = "ruta" | "tablero" | "tarifa";

const num = (x: number | string | null | undefined) => (x === null || x === undefined || x === "" ? null : Number(x));
const unDecimal = (x: number) => Math.round(x * 10) / 10;

/** Estados en los que el viaje ya volvió: recién ahí se compara (antes falta cargar la vuelta). */
const TERMINADO: EstadoViaje[] = ["entregado", "cerrado"];

/**
 * Litros que debería gastar el viaje, ida y vuelta.
 * 1) Lo cargado para la ruta y la unidad. 2) Litros cada 100 km de la unidad por los km del
 * tablero (salida y regreso) o, si no están, por los km de la tarifa ida y vuelta. 3) Nada.
 */
export function litrosEsperados(v: ViajeCombustible): { litros: number; fuente: Fuente } | null {
  const ruta = num(v.litros_ruta);
  if (ruta !== null && ruta > 0) return { litros: unDecimal(ruta), fuente: "ruta" };
  const cada100 = num(v.litros_cada_100km);
  if (cada100 === null || cada100 <= 0) return null;
  if (v.km_salida !== null && v.km_regreso !== null && v.km_regreso > v.km_salida) {
    return { litros: unDecimal(((v.km_regreso - v.km_salida) * cada100) / 100), fuente: "tablero" };
  }
  if (v.tarifa_km && v.tarifa_km > 0) return { litros: unDecimal((v.tarifa_km * 2 * cada100) / 100), fuente: "tarifa" };
  return null;
}

export const semaforo = (desvio: number, u: Umbrales): Semaforo => (desvio > u.rojo ? "rojo" : desvio > u.amarillo ? "amarillo" : "verde");

export type Comparacion =
  | { estado: "en_curso"; litros: number }
  | { estado: "sin_cargas"; esperado: number | null }
  | { estado: "sin_esperado"; litros: number; sinUnidad: boolean }
  | { estado: "cargas_sin_litros"; litros: number; sinLitros: number; esperado: number | null }
  | { estado: "comparado"; esperado: number; fuente: Fuente; litros: number; desvio: number; semaforo: Semaforo; faltanTickets: boolean };

export function compararCombustible(v: ViajeCombustible, u: Umbrales): Comparacion {
  const litros = unDecimal(Number(v.litros_cargados) || 0);
  if (!TERMINADO.includes(v.estado)) return { estado: "en_curso", litros };
  const esperado = litrosEsperados(v);
  if (v.cargas === 0) return { estado: "sin_cargas", esperado: esperado?.litros ?? null };
  if (!esperado) return { estado: "sin_esperado", litros, sinUnidad: !v.unidad_id };
  if (v.cargas_sin_litros > 0) return { estado: "cargas_sin_litros", litros, sinLitros: v.cargas_sin_litros, esperado: esperado.litros };
  const desvio = Math.round(((litros - esperado.litros) / esperado.litros) * 100);
  return {
    estado: "comparado",
    esperado: esperado.litros,
    fuente: esperado.fuente,
    litros,
    desvio,
    semaforo: semaforo(desvio, u),
    // Mucho menos de lo esperado no es "ahorro": casi siempre son tickets sin cargar.
    faltanTickets: desvio < -u.rojo,
  };
}

const porFechaDesc = (a: ViajeCombustible, b: ViajeCombustible) =>
  a.fecha_salida === b.fecha_salida ? b.numero - a.numero : a.fecha_salida < b.fecha_salida ? 1 : -1;

export type Alerta = { clave: string; quien: string; viajes: { id: string; numero: number; desvio: number }[] };

/**
 * Aviso para el dueño: una unidad o un chofer en rojo en sus `n` últimos viajes comparables.
 * Un solo viaje en rojo puede ser el tanque lleno del viaje anterior; dos seguidos, no.
 * Si la unidad y el chofer avisan por los mismos viajes, queda un solo aviso con los dos nombres.
 */
export function alertasRepetidas(viajes: ViajeCombustible[], u: Umbrales, n = 2): Alerta[] {
  const comparados = viajes
    .map((v) => ({ v, c: compararCombustible(v, u) }))
    .filter((x): x is { v: ViajeCombustible; c: Extract<Comparacion, { estado: "comparado" }> } => x.c.estado === "comparado")
    .sort((a, b) => porFechaDesc(a.v, b.v));

  const buscar = (clave: (v: ViajeCombustible) => string | null, nombre: (v: ViajeCombustible) => string | null) => {
    const grupos = new Map<string, typeof comparados>();
    for (const x of comparados) {
      const k = clave(x.v);
      if (!k) continue;
      grupos.set(k, [...(grupos.get(k) ?? []), x]);
    }
    const r: Alerta[] = [];
    for (const [k, lista] of grupos) {
      const ultimos = lista.slice(0, n);
      if (ultimos.length === n && ultimos.every((x) => x.c.semaforo === "rojo")) {
        r.push({ clave: k, quien: nombre(ultimos[0].v) ?? "", viajes: ultimos.map((x) => ({ id: x.v.viaje_id, numero: x.v.numero, desvio: x.c.desvio })) });
      }
    }
    return r;
  };

  const porUnidad = buscar((v) => v.unidad_id, (v) => v.unidad);
  const porChofer = buscar((v) => v.chofer_id, (v) => v.chofer);
  const ids = (a: Alerta) => a.viajes.map((v) => v.id).join(",");
  for (const c of porChofer) {
    const igual = porUnidad.find((a) => ids(a) === ids(c));
    if (igual) igual.quien = `${igual.quien} · ${c.quien}`;
    else porUnidad.push(c);
  }
  return porUnidad;
}

export type ResumenGrupo = {
  clave: string | null;
  nombre: string;
  viajes: number;
  litros: number;
  pesos: number;
  comparados: number;
  /** Desvío de todos los viajes comparables juntos (litros reales contra esperados). */
  desvio: number | null;
  semaforo: Semaforo | null;
};

/** Combustible por unidad o por chofer, con el peor desvío primero. */
export function resumirPorGrupo(viajes: ViajeCombustible[], por: "unidad" | "chofer", u: Umbrales): ResumenGrupo[] {
  const grupos = new Map<string | null, { nombre: string; viajes: number; litros10: number; pesos: number; comparados: number; real10: number; esperado10: number }>();
  for (const v of viajes) {
    const clave = por === "unidad" ? v.unidad_id : v.chofer_id;
    const nombre = (por === "unidad" ? v.unidad : v.chofer) ?? (por === "unidad" ? "Sin unidad" : "Sin chofer");
    const g = grupos.get(clave) ?? { nombre, viajes: 0, litros10: 0, pesos: 0, comparados: 0, real10: 0, esperado10: 0 };
    const c = compararCombustible(v, u);
    g.viajes++;
    g.litros10 += Math.round((Number(v.litros_cargados) || 0) * 10);
    g.pesos += Number(v.pesos_combustible) || 0;
    if (c.estado === "comparado") {
      g.comparados++;
      g.real10 += Math.round(c.litros * 10);
      g.esperado10 += Math.round(c.esperado * 10);
    }
    grupos.set(clave, g);
  }
  return [...grupos.entries()]
    .map(([clave, g]) => {
      const desvio = g.esperado10 > 0 ? Math.round(((g.real10 - g.esperado10) / g.esperado10) * 100) : null;
      return {
        clave,
        nombre: g.nombre,
        viajes: g.viajes,
        litros: g.litros10 / 10,
        pesos: g.pesos,
        comparados: g.comparados,
        desvio,
        semaforo: desvio === null ? null : semaforo(desvio, u),
      };
    })
    .sort((a, b) => {
      if ((a.clave === null) !== (b.clave === null)) return a.clave === null ? 1 : -1;
      if ((a.desvio === null) !== (b.desvio === null)) return a.desvio === null ? 1 : -1;
      return (b.desvio ?? 0) - (a.desvio ?? 0) || a.nombre.localeCompare(b.nombre, "es");
    });
}

/** Tramo máximo entre dos cargas que se toma en cuenta (más largo, falta un ticket en el medio). */
const TRAMO_MAXIMO_KM = 3000;

/**
 * Consumo real por unidad con los km del tablero: en cada carga (tanque lleno), los litros
 * cargados reponen lo gastado desde la carga anterior. Hace falta al menos un tramo.
 */
export function consumoPorTablero(
  cargas: { unidad_id: string | null; km_tablero: number | null; litros: number | string | null }[],
): Map<string, { litros_cada_100km: number; km: number; tramos: number }> {
  const porUnidad = new Map<string, { km: number; litros: number }[]>();
  for (const c of cargas) {
    const litros = num(c.litros);
    if (!c.unidad_id || c.km_tablero === null || litros === null || litros <= 0) continue;
    porUnidad.set(c.unidad_id, [...(porUnidad.get(c.unidad_id) ?? []), { km: c.km_tablero, litros }]);
  }
  const r = new Map<string, { litros_cada_100km: number; km: number; tramos: number }>();
  for (const [unidad, lista] of porUnidad) {
    lista.sort((a, b) => a.km - b.km);
    let km = 0;
    let litros = 0;
    let tramos = 0;
    for (let i = 1; i < lista.length; i++) {
      const tramo = lista[i].km - lista[i - 1].km;
      if (tramo <= 0 || tramo > TRAMO_MAXIMO_KM) continue;
      km += tramo;
      litros += lista[i].litros;
      tramos++;
    }
    if (tramos > 0) r.set(unidad, { litros_cada_100km: unDecimal((litros / km) * 100), km, tramos });
  }
  return r;
}

/** Litros escritos en la configuración ("33,5", "1.462"). Vacío = "no lo sé". */
export function parsearConsumo(texto: string, maximo: number): { ok: true; valor: number | null } | { ok: false; error: string } {
  const limpio = texto.trim().replace(/\s/g, "");
  if (limpio === "") return { ok: true, valor: null };
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d))?$/.exec(limpio) ?? /^(\d+)\.(\d)$/.exec(limpio);
  if (!m) return { ok: false, error: `"${texto.trim()}" no es un número de litros. Escribilo así: 33,5` };
  const valor = Number(m[1].replace(/\./g, "")) + (m[2] ? Number(m[2]) / 10 : 0);
  if (valor <= 0) return { ok: false, error: "Los litros tienen que ser más que cero (o dejalo vacío)." };
  if (valor > maximo) return { ok: false, error: `Revisá los litros: ${valor.toLocaleString("es-AR")} parece demasiado.` };
  return { ok: true, valor };
}

export const NOMBRE_FUENTE: Record<Fuente, string> = {
  ruta: "consumo de la ruta",
  tablero: "km del tablero × consumo de la unidad",
  tarifa: "km de la ruta ida y vuelta × consumo de la unidad",
};

export const formatearDesvio = (d: number) => `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d)}%`;
