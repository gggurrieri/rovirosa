import { describe, expect, it } from "vitest";
import { aPesos, esMonedaExtranjera, formatearEnMoneda, MONEDAS, parsearCotizacion } from "./monedas";
import { cuandoToca, estadoControl, type Control } from "./mantenimiento";

describe("monedas", () => {
  it("las monedas de los países limítrofes y el dólar", () => {
    expect(MONEDAS.map((m) => m.codigo)).toEqual(["USD", "CLP", "BRL", "UYU", "PYG", "BOB"]);
    expect(esMonedaExtranjera("CLP")).toBe(true);
    expect(esMonedaExtranjera("ARS")).toBe(false);
    expect(esMonedaExtranjera("EUR")).toBe(false);
  });

  it("muestra el monto con el código: sin decimales si no hay", () => {
    expect(formatearEnMoneda(500000, "CLP")).toBe("5.000 CLP");
    expect(formatearEnMoneda(12050, "USD")).toBe("120,50 USD");
  });

  it("convierte a pesos con el mismo redondeo que la base", () => {
    expect(aPesos(500000, 1.3)).toBe(650000);
    expect(aPesos(333, 1.5)).toBe(500); // 499,5 → 500
    expect(aPesos(12050, 1250.5)).toBe(15068525);
  });

  it("lee la cotización como se escribe en Argentina", () => {
    expect(parsearCotizacion("1,3")).toEqual({ ok: true, valor: 1.3 });
    expect(parsearCotizacion("1.250,50")).toEqual({ ok: true, valor: 1250.5 });
    expect(parsearCotizacion(" 1250 ")).toEqual({ ok: true, valor: 1250 });
    expect(parsearCotizacion("0,001234")).toEqual({ ok: true, valor: 0.001234 });
    expect(parsearCotizacion("0")).toMatchObject({ ok: false });
    expect(parsearCotizacion("")).toMatchObject({ ok: false });
    expect(parsearCotizacion("mil")).toMatchObject({ ok: false });
    expect(parsearCotizacion("0,0000001")).toMatchObject({ ok: false });
  });
});

describe("cuandoToca", () => {
  const c: Control = { id: "c", unidad_id: "u", nombre: "Service", cada_km: 20000, cada_meses: 12, ultimo_fecha: "2026-06-01", ultimo_km: 140000, aviso_km: 1500, aviso_dias: 15, activo: true };
  it("pone primero lo más urgente", () => {
    expect(cuandoToca(estadoControl(c, [], 158600, "2026-11-25"))).toBe("Faltan 1.400 km · Vence en 188 días");
    expect(cuandoToca(estadoControl({ ...c, cada_km: null, ultimo_fecha: "2025-11-01" }, [], null, "2026-11-25"))).toBe("Venció hace 24 días");
    expect(cuandoToca(estadoControl({ ...c, cada_meses: null }, [], 160500, "2026-11-25"))).toBe("Pasado por 500 km");
  });
});
