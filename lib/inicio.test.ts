import { describe, expect, it } from "vitest";
import { fechaLarga, horaEnArgentina, nombreDePila, saludo } from "./inicio";

describe("encabezado de Inicio", () => {
  it("saluda según la hora", () => {
    expect(saludo(7)).toBe("Buen día");
    expect(saludo(12)).toBe("Buen día");
    expect(saludo(13)).toBe("Buenas tardes");
    expect(saludo(19)).toBe("Buenas tardes");
    expect(saludo(20)).toBe("Buenas noches");
    expect(saludo(2)).toBe("Buenas noches");
  });

  it("la hora es la de Buenos Aires (UTC-3)", () => {
    expect(horaEnArgentina(new Date("2026-12-09T11:30:00Z"))).toBe(8);
    expect(horaEnArgentina(new Date("2026-12-10T02:30:00Z"))).toBe(23);
  });

  it("usa el nombre de pila", () => {
    expect(nombreDePila("Rodrigo Pérez")).toBe("Rodrigo");
    expect(nombreDePila("  Gabi ")).toBe("Gabi");
    expect(nombreDePila("")).toBe("");
    expect(nombreDePila(null)).toBe("");
  });

  it("fecha larga en castellano", () => {
    expect(fechaLarga("2026-12-09")).toBe("Miércoles 9 de diciembre");
    expect(fechaLarga("2027-01-01")).toBe("Viernes 1 de enero");
  });
});
