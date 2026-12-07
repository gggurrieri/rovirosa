import { describe, expect, it } from "vitest";
import { MARGEN_VENCIMIENTO_SEG, esCookieDeSesion, estadoSesionCookies, textoDeSesion, vencimientoDeSesion } from "./sesion-cookies";

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (exp: number) => `${b64({ alg: "ES256" })}.${b64({ sub: "u1", exp })}.firma`;
const cookie = (sesion: unknown) => `base64-${b64(sesion)}`;
const AHORA = 1_800_000_000;

describe("cookies de la sesión de Supabase", () => {
  it("reconoce la cookie de sesión y sus partes, no otras", () => {
    expect(esCookieDeSesion("sb-piojo-auth-token")).toBe(true);
    expect(esCookieDeSesion("sb-piojo-auth-token.0")).toBe(true);
    expect(esCookieDeSesion("sb-piojo-auth-token-code-verifier")).toBe(false);
    expect(esCookieDeSesion("trakroad_bloqueo")).toBe(false);
  });

  it("lee el vencimiento de una cookie entera", () => {
    const c = [{ name: "sb-x-auth-token", value: cookie({ access_token: jwt(AHORA + 3600), expires_at: AHORA + 3600 }) }];
    expect(vencimientoDeSesion(c)).toBe(AHORA + 3600);
    expect(estadoSesionCookies(c, AHORA)).toBe("vigente");
  });

  it("une las partes en orden aunque lleguen desordenadas", () => {
    const valor = cookie({ access_token: jwt(AHORA - 10), expires_at: AHORA - 10, relleno: "x".repeat(500) });
    const c = [
      { name: "sb-x-auth-token.1", value: valor.slice(200) },
      { name: "otra", value: "1" },
      { name: "sb-x-auth-token.0", value: valor.slice(0, 200) },
    ];
    expect(textoDeSesion(c)).toBe(valor);
    expect(estadoSesionCookies(c, AHORA)).toBe("vencida");
  });

  it("si falta una parte, no la puede leer: sin sesión", () => {
    const valor = cookie({ expires_at: AHORA + 3600 });
    expect(estadoSesionCookies([{ name: "sb-x-auth-token.1", value: valor }], AHORA)).toBe("sin_sesion");
  });

  it("sin expires_at usa el vencimiento del token", () => {
    const c = [{ name: "sb-x-auth-token", value: cookie({ access_token: jwt(AHORA + 100) }) }];
    expect(vencimientoDeSesion(c)).toBe(AHORA + 100);
  });

  it("a menos del margen (120 s) de vencer ya cuenta como vencida", () => {
    const c = (exp: number) => [{ name: "sb-x-auth-token", value: cookie({ expires_at: exp }) }];
    expect(estadoSesionCookies(c(AHORA + MARGEN_VENCIMIENTO_SEG - 1), AHORA)).toBe("vencida");
    expect(estadoSesionCookies(c(AHORA + MARGEN_VENCIMIENTO_SEG + 1), AHORA)).toBe("vigente");
  });

  it("sin cookie o con basura: sin sesión", () => {
    expect(estadoSesionCookies([], AHORA)).toBe("sin_sesion");
    expect(estadoSesionCookies([{ name: "sb-x-auth-token", value: "base64-@@@" }], AHORA)).toBe("sin_sesion");
    expect(estadoSesionCookies([{ name: "sb-x-auth-token", value: "" }], AHORA)).toBe("sin_sesion");
  });

  it("también lee el formato viejo (JSON sin base64)", () => {
    const c = [{ name: "sb-x-auth-token", value: encodeURIComponent(JSON.stringify({ expires_at: AHORA + 500 })) }];
    expect(estadoSesionCookies(c, AHORA)).toBe("vigente");
  });
});

describe("margen frente a Supabase", () => {
  it("es mayor que el margen con que @supabase/auth-js renueva (hoy 90 s)", async () => {
    const { createRequire } = await import("node:module");
    const { EXPIRY_MARGIN_MS } = createRequire(import.meta.url)("@supabase/auth-js/dist/main/lib/constants.js");
    expect(typeof EXPIRY_MARGIN_MS).toBe("number");
    expect(MARGEN_VENCIMIENTO_SEG * 1000).toBeGreaterThan(EXPIRY_MARGIN_MS);
  });
});
