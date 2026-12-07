import { describe, expect, it } from "vitest";
import { mismoOrigen, armarCookieBloqueo, autenticacionReciente, debeBloquear, destinoSeguro, estadoBloqueoServidor, leerCookieBloqueo, minutosBloqueo, scriptBloqueo, segundosDesdeAutenticacion, debeOfrecerLlave, mensajeErrorLlave, nombreDesbloqueo, nombreEquipo, sistemaDe } from "./bloqueo";

const MIN = 60_000;

describe("debeBloquear", () => {
  it("bloquea pasado el tiempo, no justo en el límite", () => {
    expect(debeBloquear(0, 5 * MIN, 5)).toBe(false);
    expect(debeBloquear(0, 5 * MIN + 1, 5)).toBe(true);
  });
  it("0 minutos = nunca; sin registro de uso, no bloquea", () => {
    expect(debeBloquear(0, 999 * MIN, 0)).toBe(false);
    expect(debeBloquear(null, 999 * MIN, 5)).toBe(false);
    expect(debeBloquear(Number.NaN, 999 * MIN, 5)).toBe(false);
  });
});

describe("minutosBloqueo", () => {
  it("toma el valor del rol", () => {
    expect(minutosBloqueo("dueno", { dueno: 5, administrativo: 30 })).toBe(5);
    expect(minutosBloqueo("administrativo", { dueno: 5, administrativo: 30 })).toBe(30);
    expect(minutosBloqueo("chofer", { dueno: 5, administrativo: 30 })).toBe(5);
  });
});

describe("debeOfrecerLlave", () => {
  it("se ofrece si nunca dijo que no, y otra vez a los 30 días", () => {
    expect(debeOfrecerLlave(null, 0)).toBe(true);
    expect(debeOfrecerLlave(0, 29 * 86_400_000)).toBe(false);
    expect(debeOfrecerLlave(0, 31 * 86_400_000)).toBe(true);
  });
});

describe("equipos", () => {
  const ua = {
    iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
    android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile",
    mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15",
    windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131",
  };
  it("reconoce el sistema y nombra el desbloqueo como lo conoce el usuario", () => {
    expect(nombreDesbloqueo(sistemaDe(ua.iphone))).toBe("Face ID");
    expect(nombreDesbloqueo(sistemaDe(ua.android))).toBe("huella");
    expect(nombreDesbloqueo(sistemaDe(ua.mac))).toBe("Touch ID");
    expect(nombreDesbloqueo(sistemaDe(ua.windows))).toBe("Windows Hello");
    expect(nombreDesbloqueo(sistemaDe("curl/8"))).toBe("llave de acceso");
    expect(nombreEquipo(sistemaDe(ua.iphone))).toBe("iPhone");
  });
});

describe("mensajeErrorLlave", () => {
  it("si el usuario canceló, no muestra nada", () => {
    expect(mensajeErrorLlave({ name: "NotAllowedError" })).toBeNull();
    expect(mensajeErrorLlave({ code: "ERROR_CEREMONY_ABORTED" })).toBeNull();
    expect(mensajeErrorLlave(null)).toBeNull();
  });
  it("explica en español los casos comunes", () => {
    expect(mensajeErrorLlave({ name: "InvalidStateError" })).toMatch(/ya tiene una llave/);
    expect(mensajeErrorLlave({ code: "webauthn_challenge_expired" })).toMatch(/Tardó demasiado/);
    expect(mensajeErrorLlave({ code: "webauthn_verification_failed" })).toMatch(/No reconocimos la llave/);
    expect(mensajeErrorLlave({ message: "Browser does not support WebAuthn" })).toMatch(/no permite/);
    expect(mensajeErrorLlave({ message: "algo raro" })).toMatch(/Probá de nuevo/);
  });
});

describe("scriptBloqueo", () => {
  const U = "aaaaaaaa-0000-4000-8000-000000000001";
  // Corre el script con un localStorage y un <html> de mentira.
  const correr = (minutos: number, datos: Record<string, string>, ahora: number) => {
    const dataset: Record<string, string> = {};
    const fn = new Function("localStorage", "document", "Date", scriptBloqueo(U, minutos));
    fn({ getItem: (k: string) => datos[k] ?? null }, { documentElement: { dataset } }, { now: () => ahora });
    return dataset.bloqueado === "1";
  };
  const conLlave = (uso: number) => ({ [`trakroad_llave:${U}`]: "x", [`trakroad_uso:${U}`]: String(uso) });

  it("oculta la página si pasó el tiempo y el equipo tiene llave", () => {
    const t = 1_700_000_000_000;
    expect(correr(5, conLlave(t), t + 6 * MIN)).toBe(true);
    expect(correr(5, conLlave(t), t + 4 * MIN)).toBe(false);
  });
  it("sin llave en el equipo, o con 0 minutos, no bloquea", () => {
    expect(correr(5, { [`trakroad_uso:${U}`]: "1" }, 60 * MIN)).toBe(false);
    expect(correr(0, conLlave(1), 60 * MIN)).toBe(false);
  });
  it("solo acepta un UUID como id: no se puede inyectar código", () => {
    expect(scriptBloqueo('x");alert(1);("', 5)).toBe("");
    expect(scriptBloqueo(U, 5)).toContain(`"${U}"`);
  });
});

