import { describe, expect, it } from "vitest";
import { csvGastos, filtrosGastosAURL, filtrosGastosDesdeURL, formatearLitros, montoInusual, parsearKm, parsearLitros, resumirGastos, validarGasto, type FormularioGasto } from "./gastos";

const base: FormularioGasto = { tipo: "combustible", fecha: "2026-11-25", monto: "185.000", litros: "210,5", km: "154.320", detalle: "" };
const ctx = { hoy: "2026-11-25", salida: "2026-11-21" };

describe("parsearLitros", () => {
  it("lee coma o punto decimal y puntos de miles", () => {
    expect(parsearLitros("210,5")).toEqual({ ok: true, valor: 210.5 });
    expect(parsearLitros("210.5")).toEqual({ ok: true, valor: 210.5 });
    expect(parsearLitros("1.500")).toEqual({ ok: true, valor: 1500 });
    expect(parsearLitros(" 80 ")).toEqual({ ok: true, valor: 80 });
    expect(parsearLitros("100,25")).toEqual({ ok: true, valor: 100.3 });
  });
  it("vacío es opcional; texto, cero o absurdos no", () => {
    expect(parsearLitros("")).toEqual({ ok: true, valor: null });
    expect(parsearLitros("mucho").ok).toBe(false);
    expect(parsearLitros("0").ok).toBe(false);
    expect(parsearLitros("5000").ok).toBe(false);
  });
});

describe("parsearKm", () => {
  it("lee los números del tablero con o sin puntos", () => {
    expect(parsearKm("154.320")).toEqual({ ok: true, valor: 154320 });
    expect(parsearKm("154320")).toEqual({ ok: true, valor: 154320 });
    expect(parsearKm("")).toEqual({ ok: true, valor: null });
  });
  it("rechaza decimales, letras y absurdos", () => {
    expect(parsearKm("154,3").ok).toBe(false);
    expect(parsearKm("abc").ok).toBe(false);
    expect(parsearKm("12345678").ok).toBe(false);
  });
});

describe("validarGasto", () => {
  it("combustible completo", () => {
    expect(validarGasto(base, ctx)).toEqual({
      ok: true,
      valor: { tipo: "combustible", fecha: "2026-11-25", monto_centavos: 18500000, litros: 210.5, km_tablero: 154320, detalle: null },
    });
  });
  it("peaje: ignora litros y km que quedaron escritos", () => {
    const r = validarGasto({ ...base, tipo: "peaje", monto: "4.500", detalle: "  Peaje   Zárate " }, ctx);
    expect(r).toEqual({ ok: true, valor: { tipo: "peaje", fecha: "2026-11-25", monto_centavos: 450000, litros: null, km_tablero: null, detalle: "Peaje Zárate" } });
  });
  it("pide tipo, monto y fecha válidos", () => {
    expect(validarGasto({ ...base, tipo: "" }, ctx)).toEqual({ ok: false, error: "Elegí qué tipo de gasto es." });
    expect(validarGasto({ ...base, monto: "" }, ctx).ok).toBe(false);
    expect(validarGasto({ ...base, monto: "0" }, ctx).ok).toBe(false);
    expect(validarGasto({ ...base, fecha: "" }, ctx)).toEqual({ ok: false, error: "Elegí la fecha del gasto." });
  });
  it("fecha futura o muy anterior a la salida", () => {
    expect(validarGasto({ ...base, fecha: "2026-11-26" }, ctx)).toEqual({ ok: false, error: "La fecha del gasto no puede ser futura." });
    expect(validarGasto({ ...base, fecha: "2026-11-14" }, ctx).ok).toBe(true);
    expect(validarGasto({ ...base, fecha: "2026-11-13" }, ctx)).toEqual({ ok: false, error: "La fecha es muy anterior a la salida del viaje (21/11/2026)." });
  });
  it("'otro' necesita detalle", () => {
    expect(validarGasto({ ...base, tipo: "otro", detalle: "  " }, ctx)).toEqual({ ok: false, error: "Contá en una línea qué fue el gasto." });
    expect(validarGasto({ ...base, tipo: "otro", detalle: "Lavado del camión" }, ctx).ok).toBe(true);
  });
  it("litros o km mal escritos frenan solo en combustible", () => {
    expect(validarGasto({ ...base, litros: "mucho" }, ctx).ok).toBe(false);
    expect(validarGasto({ ...base, km: "1,5" }, ctx).ok).toBe(false);
    expect(validarGasto({ ...base, tipo: "viatico", litros: "mucho", km: "1,5" }, ctx).ok).toBe(true);
  });
});

describe("montoInusual", () => {
  it("avisa un posible cero de más según el tipo", () => {
    expect(montoInusual("peaje", 450000)).toBe(false);
    expect(montoInusual("peaje", 45000000)).toBe(true);
    expect(montoInusual("combustible", 18500000)).toBe(false);
    expect(montoInusual("combustible", 1850000000)).toBe(true);
  });
});

