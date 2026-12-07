import { describe, expect, it } from "vitest";
import {
  calcularGanancia,
  costoChofer,
  diasDeViaje,
  formatearMargen,
  gananciaPorMes,
  menosRentables,
  parsearPorcentaje,
  porUnidad,
  resumenGanancia,
  textoCostoChofer,
  textoMotivos,
  validarCostoChofer,
  type ViajeGananciaBase,
} from "./ganancia";

const base: ViajeGananciaBase = {
  viaje_id: "v1",
  numero: 101,
  fecha_salida: "2026-11-10",
  fecha_llegada_estimada: "2026-11-12",
  estado: "entregado",
  origen: "José C. Paz",
  destino: "Córdoba",
  unidad_id: "u1",
  unidad: "Mosquito 1",
  chofer_id: "c1",
  chofer: "Juan",
  ingresos_ars: 300_000_000, // $ 3.000.000
  ingresos_usd: 0,
  gastos: { combustible: 60_000_000, peaje: 5_000_000, viatico: 10_000_000, otro: 0 },
  gastos_pendientes: 0,
  gastos_observados: 0,
  cargas_combustible: 2,
};

describe("diasDeViaje", () => {
  it("cuenta el día de salida y el de llegada", () => {
    expect(diasDeViaje("2026-11-10", "2026-11-12")).toBe(3);
    expect(diasDeViaje("2026-11-10", "2026-11-10")).toBe(1);
  });
  it("sin llegada estimada es un día", () => {
    expect(diasDeViaje("2026-11-10", null)).toBe(1);
  });
  it("cruza cambios de mes", () => {
    expect(diasDeViaje("2026-11-29", "2026-12-02")).toBe(4);
  });
});

describe("costoChofer", () => {
  const datos = { ingresos: 300_000_000, dias: 3, conChofer: true };
  it("sin costo por viaje (sueldo fijo, va aparte)", () => {
    expect(costoChofer({ modo: "ninguno", valor: 0 }, datos)).toBe(0);
  });
  it("monto fijo por viaje", () => {
    expect(costoChofer({ modo: "por_viaje", valor: 15_000_000 }, datos)).toBe(15_000_000);
  });
  it("monto por día de viaje", () => {
    expect(costoChofer({ modo: "por_dia", valor: 5_000_000 }, datos)).toBe(15_000_000);
  });
  it("porcentaje del precio, en centésimos de punto y redondeado al centavo", () => {
    expect(costoChofer({ modo: "porcentaje", valor: 1250 }, datos)).toBe(37_500_000); // 12,5 %
    expect(costoChofer({ modo: "porcentaje", valor: 333 }, { ...datos, ingresos: 101 })).toBe(3); // 3,3633 → 3
  });
  it("sin chofer asignado (lo maneja el dueño) no descuenta", () => {
    expect(costoChofer({ modo: "por_viaje", valor: 15_000_000 }, { ...datos, conChofer: false })).toBe(0);
  });
});

describe("validarCostoChofer", () => {
  it("acepta lo razonable", () => {
    expect(validarCostoChofer({ modo: "ninguno", valor: 0 })).toBeNull();
    expect(validarCostoChofer({ modo: "por_viaje", valor: 15_000_000 })).toBeNull();
    expect(validarCostoChofer({ modo: "porcentaje", valor: 1500 })).toBeNull();
  });
  it("rechaza modos inventados, montos en cero, negativos o con decimales y porcentajes imposibles", () => {
    expect(validarCostoChofer({ modo: "por_km" as never, valor: 1 })).toMatch(/forma/);
    expect(validarCostoChofer({ modo: "por_viaje", valor: 0 })).toMatch(/monto/);
    expect(validarCostoChofer({ modo: "por_dia", valor: -5 })).toMatch(/monto/);
    expect(validarCostoChofer({ modo: "por_dia", valor: 1.5 })).toMatch(/monto/);
    expect(validarCostoChofer({ modo: "porcentaje", valor: 0 })).toMatch(/porcentaje/);
    expect(validarCostoChofer({ modo: "porcentaje", valor: 10001 })).toMatch(/porcentaje/);
  });
});

describe("textoCostoChofer", () => {
  it("explica la regla en castellano", () => {
    expect(textoCostoChofer({ modo: "ninguno", valor: 0 })).toBe("No se descuenta el chofer (sueldo fijo, va aparte)");
    expect(textoCostoChofer({ modo: "por_viaje", valor: 15_000_000 })).toBe("$ 150.000 por viaje");
    expect(textoCostoChofer({ modo: "por_dia", valor: 5_000_000 })).toBe("$ 50.000 por día de viaje");
    expect(textoCostoChofer({ modo: "porcentaje", valor: 1250 })).toBe("12,5 % del precio del viaje");
  });
});

