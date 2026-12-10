import { describe, expect, it } from "vitest";
import { aCampoArgentina, aIsoArgentina, estadoAviso } from "./avisos";

describe("avisos", () => {
  const ahora = new Date("2026-12-10T15:00:00Z"); // 12:00 en Argentina

  it("estado según fechas y si se terminó antes", () => {
    expect(estadoAviso({ desde: "2026-12-10T14:00:00Z", hasta: "2026-12-11T00:00:00Z", terminado_en: null }, ahora)).toBe("vigente");
    expect(estadoAviso({ desde: "2026-12-11T14:00:00Z", hasta: "2026-12-12T00:00:00Z", terminado_en: null }, ahora)).toBe("programado");
    expect(estadoAviso({ desde: "2026-12-09T14:00:00Z", hasta: "2026-12-10T15:00:00Z", terminado_en: null }, ahora)).toBe("terminado");
    expect(estadoAviso({ desde: "2026-12-10T14:00:00Z", hasta: "2026-12-11T00:00:00Z", terminado_en: "2026-12-10T14:30:00Z" }, ahora)).toBe("terminado");
  });

  it("el campo fecha y hora se lee en hora argentina", () => {
    expect(aIsoArgentina("2026-12-10T22:00")).toBe("2026-12-10T22:00:00-03:00");
    expect(new Date(aIsoArgentina("2026-12-10T22:00")!).toISOString()).toBe("2026-12-11T01:00:00.000Z");
    expect(aCampoArgentina(ahora)).toBe("2026-12-10T12:00");
  });

  it("rechaza lo que no es una fecha y hora real", () => {
    expect(aIsoArgentina("")).toBeNull();
    expect(aIsoArgentina("2026-02-31T10:00")).toBeNull();
    expect(aIsoArgentina("2026-12-10T25:00")).toBeNull();
    expect(aIsoArgentina("10/12/2026 22:00")).toBeNull();
  });
});
