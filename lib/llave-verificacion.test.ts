import { describe, expect, it } from "vitest";
import { personaVerificada } from "./llave-verificacion";

const datos = (banderas: number, largo = 37) => {
  const b = Buffer.alloc(largo);
  b[32] = banderas;
  return b.toString("base64url");
};

describe("personaVerificada", () => {
  it("Face ID, huella o PIN: presente y verificada", () => {
    expect(personaVerificada(datos(0x05))).toBe(true);
    expect(personaVerificada(datos(0x45, 120))).toBe(true); // con más datos atrás (extensiones)
  });
  it("solo tocar la llave (sin verificar a la persona) no alcanza", () => {
    expect(personaVerificada(datos(0x01))).toBe(false);
  });
  it("sin presencia tampoco", () => {
    expect(personaVerificada(datos(0x04))).toBe(false);
  });
  it("datos cortos o vacíos", () => {
    expect(personaVerificada(datos(0x05, 33))).toBe(false);
    expect(personaVerificada("")).toBe(false);
  });
});
