import { describe, expect, it } from "vitest";
import { normalizar, responder, SUGERENCIAS } from "./asistente-prototipo";

describe("prototipo del asistente", () => {
  it("normaliza tildes, mayúsculas y signos", () => {
    expect(normalizar("¿Quién me PAGÓ esta semana?")).toBe("quien me pago esta semana");
  });

  it.each([
    ["¿Quién me debe más?", "deuda"],
    ["cuanto me falta cobrar", "deuda"],
    ["¿Qué viajes salen mañana?", "viajes"],
    ["está libre la amarok?", "viajes"],
    ["¿Quién me pagó esta semana?", "cobros"],
    ["cuánto gasté de gasoil en noviembre", "combustible"],
    ["cuando le toca el service al mosquito 2", "mantenimiento"],
    ["¿cuánto gané en noviembre?", "ganancia"],
    ["cuánto me debe Pérez", "ambiguo"],
    ["cuanto me debe perez autos", "perezAutos"],
    ["¿Cuánto me debe Pérez Hnos.?", "perezHnos"],
    ["¿va a llover mañana? el clima", "fueraDeTema"],
    ["hola", "noSe"],
    ["   ", "noSe"],
  ])("«%s» → %s", (pregunta, clave) => {
    expect(responder(pregunta).clave).toBe(clave);
  });

  it("las sugerencias y las opciones de cada respuesta tienen respuesta propia", () => {
    for (const s of SUGERENCIAS) expect(responder(s).clave).not.toBe("noSe");
    for (const op of responder("perez").opciones ?? []) expect(["perezAutos", "perezHnos"]).toContain(responder(op).clave);
  });

  it("los montos vienen con formato argentino", () => {
    expect(responder("perez autos").resumen[0]).toContain("$ 1.850.000");
  });
});
