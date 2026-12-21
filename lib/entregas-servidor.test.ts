import { describe, expect, it } from "vitest";
import { registrarEntrega } from "./entregas-servidor";
import { MENSAJE_PATENTE } from "./identificacion-auto";

// PNG en blanco de 600 × 240, como sale del recuadro de firma (el mismo de constancias.test.ts)
const FIRMA_LARGA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII=";

const base = { items: ["i1", "i2"], nombre: "Juan Pérez", dni: "30123456", observaciones: "", firma: FIRMA_LARGA };
const constancia = { numero: 7, token: "t".repeat(40), estado_viaje: "en_viaje" };

function rpcQueAnota(llamadas: string[], error: { message: string } | null = null) {
  return (fn: string) => {
    llamadas.push(fn);
    return Promise.resolve({ data: error ? null : constancia, error });
  };
}

describe("registrarEntrega con patente o chasis (entrega 1b)", () => {
  it("primero completa la patente o el chasis y después registra la constancia", async () => {
    const llamadas: string[] = [];
    const r = await registrarEntrega(rpcQueAnota(llamadas), "registrar_constancia", {}, { ...base, identificaciones: { i2: { dominio: "", chasis: "8ajba3cd5k1234567" } } }, async (id) => {
      llamadas.push(`identificar ${id.item} ${id.chasis}`);
      return { aviso: "Ojo: repetido" };
    });
    expect(llamadas).toEqual(["identificar i2 8AJBA3CD5K1234567", "registrar_constancia"]);
    expect(r).toEqual({ ok: true, numero: 7, token: constancia.token, viajeEntregado: false, avisos: ["Ojo: repetido"] });
  });

  it("si no se pudo cargar el chasis, no registra la constancia", async () => {
    const llamadas: string[] = [];
    const r = await registrarEntrega(rpcQueAnota(llamadas), "registrar_constancia", {}, { ...base, identificaciones: { i1: { dominio: "AB123CD", chasis: "" } } }, async () => ({ error: "Ese auto ya se entregó" }));
    expect(r).toEqual({ ok: false, error: "Ese auto ya se entregó" });
    expect(llamadas).toEqual([]);
  });

  it("una patente mal escrita frena antes de llamar a la base", async () => {
    const llamadas: string[] = [];
    const r = await registrarEntrega(rpcQueAnota(llamadas), "registrar_constancia", {}, { ...base, identificaciones: { i1: { dominio: "AB1", chasis: "" } } }, async () => {
      llamadas.push("identificar");
      return { aviso: null };
    });
    expect(r).toEqual({ ok: false, error: MENSAJE_PATENTE });
    expect(llamadas).toEqual([]);
  });

  it("no carga datos de autos que no se eligieron, ni campos vacíos", async () => {
    const llamadas: string[] = [];
    await registrarEntrega(rpcQueAnota(llamadas), "registrar_constancia", {}, { ...base, items: ["i1"], identificaciones: { i1: { dominio: "", chasis: "" }, i9: { dominio: "AB123CD", chasis: "" } } }, async (id) => {
      llamadas.push(`identificar ${id.item}`);
      return { aviso: null };
    });
    expect(llamadas).toEqual(["registrar_constancia"]);
  });

  it("si la base rechaza la constancia (por ejemplo, falta el chasis), devuelve su mensaje", async () => {
    const llamadas: string[] = [];
    const r = await registrarEntrega(rpcQueAnota(llamadas, { message: "Cargá la patente o el N.º de chasis de Porsche 911 antes de registrar la entrega" }), "registrar_constancia", {}, base);
    expect(r.ok).toBe(false);
    expect(llamadas).toEqual(["registrar_constancia"]);
  });
});
