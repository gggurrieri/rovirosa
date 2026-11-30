import { describe, expect, it } from "vitest";
import { armarCSV, celda, decimal, monto, montoExcel } from "./csv";

describe("montoExcel", () => {
  it("pesos enteros, con centavos y negativos (sin perder el signo)", () => {
    expect(montoExcel(120000000)).toBe("1200000");
    expect(montoExcel(120000050)).toBe("1200000,50");
    expect(montoExcel(5)).toBe("0,05");
    expect(montoExcel(-50)).toBe("-0,50");
    expect(montoExcel(-120000000)).toBe("-1200000");
    expect(montoExcel(0)).toBe("0");
  });
});

describe("celda", () => {
  it("neutraliza lo que Excel ejecutaría como fórmula", () => {
    for (const peligroso of ["=1+1", "+54 11", "-2", "@SUMA", "\tx", "\rx", " =HYPERLINK(1)", "\u3000=1", "\uFF1D1+1", "\uFF20x"]) expect(celda(peligroso).replace(/^"/, "")).toMatch(/^'/);
    expect(celda("Juan")).toBe("Juan");
  });
  it("entrecomilla separadores, comillas y saltos de línea", () => {
    expect(celda('Dijo "hola"; chau')).toBe('"Dijo ""hola""; chau"');
    expect(celda("dos\nrenglones")).toBe('"dos\nrenglones"');
  });
  it("vacíos, sí/no y números", () => {
    expect(celda(null)).toBe("");
    expect(celda(undefined)).toBe("");
    expect(celda(true)).toBe("Sí");
    expect(celda(false)).toBe("No");
    expect(celda(-3)).toBe("-3");
  });
  it("montos y decimales van tal cual (el signo menos no se toca)", () => {
    expect(celda(monto(-50))).toBe("-0,50");
    expect(celda(monto(null))).toBe("");
    expect(celda(decimal("123.5"))).toBe("123,5");
  });
});

describe("armarCSV", () => {
  it("BOM, separador ; y renglones de Windows", () => {
    const csv = armarCSV(["A", "B"], [["x", monto(100)], [null, "y;z"]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('A;B\r\nx;1\r\n;"y;z"');
  });
});
