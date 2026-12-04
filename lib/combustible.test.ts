import { describe, expect, it } from "vitest";
import {
  alertasRepetidas,
  compararCombustible,
  consumoPorTablero,
  litrosEsperados,
  parsearConsumo,
  resumirPorGrupo,
  type ViajeCombustible,
} from "./combustible";

const U = { amarillo: 10, rojo: 20 };

const viaje = (x: Partial<ViajeCombustible> = {}): ViajeCombustible => ({
  viaje_id: "v1",
  numero: 21,
  fecha_salida: "2026-11-20",
  estado: "entregado",
  origen: "Buenos Aires",
  destino: "Córdoba",
  unidad_id: "u1",
  unidad: "Mosquito 1",
  chofer_id: "c1",
  chofer: "Chofer A",
  tarifa_km: 700,
  km_salida: null,
  km_regreso: null,
  litros_ruta: "462.0",
  litros_cada_100km: null,
  litros_cargados: "480.0",
  pesos_combustible: 47000000,
  cargas: 3,
  cargas_sin_litros: 0,
  ...x,
});

describe("litrosEsperados", () => {
  it("manda la ruta (ida y vuelta) cuando está cargada", () => {
    expect(litrosEsperados(viaje({ litros_cada_100km: 35 }))).toEqual({ litros: 462, fuente: "ruta" });
  });
  it("sin ruta: litros cada 100 km por los km del tablero, o por los km de la tarifa ida y vuelta", () => {
    expect(litrosEsperados(viaje({ litros_ruta: null, litros_cada_100km: "35.0", km_salida: 100000, km_regreso: 101500 }))).toEqual({ litros: 525, fuente: "tablero" });
    expect(litrosEsperados(viaje({ litros_ruta: null, litros_cada_100km: 35 }))).toEqual({ litros: 490, fuente: "tarifa" });
  });
  it("sin dato no inventa nada", () => {
    expect(litrosEsperados(viaje({ litros_ruta: null }))).toBeNull();
    expect(litrosEsperados(viaje({ litros_ruta: null, litros_cada_100km: 35, tarifa_km: null }))).toBeNull();
    expect(litrosEsperados(viaje({ litros_ruta: "0" }))).toBeNull();
  });
});

describe("compararCombustible", () => {
  it("compara un viaje terminado: desvío y semáforo", () => {
    expect(compararCombustible(viaje(), U)).toEqual({ estado: "comparado", esperado: 462, fuente: "ruta", litros: 480, desvio: 4, semaforo: "verde", faltanTickets: false });
    expect(compararCombustible(viaje({ litros_cargados: 520 }), U)).toMatchObject({ desvio: 13, semaforo: "amarillo" });
    expect(compararCombustible(viaje({ litros_cargados: 560 }), U)).toMatchObject({ desvio: 21, semaforo: "rojo" });
  });
  it("justo en el umbral todavía no cambia de color", () => {
    expect(compararCombustible(viaje({ litros_ruta: 500, litros_cargados: 550 }), U)).toMatchObject({ desvio: 10, semaforo: "verde" });
    expect(compararCombustible(viaje({ litros_ruta: 500, litros_cargados: 600 }), U)).toMatchObject({ desvio: 20, semaforo: "amarillo" });
  });
  it("mucho menos de lo esperado: verde, pero avisa que pueden faltar tickets", () => {
    expect(compararCombustible(viaje({ litros_cargados: 300 }), U)).toMatchObject({ desvio: -35, semaforo: "verde", faltanTickets: true });
  });
  it("en curso no compara (falta la vuelta)", () => {
    expect(compararCombustible(viaje({ estado: "en_viaje" }), U)).toEqual({ estado: "en_curso", litros: 480 });
  });
  it("terminado sin cargas, sin consumo esperado o con cargas sin litros", () => {
    expect(compararCombustible(viaje({ cargas: 0, litros_cargados: 0 }), U)).toEqual({ estado: "sin_cargas", esperado: 462 });
    expect(compararCombustible(viaje({ litros_ruta: null }), U)).toEqual({ estado: "sin_esperado", litros: 480, sinUnidad: false });
    expect(compararCombustible(viaje({ unidad_id: null, unidad: null, litros_ruta: null }), U)).toMatchObject({ estado: "sin_esperado", sinUnidad: true });
    expect(compararCombustible(viaje({ cargas_sin_litros: 1 }), U)).toEqual({ estado: "cargas_sin_litros", litros: 480, sinLitros: 1, esperado: 462 });
  });
});

