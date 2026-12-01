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

import { subSinVerificar } from "./datos";
describe("subSinVerificar", () => {
  const token = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.y`;
  it("saca el id de usuario del token (sin verificar: solo adelanta la consulta)", () => {
    expect(subSinVerificar(token({ sub: "aaaaaaaa-0000-4000-8000-000000000001" }))).toBe("aaaaaaaa-0000-4000-8000-000000000001");
  });
  it("con basura o sin token, nada", () => {
    expect(subSinVerificar(undefined)).toBeUndefined();
    expect(subSinVerificar("no.es.token")).toBeUndefined();
    expect(subSinVerificar(token({ sub: "'; drop table" }))).toBeUndefined();
  });
});
