import { describe, expect, it } from "vitest";
import { armarPropuesta, candidatosPorLugar, puedeDeshacer, puedeProponer, type ViajeCandidato } from "./propuestas";

const viaje = (o: Partial<ViajeCandidato> = {}): ViajeCandidato => ({
  id: "v1", numero: 12, fecha_salida: "2026-12-23", origen: "Pilar", destino: "Mendoza", estado: "programado", ...o,
});

describe("qué se propone desde el chat", () => {
  it("solo en retiro y en viaje, desde los estados que lo permiten", () => {
    expect(puedeProponer("programado", "en_viaje")).toBe(true);
    expect(puedeProponer("reprogramado", "en_retiro")).toBe(true);
    expect(puedeProponer("en_retiro", "en_viaje")).toBe(true);
    expect(puedeProponer("en_viaje", "en_retiro")).toBe(false);
    expect(puedeProponer("cerrado", "en_viaje")).toBe(false);
    expect(puedeProponer("cancelado", "en_retiro")).toBe(false);
    expect(puedeProponer("en_viaje", "entregado")).toBe(false);
  });

  it("reprogramado → en retiro no tiene vuelta (la base no la permite)", () => {
    expect(puedeDeshacer("reprogramado", "en_retiro")).toBe(false);
    expect(puedeDeshacer("reprogramado", "en_viaje")).toBe(true);
    expect(puedeDeshacer("programado", "en_retiro")).toBe(true);
  });
});

describe("elegir el viaje sin código", () => {
  const viajes = [
    viaje({ id: "a", numero: 1, destino: "Córdoba" }),
    viaje({ id: "b", numero: 2, origen: "Córdoba", destino: "Pilar" }),
    viaje({ id: "c", numero: 3, destino: "Córdoba", estado: "cerrado" }),
    viaje({ id: "d", numero: 4, destino: "Mendoza", estado: "en_viaje" }),
  ];
  it("primero por destino, sin acentos ni mayúsculas, y solo los vivos", () => {
    expect(candidatosPorLugar(viajes, "cordoba").map((v) => v.id)).toEqual(["a"]);
  });
  it("si no hay destino, por origen; textos de menos de 3 letras no buscan", () => {
    expect(candidatosPorLugar(viajes, "pilar").map((v) => v.id)).toEqual(["b"]);
    expect(candidatosPorLugar(viajes, "co")).toEqual([]);
  });
});

describe("la respuesta armada por código", () => {
  it("un viaje y un cambio válido: propuesta con todo lo que muestra la tarjeta", () => {
    const r = armarPropuesta([viaje()], "en_viaje", "V-0012");
    expect(r.propuesta).toEqual({ viaje_id: "v1", codigo: "V-0012", ruta: "Pilar → Mendoza", salida: "23/12/2026", desde: "programado", hacia: "en_viaje", deshacible: true });
    expect(r.resumen[0]).toBe("¿Paso el V-0012 a En viaje?");
    expect(r.datos.aclaracion).toMatch(/Todavía no cambió nada/);
  });
  it("entregado nunca se propone: lleva al viaje", () => {
    const r = armarPropuesta([viaje({ estado: "en_viaje" })], "entregado", "V-0012");
    expect(r.propuesta).toBeUndefined();
    expect(r.enlace.href).toBe("/viajes/v1");
    expect(r.resumen[0]).toMatch(/desde el viaje/);
  });
  it("ya está, o no se puede: lo dice sin propuesta", () => {
    expect(armarPropuesta([viaje({ estado: "en_viaje" })], "en_viaje", "x").resumen[0]).toBe("El V-0012 ya está En viaje.");
    const cerrado = armarPropuesta([viaje({ estado: "cerrado" })], "en_viaje", "x");
    expect(cerrado.propuesta).toBeUndefined();
    expect(cerrado.resumen[0]).toMatch(/Cerrado: no se puede/);
  });
  it("ninguno o varios: pide el código, sin propuesta", () => {
    expect(armarPropuesta([], "en_viaje", "Salta").propuesta).toBeUndefined();
    const varios = armarPropuesta([viaje({ id: "a", numero: 1 }), viaje({ id: "b", numero: 2 })], "en_viaje", "Mendoza");
    expect(varios.propuesta).toBeUndefined();
    expect(varios.resumen[0]).toBe("Hay 2 viajes «Mendoza». ¿Cuál pasa a En viaje?");
    expect(varios.resumen).toContain("V-0001: Pilar → Mendoza, sale el 23/12/2026 (Programado)");
  });
});
