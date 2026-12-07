import { describe, expect, it } from "vitest";
import { type CostoFijo, costosDelMes, esMes, mensualDe, mesAnterior, mesDe, nombreMesCorto, opcionesMeses, vigenteEn, vigentesDesde } from "./costos-fijos";

const costo = (c: Partial<CostoFijo>): CostoFijo => ({
  id: "x",
  nombre: "Seguro",
  unidad_id: null,
  unidad: null,
  monto_centavos: 45000000,
  moneda: "ARS",
  frecuencia: "mensual",
  desde: "2026-09",
  hasta: null,
  anterior_id: null,
  ...c,
});

describe("meses", () => {
  it("mesDe toma el año y mes de una fecha", () => {
    expect(mesDe("2026-11-25")).toBe("2026-11");
    expect(mesDe("2026-11-01T03:00:00Z")).toBe("2026-11");
  });
  it("mesAnterior cruza el año", () => {
    expect(mesAnterior("2027-01")).toBe("2026-12");
    expect(mesAnterior("2026-11")).toBe("2026-10");
  });
  it("nombreMesCorto", () => {
    expect(nombreMesCorto("2026-12")).toBe("dic 2026");
  });
});

describe("vigenteEn", () => {
  it("cuenta desde el mes de inicio hasta el último (incluidos)", () => {
    const c = costo({ desde: "2026-09", hasta: "2026-11" });
    expect(vigenteEn(c, "2026-08")).toBe(false);
    expect(vigenteEn(c, "2026-09")).toBe(true);
    expect(vigenteEn(c, "2026-11")).toBe(true);
    expect(vigenteEn(c, "2026-12")).toBe(false);
  });
  it("sin último mes sigue vigente", () => {
    expect(vigenteEn(costo({ desde: "2026-09" }), "2030-01")).toBe(true);
  });
});

describe("mensualDe", () => {
  it("el anual se reparte en 12 (redondeado al centavo)", () => {
    expect(mensualDe(costo({ frecuencia: "anual", monto_centavos: 120000000 }))).toBe(10000000);
    expect(mensualDe(costo({ frecuencia: "anual", monto_centavos: 100 }))).toBe(8);
    expect(mensualDe(costo({ monto_centavos: 100 }))).toBe(100);
  });
});

describe("costosDelMes", () => {
  const costos = [
    costo({ id: "seguro", desde: "2026-09", hasta: "2026-11", monto_centavos: 45000000 }),
    costo({ id: "seguro2", desde: "2026-12", monto_centavos: 52000000, anterior_id: "seguro" }),
    costo({ id: "contador", nombre: "Contador", moneda: "USD", frecuencia: "anual", desde: "2026-11", monto_centavos: 120000 }),
  ];
  it("suma en pesos lo vigente ese mes; el aumento vale desde su mes", () => {
    expect(costosDelMes(costos, "2026-10", 1000)).toEqual({ total: 45000000, sinCotizacion: 0 });
    // noviembre: seguro viejo + contador USD 1.200/12 = USD 100 × 1.000
    expect(costosDelMes(costos, "2026-11", 1000)).toEqual({ total: 45000000 + 10000000, sinCotizacion: 0 });
    expect(costosDelMes(costos, "2026-12", 1000)).toEqual({ total: 52000000 + 10000000, sinCotizacion: 0 });
  });
  it("sin cotización del dólar no inventa: lo cuenta aparte", () => {
    expect(costosDelMes(costos, "2026-12", null)).toEqual({ total: 52000000, sinCotizacion: 1 });
  });
  it("sin costos, cero", () => {
    expect(costosDelMes([], "2026-12", 1000)).toEqual({ total: 0, sinCotizacion: 0 });
  });
});

describe("vigentesDesde", () => {
  it("muestra lo vigente y lo que arranca después; no lo que ya terminó", () => {
    const costos = [
      costo({ id: "viejo", desde: "2026-01", hasta: "2026-06" }),
      costo({ id: "actual", desde: "2026-07", hasta: "2026-12" }),
      costo({ id: "futuro", desde: "2027-01", anterior_id: "actual" }),
      costo({ id: "gps", nombre: "GPS", desde: "2026-03" }),
    ];
    expect(vigentesDesde(costos, "2026-11").map((c) => c.id)).toEqual(["gps", "actual", "futuro"]);
  });
});

describe("opcionesMeses y esMes", () => {
  it("arma el desplegable alrededor del mes actual", () => {
    const o = opcionesMeses("2026-11", 2, 2);
    expect(o.map((x) => x.valor)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]);
    expect(o[2].texto).toBe("nov 2026 (este mes)");
  });
  it("valida el mes que llega del formulario", () => {
    expect(esMes("2026-11")).toBe(true);
    expect(esMes("2026-13")).toBe(false);
    expect(esMes("1999-01")).toBe(false);
    expect(esMes("2026-1")).toBe(false);
  });
});