describe("resumirGastos", () => {
  it("suma por tipo y cuenta pendientes, observados y sin foto; los anulados no cuentan", () => {
    const r = resumirGastos([
      { tipo: "combustible", monto_centavos: 18500000, litros: "210.5", con_foto: true, revision: "aprobado", anulado_en: null },
      { tipo: "combustible", monto_centavos: 9000000, litros: 100.2, con_foto: false, revision: "pendiente", anulado_en: null },
      { tipo: "peaje", monto_centavos: 450000, litros: null, con_foto: false, revision: "observado", anulado_en: null },
      { tipo: "viatico", monto_centavos: 2500000, litros: null, con_foto: true, revision: "pendiente", anulado_en: "2026-11-25T10:00:00Z" },
    ]);
    expect(r).toEqual({
      cantidad: 3,
      total_centavos: 27950000,
      por_tipo: { combustible: 27500000, peaje: 450000, viatico: 0, otro: 0 },
      litros: 310.7,
      sin_foto: 2,
      sin_revisar: 1,
      observados: 1,
    });
  });
  it("sin gastos: todo en cero", () => {
    expect(resumirGastos([]).total_centavos).toBe(0);
  });
});

describe("formatos y CSV", () => {
  it("litros en formato argentino", () => {
    expect(formatearLitros(210.5)).toBe("210,5 L");
    expect(formatearLitros("1500")).toBe("1.500 L");
  });
  it("CSV para Excel, con montos sumables y textos del chofer neutralizados", () => {
    const csv = csvGastos([
      {
        fecha: "2026-11-25",
        viaje_numero: 12,
        ruta: "Buenos Aires → Mar del Plata",
        unidad: "Mosquito 2",
        chofer: "Chofer B",
        tipo: "combustible",
        monto_centavos: 18500050,
        litros: "210.5",
        km_tablero: 154320,
        detalle: "=HYPERLINK(\"x\")",
        con_foto: true,
        cargado_por: "Chofer (link)",
        revision: "aprobado",
        revision_nota: null,
        anulado_motivo: null,
      },
    ]);
    const [encabezado, fila] = csv.replace("﻿", "").split("\r\n");
    expect(encabezado.split(";")[6]).toBe("Monto");
    expect(fila).toBe(`25/11/2026;V-0012;Buenos Aires → Mar del Plata;Mosquito 2;Chofer B;Combustible;185000,50;210,5;154320;"'=HYPERLINK(""x"")";Con foto;Chofer (link);Aprobado;;;ARS;;`);
  });

  it("un gasto en otra moneda lleva el monto del ticket y la cotización", () => {
    const csv = csvGastos([
      { fecha: "2026-11-25", viaje_numero: 12, ruta: "Mendoza → Santiago", unidad: null, chofer: null, tipo: "peaje", monto_centavos: 650000, litros: null, km_tablero: null,
        detalle: null, con_foto: false, cargado_por: "Chofer (link)", revision: "pendiente", revision_nota: null, anulado_motivo: null,
        moneda: "CLP", monto_moneda_centavos: 500000, cotizacion: "1.300000" },
    ]);
    const [encabezado, fila] = csv.replace("\uFEFF", "").split("\r\n");
    expect(encabezado.split(";").slice(-3)).toEqual(["Moneda", "Monto en la moneda", "Cotización"]);
    expect(fila.split(";").slice(-3)).toEqual(["CLP", "5000", "1,3"]);
    expect(fila.split(";")[6]).toBe("6500");
  });
});

describe("filtros de la pantalla Gastos", () => {
  it("por defecto, el mes en curso", () => {
    expect(filtrosGastosDesdeURL({}, "2026-12-04")).toEqual({ desde: "2026-12-01", hasta: "2026-12-04", unidad: null, chofer: null, tipo: null, revision: null, anulados: false });
  });
  it("lee filtros válidos e ignora lo inventado", () => {
    const id = "6d17062f-b680-5151-905c-f9ce98f3fb0e";
    const f = filtrosGastosDesdeURL(new URLSearchParams(`desde=2026-11-30&hasta=2026-11-01&unidad=${id}&chofer=x';drop&tipo=peaje&revision=observado&anulados=1`), "2026-12-04");
    expect(f).toEqual({ desde: "2026-11-01", hasta: "2026-11-30", unidad: id, chofer: null, tipo: "peaje", revision: "observado", anulados: true });
    expect(filtrosGastosDesdeURL({ tipo: "nafta", revision: "toString" }, "2026-12-04")).toMatchObject({ tipo: null, revision: null });
  });
  it("ida y vuelta por la dirección", () => {
    const f = filtrosGastosDesdeURL({ desde: "2026-11-01", hasta: "2026-11-30", tipo: "combustible" }, "2026-12-04");
    expect(filtrosGastosDesdeURL(new URLSearchParams(filtrosGastosAURL(f)), "2026-12-04")).toEqual(f);
  });
});
