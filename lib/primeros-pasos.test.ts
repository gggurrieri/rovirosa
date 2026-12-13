import { describe, expect, it } from "vitest";
import { CLAVES_PASO, leerPrimerosPasos, PASOS, siguientePaso } from "./primeros-pasos";

describe("primeros pasos", () => {
  it("cada paso tiene título corto, detalle de una línea y un link interno", () => {
    for (const clave of CLAVES_PASO) {
      const p = PASOS[clave];
      expect(p.titulo.split(" ").length, clave).toBeLessThanOrEqual(6);
      expect(p.detalle.length, clave).toBeLessThanOrEqual(60);
      expect(p.href.startsWith("/"), clave).toBe(true);
    }
  });

  it("cuenta lo hecho y respeta el orden de la base", () => {
    const pp = leerPrimerosPasos({
      rol: "dueno",
      oculto: false,
      pasos: [
        { clave: "llave", hecho: true },
        { clave: "avisos", hecho: false },
        { clave: "mover_viaje", hecho: false },
        { clave: "recordatorio", hecho: true },
      ],
    });
    expect(pp).not.toBeNull();
    expect(pp!.pasos.map((p) => p.clave)).toEqual(["llave", "avisos", "mover_viaje", "recordatorio"]);
    expect([pp!.hechos, pp!.total, pp!.completo]).toEqual([2, 4, false]);
    expect(siguientePaso(pp!)?.clave).toBe("avisos");
    expect(pp!.pasos[0].titulo).toBe("Activá Face ID");
  });

  it("completo: todos hechos y ninguno sigue", () => {
    const pp = leerPrimerosPasos({ oculto: false, pasos: [{ clave: "viaje", hecho: true }, { clave: "cobro", hecho: true }] });
    expect(pp?.completo).toBe(true);
    expect(siguientePaso(pp!)).toBeNull();
  });

  it("sin tarjeta: null de la base, oculta, sin pasos o respuesta rara", () => {
    expect(leerPrimerosPasos(null)).toBeNull();
    expect(leerPrimerosPasos({ oculto: true, pasos: [{ clave: "viaje", hecho: false }] })).toBeNull();
    expect(leerPrimerosPasos({ oculto: false, pasos: [] })).toBeNull();
    expect(leerPrimerosPasos({ oculto: "no", pasos: [] })).toBeNull();
    expect(leerPrimerosPasos("x")).toBeNull();
  });

  it("un paso que la app no conoce se saltea sin romper", () => {
    const pp = leerPrimerosPasos({ oculto: false, pasos: [{ clave: "nuevo_paso", hecho: false }, { clave: "viaje", hecho: false }] });
    expect(pp?.pasos.map((p) => p.clave)).toEqual(["viaje"]);
    expect(pp?.total).toBe(1);
  });
});
