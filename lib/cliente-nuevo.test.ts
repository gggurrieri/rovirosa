import { describe, expect, it } from "vitest";
import { celularNuevo, mismoNombre } from "./cliente-nuevo";

describe("celular de un cliente nuevo", () => {
  it.each([
    ["1164552139", "5491164552139", "11 6455-2139"],
    ["11 6455-2139", "5491164552139", "11 6455-2139"],
    ["011 15 6455-2139", "5491164552139", "11 6455-2139"],
    ["11 15 6455 2139", "5491164552139", "11 6455-2139"],
    ["+54 9 11 6455-2139", "5491164552139", "11 6455-2139"],
    ["+54 11 6455-2139", "5491164552139", "11 6455-2139"],
    ["5491164552139", "5491164552139", "11 6455-2139"],
    ["351 555-1234", "5493515551234", "351 555-1234"],
    ["0351 15 555-1234", "5493515551234", "351 555-1234"],
    ["2254 15 41-2233", "5492254412233", "225 441-2233"],
  ])("%s → %s", (texto, numero, vista) => {
    expect(celularNuevo(texto)).toEqual({ numero, vista });
  });

  it("de otro país, con +", () => {
    expect(celularNuevo("+598 99 123 456")).toEqual({ numero: "59899123456", vista: "+59899123456" });
  });

  it("sin característica: pide el número completo", () => {
    expect(celularNuevo("15 6455-2139")).toEqual({ error: "sinCaracteristica" });
    expect(celularNuevo("6455-2139")).toEqual({ error: "sinCaracteristica" });
  });

  it("números que no son celulares argentinos", () => {
    for (const t of ["", "abc", "123", "1264552139", "99999999999999999", "598 99 123 456"]) expect(celularNuevo(t)).toEqual({ error: "invalido" });
  });
});

describe("mismo nombre", () => {
  const clientes = [
    { id: "1", nombre: "Juan Pérez (Pilar)" },
    { id: "2", nombre: "Concesionaria Norte" },
  ];
  it("sin tildes, mayúsculas ni aclaración", () => {
    expect(mismoNombre("juan perez", clientes)?.id).toBe("1");
    expect(mismoNombre("  CONCESIONARIA   norte ", clientes)?.id).toBe("2");
  });
  it("otro nombre o vacío: nada", () => {
    expect(mismoNombre("Tiberio", clientes)).toBeUndefined();
    expect(mismoNombre("", clientes)).toBeUndefined();
  });
});