describe("alertasRepetidas", () => {
  const rojo = (n: number, fecha: string, x: Partial<ViajeCombustible> = {}) => viaje({ viaje_id: `v${n}`, numero: n, fecha_salida: fecha, litros_cargados: 600, ...x });
  it("avisa cuando una unidad da rojo en sus 2 últimos viajes comparables", () => {
    const a = alertasRepetidas([rojo(23, "2026-11-25"), rojo(21, "2026-11-20"), viaje({ viaje_id: "v19", numero: 19, fecha_salida: "2026-11-10" })], U);
    expect(a).toEqual([{ clave: "u1", quien: "Mosquito 1 · Chofer A", viajes: [{ id: "v23", numero: 23, desvio: 30 }, { id: "v21", numero: 21, desvio: 30 }] }]);
  });
  it("un solo viaje en rojo no avisa; el último en verde tampoco", () => {
    expect(alertasRepetidas([rojo(23, "2026-11-25")], U)).toEqual([]);
    expect(alertasRepetidas([viaje({ viaje_id: "v24", numero: 24, fecha_salida: "2026-11-28" }), rojo(23, "2026-11-25"), rojo(21, "2026-11-20")], U)).toEqual([]);
  });
  it("los viajes que no se pueden comparar no cortan la racha", () => {
    const a = alertasRepetidas([viaje({ viaje_id: "v24", numero: 24, fecha_salida: "2026-11-28", estado: "en_viaje" }), rojo(23, "2026-11-25"), rojo(21, "2026-11-20", { cargas_sin_litros: 1 }), rojo(20, "2026-11-18")], U);
    expect(a.map((x) => x.viajes.map((v) => v.numero))).toEqual([[23, 20]]);
  });
  it("por chofer, cuando maneja distintas unidades", () => {
    const a = alertasRepetidas([rojo(23, "2026-11-25", { unidad_id: "u2", unidad: "Mosquito 2" }), rojo(21, "2026-11-20")], U);
    expect(a).toEqual([{ clave: "c1", quien: "Chofer A", viajes: [{ id: "v23", numero: 23, desvio: 30 }, { id: "v21", numero: 21, desvio: 30 }] }]);
  });
});

describe("resumirPorGrupo", () => {
  it("suma por unidad y calcula el desvío solo con los viajes comparables", () => {
    const r = resumirPorGrupo(
      [
        viaje({ viaje_id: "a", litros_ruta: 500, litros_cargados: 550 }),
        viaje({ viaje_id: "b", litros_ruta: 500, litros_cargados: 600 }),
        viaje({ viaje_id: "c", estado: "en_viaje", litros_cargados: 100, pesos_combustible: 1000 }),
        viaje({ viaje_id: "d", unidad_id: "u2", unidad: "Mosquito 2", litros_ruta: null }),
      ],
      "unidad",
      U,
    );
    expect(r).toEqual([
      { clave: "u1", nombre: "Mosquito 1", viajes: 3, litros: 1250, pesos: 47000000 * 2 + 1000, comparados: 2, desvio: 15, semaforo: "amarillo" },
      { clave: "u2", nombre: "Mosquito 2", viajes: 1, litros: 480, pesos: 47000000, comparados: 0, desvio: null, semaforo: null },
    ]);
  });
  it("sin unidad o sin chofer quedan juntos y al final", () => {
    const r = resumirPorGrupo([viaje({ chofer_id: null, chofer: null }), viaje({ litros_cargados: 600 })], "chofer", U);
    expect(r.map((x) => x.nombre)).toEqual(["Chofer A", "Sin chofer"]);
  });
});

describe("consumoPorTablero", () => {
  it("litros cada 100 km entre cargas seguidas de la misma unidad (tanque lleno)", () => {
    const r = consumoPorTablero([
      { unidad_id: "u1", km_tablero: 100000, litros: 300 },
      { unidad_id: "u1", km_tablero: 101000, litros: "350.0" },
      { unidad_id: "u1", km_tablero: 101800, litros: 270 },
      { unidad_id: "u2", km_tablero: 50000, litros: 80 },
    ]);
    expect(r.get("u1")).toEqual({ litros_cada_100km: 34.4, km: 1800, tramos: 2 });
    expect(r.has("u2")).toBe(false);
  });
  it("ignora cargas sin km o sin litros, tramos sin avance o absurdos", () => {
    const r = consumoPorTablero([
      { unidad_id: "u1", km_tablero: 100000, litros: 300 },
      { unidad_id: "u1", km_tablero: null, litros: 300 },
      { unidad_id: "u1", km_tablero: 100000, litros: 100 },
      { unidad_id: "u1", km_tablero: 109000, litros: 300 },
      { unidad_id: null, km_tablero: 1, litros: 1 },
    ]);
    expect(r.size).toBe(0);
  });
});

describe("parsearConsumo", () => {
  it("lee números con coma; vacío es 'no lo sé'", () => {
    expect(parsearConsumo("33,5", 200)).toEqual({ ok: true, valor: 33.5 });
    expect(parsearConsumo("1.462", 10000)).toEqual({ ok: true, valor: 1462 });
    expect(parsearConsumo(" ", 200)).toEqual({ ok: true, valor: null });
  });
  it("rechaza cero, letras y valores fuera de rango", () => {
    expect(parsearConsumo("0", 200).ok).toBe(false);
    expect(parsearConsumo("mucho", 200).ok).toBe(false);
    expect(parsearConsumo("250", 200).ok).toBe(false);
  });
});
