import { describe, expect, it } from "vitest";
import { esRutaDe, leerNovedades, novedadDeRuta } from "./novedades";

describe("leerNovedades", () => {
  it("deja solo funciones con sección propia", () => {
    expect(leerNovedades(["gastos", "asistente_beta", "fotos", "mantenimiento", 3, "inventada"])).toEqual(["gastos", "mantenimiento"]);
  });
  it("algo que no es una lista no marca nada", () => {
    expect(leerNovedades(null)).toEqual([]);
    expect(leerNovedades({ gastos: true })).toEqual([]);
  });
});

describe("esRutaDe", () => {
  it("la sección y lo de adentro cuentan", () => {
    expect(esRutaDe("mantenimiento", "/mantenimiento")).toBe(true);
    expect(esRutaDe("mantenimiento", "/mantenimiento/abc/plan")).toBe(true);
  });
  it("un prefijo parecido no cuenta", () => {
    expect(esRutaDe("gastos", "/gastosviejos")).toBe(false);
    expect(esRutaDe("notificaciones", "/mas")).toBe(false);
  });
  it("una función sin sección nunca coincide", () => {
    expect(esRutaDe("fotos", "/viajes")).toBe(false);
  });
});

describe("novedadDeRuta", () => {
  it("encuentra la novedad de la pantalla en la que se entró", () => {
    expect(novedadDeRuta(["gastos", "notificaciones"], "/mas/notificaciones")).toBe("notificaciones");
    expect(novedadDeRuta(["gastos"], "/viajes")).toBeUndefined();
  });
});