describe("bloqueo en el servidor", () => {
  const U = "aaaaaaaa-0000-4000-8000-000000000001";
  it("lee y arma la cookie; rechaza valores raros", () => {
    const c = { uid: U, minutos: 5, ts: 1_700_000_000_000 };
    expect(leerCookieBloqueo(armarCookieBloqueo(c))).toEqual(c);
    expect(leerCookieBloqueo("x.5.1")).toBeNull();
    expect(leerCookieBloqueo(undefined)).toBeNull();
    expect(leerCookieBloqueo(`${U}.5.abc`)).toBeNull();
  });
  it("bloquea pasado el tiempo, solo para el mismo usuario y con minutos", () => {
    const c = { uid: U, minutos: 5, ts: 0 };
    expect(estadoBloqueoServidor(c, U, 4 * MIN)).toBe("libre");
    expect(estadoBloqueoServidor(c, U, 6 * MIN)).toBe("bloqueado");
    expect(estadoBloqueoServidor(c, "otro", 6 * MIN)).toBe("sin_bloqueo");
    expect(estadoBloqueoServidor({ ...c, minutos: 0 }, U, 60 * MIN)).toBe("sin_bloqueo");
    expect(estadoBloqueoServidor(null, U, 60 * MIN)).toBe("sin_bloqueo");
  });
  it("sabe hace cuánto se identificó (amr del token)", () => {
    const claims = { amr: [{ method: "password", timestamp: 1000 }, { method: "passkey", timestamp: 1500 }] };
    expect(segundosDesdeAutenticacion(claims, 1600)).toBe(100);
    expect(autenticacionReciente(claims, 1600, 120)).toBe(true);
    expect(autenticacionReciente(claims, 2000, 120)).toBe(false);
    expect(segundosDesdeAutenticacion({}, 1600)).toBeNull();
    // Un link de invitación o recuperación no cuenta como identificarse
    expect(segundosDesdeAutenticacion({ amr: [{ method: "recovery", timestamp: 1590 }] }, 1600)).toBeNull();
    expect(autenticacionReciente(null, 1600, 120)).toBe(false);
  });
  it("después de desbloquear vuelve solo a rutas propias", () => {
    expect(destinoSeguro("/viajes?q=1")).toBe("/viajes?q=1");
    expect(destinoSeguro("https://malo.com")).toBe("/");
    expect(destinoSeguro("//malo.com")).toBe("/");
    expect(destinoSeguro("/\\malo.com")).toBe("/");
    expect(destinoSeguro("/desbloquear")).toBe("/");
    expect(destinoSeguro(null)).toBe("/");
    // El navegador borra tabulaciones y saltos: "/\t/malo.com" sería "//malo.com"
    expect(destinoSeguro("/\t/malo.com")).toBe("/");
    expect(destinoSeguro("/\n/malo.com")).toBe("/");
    expect(destinoSeguro("/\t\\malo.com")).toBe("/");
    expect(destinoSeguro("/cobros?x=1#y")).toBe("/cobros?x=1");
  });
});

describe("mismoOrigen", () => {
  it("acepta la propia app y rechaza otros sitios", () => {
    expect(mismoOrigen("https://trakroad.netlify.app", "trakroad.netlify.app")).toBe(true);
    expect(mismoOrigen("https://malo.com", "trakroad.netlify.app")).toBe(false);
    expect(mismoOrigen(null, "trakroad.netlify.app")).toBe(true);
    expect(mismoOrigen("basura", "trakroad.netlify.app")).toBe(false);
  });
});

describe("mensajeErrorLlave: problemas pasajeros", () => {
  it("una caída de Supabase o sin señal no culpa a la llave", () => {
    expect(mensajeErrorLlave({ code: "error_temporal" })).toBe("No se pudo conectar. Revisá la señal y probá de nuevo.");
    expect(mensajeErrorLlave({ name: "AuthRetryableFetchError", message: "Failed to fetch" })).toBe("No se pudo conectar. Revisá la señal y probá de nuevo.");
  });
});