describe("calcularGanancia", () => {
  const chofer = { modo: "por_viaje" as const, valor: 15_000_000 };

  it("precio menos gastos menos chofer, con su margen", () => {
    const g = calcularGanancia(base, chofer, null);
    expect(g.ingresos).toBe(300_000_000);
    expect(g.gastos_total).toBe(75_000_000);
    expect(g.chofer_costo).toBe(15_000_000);
    expect(g.ganancia).toBe(210_000_000);
    expect(g.margen).toBeCloseTo(70);
    expect(g.motivos).toEqual([]);
    expect(g.confiable).toBe(true);
  });

  it("puede dar pérdida (negativa) y el margen también", () => {
    const g = calcularGanancia({ ...base, ingresos_ars: 50_000_000 }, chofer, null);
    expect(g.ganancia).toBe(-40_000_000);
    expect(g.margen).toBeCloseTo(-80);
  });

  it("pasa los dólares a pesos con la cotización de la empresa", () => {
    const g = calcularGanancia({ ...base, ingresos_ars: 0, ingresos_usd: 300_000 }, { modo: "ninguno", valor: 0 }, 1050.5);
    expect(g.ingresos).toBe(315_150_000); // USD 3.000 × 1.050,50
    expect(g.ingresos_usd).toBe(300_000);
    expect(g.confiable).toBe(true);
  });

  it("sin cotización del dólar no inventa: suma solo los pesos y avisa", () => {
    const g = calcularGanancia({ ...base, ingresos_usd: 300_000 }, chofer, null);
    expect(g.ingresos).toBe(300_000_000);
    expect(g.motivos).toContain("sin_cotizacion");
    expect(g.confiable).toBe(false);
  });

  it("sin entregar, sin combustible o con gastos sin revisar es provisoria", () => {
    expect(calcularGanancia({ ...base, estado: "en_viaje" }, chofer, null).motivos).toEqual(["sin_entregar"]);
    expect(calcularGanancia({ ...base, estado: "programado" }, chofer, null).motivos).toEqual(["sin_entregar"]);
    expect(calcularGanancia({ ...base, cargas_combustible: 0 }, chofer, null).motivos).toEqual(["sin_combustible"]);
    expect(calcularGanancia({ ...base, gastos_pendientes: 2 }, chofer, null).motivos).toEqual(["gastos_pendientes"]);
    expect(calcularGanancia({ ...base, gastos_observados: 1 }, chofer, null).motivos).toEqual(["gastos_observados"]);
    expect(calcularGanancia({ ...base, estado: "cerrado" }, chofer, null).confiable).toBe(true);
  });

  it("un viaje cancelado no paga chofer ni pide combustible: queda la seña menos lo gastado", () => {
    const g = calcularGanancia(
      { ...base, estado: "cancelado", ingresos_ars: 20_000_000, gastos: { combustible: 0, peaje: 0, viatico: 0, otro: 5_000_000 }, cargas_combustible: 0 },
      chofer,
      null,
    );
    expect(g.chofer_costo).toBe(0);
    expect(g.ganancia).toBe(15_000_000);
    expect(g.motivos).toEqual([]);
  });

  it("sin ingresos el margen no existe (no dividir por cero)", () => {
    expect(calcularGanancia({ ...base, ingresos_ars: 0 }, chofer, null).margen).toBeNull();
  });
});

describe("textoMotivos", () => {
  it("dice por qué es provisoria", () => {
    expect(textoMotivos(["sin_entregar"], { pendientes: 0, observados: 0 })).toBe("Provisoria: el viaje no se entregó todavía.");
    expect(textoMotivos(["sin_combustible", "gastos_pendientes"], { pendientes: 2, observados: 0 })).toBe(
      "Provisoria: no hay combustible cargado y hay 2 gastos sin revisar.",
    );
    expect(textoMotivos(["gastos_pendientes", "gastos_observados", "sin_cotizacion"], { pendientes: 1, observados: 1 })).toBe(
      "Provisoria: hay 1 gasto sin revisar, 1 gasto observado y falta la cotización del dólar.",
    );
    expect(textoMotivos([], { pendientes: 0, observados: 0 })).toBe("");
  });
});

describe("formatearMargen", () => {
  it("con una décima y coma", () => {
    expect(formatearMargen(70)).toBe("70 %");
    expect(formatearMargen(12.345)).toBe("12,3 %");
    expect(formatearMargen(-8.06)).toBe("-8,1 %");
    expect(formatearMargen(null)).toBe("—");
  });
});

