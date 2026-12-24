import { describe, expect, it } from "vitest";
import { destinoSinPermiso, mensajeRecuperacion, nuevaClave, vieneDelLinkDeRecuperacion } from "./recuperar";

const AHORA = 1_800_000_000;

describe("vieneDelLinkDeRecuperacion", () => {
  it("vale si abrió el link hace menos de 15 minutos", () => {
    expect(vieneDelLinkDeRecuperacion({ amr: [{ method: "recovery", timestamp: AHORA - 60 }] }, AHORA)).toBe(true);
    expect(vieneDelLinkDeRecuperacion({ amr: [{ method: "otp", timestamp: AHORA - 14 * 60 }] }, AHORA)).toBe(true);
  });

  it("vencido a los 15 minutos", () => {
    expect(vieneDelLinkDeRecuperacion({ amr: [{ method: "recovery", timestamp: AHORA - 16 * 60 }] }, AHORA)).toBe(false);
  });

  it("una sesión con contraseña o Face ID no alcanza (celular prestado)", () => {
    expect(vieneDelLinkDeRecuperacion({ amr: [{ method: "password", timestamp: AHORA }] }, AHORA)).toBe(false);
    expect(vieneDelLinkDeRecuperacion({ amr: [{ method: "passkey", timestamp: AHORA }] }, AHORA)).toBe(false);
    expect(vieneDelLinkDeRecuperacion(null, AHORA)).toBe(false);
    expect(vieneDelLinkDeRecuperacion({ amr: "recovery" }, AHORA)).toBe(false);
  });
});

describe("nuevaClave", () => {
  it("pide 10 caracteres y que coincidan", () => {
    expect(nuevaClave.safeParse({ password: "corta", repetir: "corta" }).error?.issues[0].message).toContain("10 caracteres");
    expect(nuevaClave.safeParse({ password: "camion202", repetir: "camion202" }).success).toBe(false);
    expect(nuevaClave.safeParse({ password: "camion2026", repetir: "camion2027" }).error?.issues[0].message).toContain("no coinciden");
    expect(nuevaClave.safeParse({ password: "camion2026", repetir: "camion2026" }).success).toBe(true);
  });
});

describe("destinoSinPermiso y largo", () => {
  it("distingue link vencido por tiempo de sesión sin link", () => {
    expect(destinoSinPermiso({ amr: [{ method: "recovery", timestamp: 1 }] })).toBe("/recuperar?vencido=tiempo");
    expect(destinoSinPermiso({ amr: [{ method: "password", timestamp: 1 }] })).toBe("/recuperar?vencido=link");
    expect(destinoSinPermiso(null)).toBe("/recuperar?vencido=link");
  });
  it("corta a 72 bytes (las ñ y tildes ocupan 2)", () => {
    expect(nuevaClave.safeParse({ password: "a".repeat(72), repetir: "a".repeat(72) }).success).toBe(true);
    expect(nuevaClave.safeParse({ password: "ñ".repeat(37), repetir: "ñ".repeat(37) }).success).toBe(false);
  });
});

describe("mensajeRecuperacion", () => {
  it("traduce los errores conocidos y tiene uno genérico", () => {
    expect(mensajeRecuperacion("same_password")).toContain("contraseña actual");
    expect(mensajeRecuperacion("over_email_send_rate_limit")).toContain("Esperá unos minutos");
    expect(mensajeRecuperacion("cualquiera")).toContain("probá de nuevo");
  });
});
