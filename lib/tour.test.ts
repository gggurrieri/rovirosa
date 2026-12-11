import { describe, expect, it } from "vitest";
import { claveTour, pasosNuevos, pasosVistos, textoPaso, TOURS, ubicarTarjeta } from "./tour";

describe("tour", () => {
  it("cada pantalla tiene de 3 a 5 pasos, con títulos cortos y textos de una o dos líneas", () => {
    for (const [id, pasos] of Object.entries(TOURS)) {
      expect(pasos.length, id).toBeGreaterThanOrEqual(3);
      expect(pasos.length, id).toBeLessThanOrEqual(5);
      for (const p of pasos) {
        expect(p.titulo.split(" ").length, p.titulo).toBeLessThanOrEqual(5);
        expect(textoPaso(p, true).length, p.titulo).toBeLessThanOrEqual(160);
        expect(p.selector).not.toBe("");
      }
    }
  });

  it("los títulos no se repiten dentro de una pantalla", () => {
    for (const pasos of Object.values(TOURS)) {
      const titulos = pasos.map((p) => p.titulo);
      expect(new Set(titulos).size).toBe(titulos.length);
    }
  });

  it("guarda lo visto por pantalla y por dispositivo", () => {
    expect(claveTour("viajes", true)).toBe("trakroad.tour.viajes.computadora");
    expect(claveTour("viajes", false)).toBe("trakroad.tour.viajes.celular");
  });

  it("la frase extra va solo si su parte está en pantalla", () => {
    const paso = TOURS.cobros[1];
    expect(textoPaso(paso, false)).toBe("Primero los vencidos.");
    expect(textoPaso(paso, true)).toContain("Recordar");
    expect(textoPaso(TOURS.inicio[0], true)).toBe(TOURS.inicio[0].texto);
  });

  describe("ubicarTarjeta", () => {
    const tarjeta = { ancho: 340, alto: 180 };
    const pantalla = { ancho: 1280, alto: 900 };
    it("debajo de lo señalado si entra", () => {
      expect(ubicarTarjeta({ top: 100, bottom: 200, left: 300 }, tarjeta, pantalla)).toEqual({ top: 212, left: 300 });
    });
    it("arriba si abajo no entra", () => {
      expect(ubicarTarjeta({ top: 600, bottom: 800, left: 300 }, tarjeta, pantalla)).toEqual({ top: 408, left: 300 });
    });
    it("pegada abajo si no entra ni arriba ni abajo (algo alto)", () => {
      expect(ubicarTarjeta({ top: 50, bottom: 850, left: 300 }, tarjeta, pantalla)).toEqual({ top: 708, left: 300 });
    });
    it("no se sale por los costados", () => {
      expect(ubicarTarjeta({ top: 100, bottom: 200, left: 1200 }, tarjeta, pantalla).left).toBe(1280 - 340 - 12);
      expect(ubicarTarjeta({ top: 100, bottom: 200, left: -20 }, tarjeta, pantalla).left).toBe(12);
    });
    it("en un celular angosto, la tarjeta usa el ancho con margen", () => {
      expect(ubicarTarjeta({ top: 100, bottom: 200, left: 16 }, { ancho: 351, alto: 180 }, { ancho: 375, alto: 667 }).left).toBe(12);
    });
  });
});

describe("pasos ya vistos", () => {
  it("lee la lista guardada y trata lo viejo como todo visto", () => {
    expect(pasosVistos(null)).toEqual(new Set());
    expect(pasosVistos('["Tus viajes"]')).toEqual(new Set(["Tus viajes"]));
    expect(pasosVistos("2026-12-11T10:00:00.000Z")).toBe("todos");
    expect(pasosVistos("{}")).toBe("todos");
  });
  it("ofrece solo lo nuevo en pantalla", () => {
    const enPantalla = [{ titulo: "Cargá un viaje" }, { titulo: "Tus viajes" }];
    expect(pasosNuevos(enPantalla, new Set(["Cargá un viaje"]))).toEqual([{ titulo: "Tus viajes" }]);
    expect(pasosNuevos(enPantalla, "todos")).toEqual([]);
    expect(pasosNuevos(enPantalla, new Set())).toHaveLength(2);
  });
  it("la clave separa a cada persona", () => {
    expect(claveTour("cobros", false, "u1")).toBe("trakroad.tour.cobros.celular.u1");
  });
});
