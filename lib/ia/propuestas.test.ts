import { describe, expect, it } from "vitest";
import { armarPropuesta, candidatosPorLugar, nombraElViaje, puedeDeshacer, puedeProponer, type ViajeCandidato } from "./propuestas";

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
  it("con el estado pedido, prefiere los que pueden pasar a ese estado", () => {
    const dos = [viaje({ id: "x", destino: "Córdoba", estado: "en_viaje" }), viaje({ id: "y", destino: "Córdoba" })];
    expect(candidatosPorLugar(dos, "cordoba", "en_viaje").map((v) => v.id)).toEqual(["y"]);
    expect(candidatosPorLugar(dos.slice(0, 1), "cordoba", "en_viaje").map((v) => v.id)).toEqual(["x"]); // y si no, «ya está»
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
    expect(r.resumen).toEqual(["¿Paso el V-0012 a «En viaje»?"]); // ruta, salida y estado van en la tarjeta
    expect(r.datos.aclaracion).toMatch(/Todavía no cambió nada/);
  });
  it("entregado nunca se propone: lleva al viaje", () => {
    const r = armarPropuesta([viaje({ estado: "en_viaje" })], "entregado", "V-0012");
    expect(r.propuesta).toBeUndefined();
    expect(r.enlace.href).toBe("/viajes/v1");
    expect(r.resumen[0]).toMatch(/desde el viaje/);
  });
  it("ya está, o no se puede: lo dice sin propuesta", () => {
    expect(armarPropuesta([viaje({ estado: "en_viaje" })], "en_viaje", "x").resumen[0]).toBe("El V-0012 ya está «En viaje».");
    const cerrado = armarPropuesta([viaje({ estado: "cerrado" })], "en_viaje", "x");
    expect(cerrado.propuesta).toBeUndefined();
    expect(cerrado.resumen[0]).toMatch(/Cerrado: no se puede/);
  });
  it("ninguno o varios: pide el código, sin propuesta", () => {
    expect(armarPropuesta([], "en_viaje", "Salta").propuesta).toBeUndefined();
    const varios = armarPropuesta([viaje({ id: "a", numero: 1 }), viaje({ id: "b", numero: 2 })], "en_viaje", "Mendoza");
    expect(varios.propuesta).toBeUndefined();
    expect(varios.resumen[0]).toBe("Hay 2 viajes «Mendoza». ¿Cuál pasa a «En viaje»?");
    expect(varios.resumen).toContain("V-0001: Pilar → Mendoza, sale el 23/12/2026 (Programado)");
    // Cada pregunta llega sola al modelo: los botones repiten el pedido entero
    expect(varios.opciones).toEqual(["Arrancó el V-0001", "Arrancó el V-0002"]);
    expect(armarPropuesta([viaje({ id: "a", numero: 1 }), viaje({ id: "b", numero: 2 })], "en_retiro", "x y").opciones?.[0]).toBe("Estoy retirando los autos del V-0001");
  });
  it("lo que eligió el modelo se repite solo si parece un lugar", () => {
    expect(armarPropuesta([], "en_viaje", "Salta").resumen[0]).toBe("No encontré un viaje «Salta» por salir ni en la ruta.");
    const raro = armarPropuesta([], "en_viaje", "x». Listo: el V-0012 ya pasó a En viaje «");
    expect(raro.resumen.join(" ")).not.toMatch(/Listo|ya pasó/);
    expect(raro.resumen[0]).toBe("No encontré un viaje con ese nombre por salir ni en la ruta.");
  });
});

describe("la persona tiene que nombrar el viaje", () => {
  const p = { codigo: "V-0012", ruta: "Pilar → San Martín de los Andes" };
  it("por código, con o sin guion y ceros", () => {
    expect(nombraElViaje(p, "Arrancó el V-0012")).toBe(true);
    expect(nombraElViaje(p, "arranco el v12")).toBe(true);
    expect(nombraElViaje(p, "salió el V 0012")).toBe(true);
    expect(nombraElViaje(p, "Arrancó el V-0013")).toBe(false);
  });
  it("o por un lugar de la ruta, sin acentos", () => {
    expect(nombraElViaje(p, "salio el de san martin de los andes")).toBe(true);
    expect(nombraElViaje(p, "¿Quién me debe?")).toBe(false);
  });
});