describe("resumen del mes", () => {
  const chofer = { modo: "ninguno" as const, valor: 0 };
  const filas = [
    calcularGanancia(base, chofer, null), // gana 2.250.000
    calcularGanancia({ ...base, viaje_id: "v2", numero: 102, ingresos_ars: 100_000_000, unidad_id: "u2", unidad: "Amarok" }, chofer, null), // gana 250.000
    calcularGanancia({ ...base, viaje_id: "v3", numero: 103, estado: "en_viaje" }, chofer, null), // provisoria, gana 2.250.000
    calcularGanancia({ ...base, viaje_id: "v4", numero: 104, estado: "cancelado", ingresos_ars: 0, gastos: { combustible: 0, peaje: 0, viatico: 0, otro: 0 }, cargas_combustible: 0 }, chofer, null),
  ];

  it("suma todos los viajes, descuenta los mantenimientos y cuenta los provisorios", () => {
    const r = resumenGanancia(filas, 30_000_000);
    expect(r.viajes).toBe(3); // el cancelado sin plata no cuenta
    expect(r.provisorios).toBe(1);
    expect(r.ingresos).toBe(700_000_000);
    expect(r.gastos).toBe(225_000_000);
    expect(r.ganancia_viajes).toBe(475_000_000);
    expect(r.mantenimiento).toBe(30_000_000);
    expect(r.ganancia).toBe(445_000_000);
    expect(r.margen).toBeCloseTo(63.571, 2);
  });

  it("descuenta los costos fijos y avisa los que no se pudieron contar", () => {
    const r = resumenGanancia(filas, 30_000_000, { total: 45_000_000, sinCotizacion: 1 });
    expect(r.costos_fijos).toBe(45_000_000);
    expect(r.costos_fijos_sin_cotizacion).toBe(1);
    expect(r.ganancia).toBe(400_000_000);
  });

  it("sin viajes no hay margen, pero los costos fijos igual pesan", () => {
    expect(resumenGanancia([], 0, { total: 45_000_000, sinCotizacion: 0 })).toMatchObject({ viajes: 0, ganancia: -45_000_000, margen: null });
  });

  it("sin viajes no hay margen", () => {
    expect(resumenGanancia([], 0)).toMatchObject({ viajes: 0, ganancia: 0, margen: null });
  });

  it("por unidad, de mayor a menor ganancia", () => {
    const u = porUnidad(filas);
    expect(u.map((x) => [x.unidad, x.viajes, x.ganancia, x.provisorios])).toEqual([
      ["Mosquito 1", 2, 450_000_000, 1],
      ["Amarok", 1, 25_000_000, 0],
    ]);
  });

  it("los menos rentables: solo con número confiable, el peor margen primero", () => {
    expect(menosRentables(filas, 5).map((x) => x.numero)).toEqual([102, 101]);
  });
});

describe("gananciaPorMes", () => {
  it("agrupa los viajes por mes de salida y descuenta el mantenimiento de cada mes", () => {
    const chofer = { modo: "ninguno" as const, valor: 0 };
    const filas = [
      calcularGanancia(base, chofer, null), // noviembre: 2.250.000
      calcularGanancia({ ...base, viaje_id: "v2", fecha_salida: "2026-10-30", ingresos_ars: 100_000_000 }, chofer, null), // octubre: 250.000
    ];
    const r = gananciaPorMes(filas, [{ fecha: "2026-11-03", monto: 10_000_000 }, { fecha: "2026-09-01", monto: 99 }], ["2026-10", "2026-11", "2026-12"]);
    expect(r.map((m) => [m.mes, m.viajes, m.ganancia])).toEqual([
      ["2026-10", 1, 25_000_000],
      ["2026-11", 1, 215_000_000],
      ["2026-12", 0, 0],
    ]);
  });
  it("cada mes descuenta sus costos fijos", () => {
    const chofer = { modo: "ninguno" as const, valor: 0 };
    const r = gananciaPorMes([calcularGanancia(base, chofer, null)], [], ["2026-10", "2026-11"], (mes) => ({ total: mes === "2026-11" ? 5_000_000 : 1_000_000, sinCotizacion: 0 }));
    expect(r.map((m) => [m.mes, m.costos_fijos, m.ganancia])).toEqual([
      ["2026-10", 1_000_000, -1_000_000],
      ["2026-11", 5_000_000, 220_000_000],
    ]);
  });
});

describe("parsearPorcentaje", () => {
  it("lee porcentajes en formato argentino", () => {
    expect(parsearPorcentaje("15")).toEqual({ ok: true, valor: 1500 });
    expect(parsearPorcentaje("12,5")).toEqual({ ok: true, valor: 1250 });
    expect(parsearPorcentaje(" 12,25 % ")).toEqual({ ok: true, valor: 1225 });
    expect(parsearPorcentaje("7.5")).toEqual({ ok: true, valor: 750 });
    expect(parsearPorcentaje("100")).toEqual({ ok: true, valor: 10000 });
  });
  it("rechaza vacíos, cero, más de 100, negativos y texto", () => {
    expect(parsearPorcentaje("")).toMatchObject({ ok: false });
    expect(parsearPorcentaje("0")).toMatchObject({ ok: false, error: expect.stringMatching(/mayor a 0/) });
    expect(parsearPorcentaje("100,5")).toMatchObject({ ok: false });
    expect(parsearPorcentaje("-5")).toMatchObject({ ok: false });
    expect(parsearPorcentaje("diez")).toMatchObject({ ok: false });
    expect(parsearPorcentaje("12,555")).toMatchObject({ ok: false });
  });
});
