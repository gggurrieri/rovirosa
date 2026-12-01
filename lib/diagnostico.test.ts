import { describe, expect, it } from "vitest";
import { estadoServidor, medir } from "./diagnostico";

describe("diagnóstico de velocidad", () => {
  it("la primera visita de una copia del servidor es arranque en frío; las siguientes no", () => {
    expect(estadoServidor().enFrio).toBe(true);
    expect(estadoServidor().enFrio).toBe(false);
  });
  it("medir devuelve el resultado y cuánto tardó", async () => {
    const { r, m } = await medir("espera", () => new Promise((ok) => setTimeout(() => ok(7), 20)), (x) => `valor ${x}`);
    expect(r).toBe(7);
    expect(m.nombre).toBe("espera");
    expect(m.ms).toBeGreaterThanOrEqual(15);
    expect(m.detalle).toBe("valor 7");
  });
});
