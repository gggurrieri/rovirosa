import { describe, expect, it } from "vitest";
import { parsearPlata } from "./cobros";
import {
  codigoViaje,
  cursorDespuesDeFormatear,
  formatearFecha,
  formatearMontoEscrito,
  formatearPlata,
  hoyEnArgentina,
  sumarDias,
} from "./formato";

describe("formatearPlata", () => {
  it("convierte centavos a pesos con separador de miles", () => {
    expect(formatearPlata(125_000_000)).toBe("$ 1.250.000");
  });

  it("muestra el total por cobrar del seed", () => {
    expect(formatearPlata(870_000_000)).toBe("$ 8.700.000");
  });

  it("agrupa también los miles chicos", () => {
    expect(formatearPlata(250_000)).toBe("$ 2.500");
  });

  it("muestra cero", () => {
    expect(formatearPlata(0)).toBe("$ 0");
  });

  it("muestra decimales solo si no son ,00", () => {
    expect(formatearPlata(125_000_050)).toBe("$ 1.250.000,50");
    expect(formatearPlata(5)).toBe("$ 0,05");
  });

  it("pone el signo adelante en los negativos", () => {
    expect(formatearPlata(-5_000_000)).toBe("-$ 50.000");
  });

  it("usa US$ para dólares", () => {
    expect(formatearPlata(1_200_000, "USD")).toBe("US$ 12.000");
  });

  it("rechaza montos que no son centavos enteros", () => {
    expect(() => formatearPlata(10.5)).toThrow();
    expect(() => formatearPlata(Number.NaN)).toThrow();
  });
});

describe("formatearFecha", () => {
  it("formatea una fecha sin hora (columna date) sin correrla de día", () => {
    expect(formatearFecha("2026-11-23")).toBe("23/11/2026");
    expect(formatearFecha("2026-01-01")).toBe("01/01/2026");
  });

  it("formatea un timestamp en hora de Argentina", () => {
    // 02:00 UTC del 24/11 son las 23:00 del 23/11 en Buenos Aires.
    expect(formatearFecha("2026-11-24T02:00:00Z")).toBe("23/11/2026");
    expect(formatearFecha(new Date("2026-11-24T15:00:00Z"))).toBe("24/11/2026");
  });

  it("rechaza fechas inválidas", () => {
    expect(() => formatearFecha("no es fecha")).toThrow();
  });
});

describe("hoyEnArgentina", () => {
  it("usa la fecha de Buenos Aires, no la UTC", () => {
    // 01:30 UTC del 24/11 todavía es 23/11 en Argentina.
    expect(hoyEnArgentina(new Date("2026-11-24T01:30:00Z"))).toBe("2026-11-23");
    expect(hoyEnArgentina(new Date("2026-11-24T03:30:00Z"))).toBe("2026-11-24");
  });
});

describe("sumarDias", () => {
  it("suma días cruzando fin de mes y de año", () => {
    expect(sumarDias("2026-11-24", 7)).toBe("2026-12-01");
    expect(sumarDias("2026-12-28", 7)).toBe("2027-01-04");
    expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("formatearMontoEscrito", () => {
  const f = (nuevo: string, anterior = "") => formatearMontoEscrito(nuevo, anterior);

  it("agrega los puntos de miles mientras se escribe", () => {
    expect(f("5000000")).toBe("5.000.000");
    expect(f("1250")).toBe("1.250");
    expect(f("125")).toBe("125");
  });

  it("deja la coma para los decimales, con dos como máximo", () => {
    expect(f("1250000,5")).toBe("1.250.000,5");
    expect(f("1.250.000,50")).toBe("1.250.000,50");
    expect(f("1,234")).toBe("1,23");
    expect(f("1500,")).toBe("1.500,");
  });

  it("reagrupa cuando se agrega o se borra un dígito", () => {
    expect(f("1.25000", "1.2500")).toBe("125.000");
    expect(f("1.25", "1.250")).toBe("125");
  });

  it("un punto recién tipeado al final es la coma decimal", () => {
    expect(f("1.", "1")).toBe("1,");
    expect(f("1.500.", "1.500")).toBe("1.500,");
  });

  it("un monto pegado con punto decimal no se multiplica por cien", () => {
    expect(f("1500.50")).toBe("1.500,50");
    expect(f("1500.5")).toBe("1.500,5");
    expect(f("1.250.000")).toBe("1.250.000");
    expect(f("1.250")).toBe("1.250");
  });

  it("limpia símbolos, letras, espacios y signos", () => {
    expect(f("$ 1500")).toBe("1.500");
    expect(f("US$ 2000")).toBe("2.000");
    expect(f("15a0")).toBe("150");
    expect(f("-300")).toBe("300");
  });

  it("saca ceros a la izquierda y completa el cero antes de la coma", () => {
    expect(f("0005")).toBe("5");
    expect(f("0")).toBe("0");
    expect(f(",5")).toBe("0,5");
  });

  it("ignora una segunda coma", () => {
    expect(f("1,2,3")).toBe("1,23");
  });

  it("vacío queda vacío", () => {
    expect(f("")).toBe("");
    expect(f("abc")).toBe("");
  });

  it("no pasa de 13 dígitos enteros (el máximo que se guarda sin perder centavos)", () => {
    expect(f("12345678901234567")).toBe("1.234.567.890.123");
  });

  it("lo formateado siempre lo entiende parsearPlata", () => {
    for (const texto of ["5000000", "1250000,5", "1500.50", "$ 1500", "0,5"]) {
      expect(parsearPlata(f(texto)).ok).toBe(true);
    }
  });
});

describe("cursorDespuesDeFormatear", () => {
  it("mantiene el cursor después del mismo dígito", () => {
    // "1.250" con el cursor después del 2; se tipea un 9 → "1.2950" (cursor en 4) → "12.950"
    expect(cursorDespuesDeFormatear("1.2950", 4, "12.950")).toBe(4);
  });

  it("si el cursor estaba al final, queda al final", () => {
    expect(cursorDespuesDeFormatear("12500", 5, "12.500")).toBe(6);
  });

  it("al borrar un punto de miles, el cursor no salta", () => {
    expect(cursorDespuesDeFormatear("1250", 1, "1.250")).toBe(1);
  });
});

describe("codigoViaje", () => {
  it("muestra el número del viaje con 4 cifras: V-0012", () => {
    expect(codigoViaje(1)).toBe("V-0001");
    expect(codigoViaje(12)).toBe("V-0012");
    expect(codigoViaje(9999)).toBe("V-9999");
  });
  it("con más de 4 cifras no corta (igual que codigo_viaje() en la base)", () => {
    expect(codigoViaje(10000)).toBe("V-10000");
    expect(codigoViaje(123456)).toBe("V-123456");
  });
});
