import { describe, expect, it } from "vitest";
import { clasificarError, codigoMail, resultadoMail, porcentajeUso, duracion, filaFlujo, formatearMs, resumirSalud, type SaludCruda } from "./salud";

const base = (cambios: Partial<SaludCruda> = {}): SaludCruda => ({
  ahora: "2026-12-08T15:00:00Z",
  telegram_configurado: true,
  ultimo_chequeo: "2026-12-08T14:52:00Z",
  horas: [
    { hora: "2026-12-08T13:00:00Z", total: 6, ok: 6, ms: 400 },
    { hora: "2026-12-08T14:00:00Z", total: 6, ok: 5, ms: 600 },
  ],
  abiertas: [],
  recientes: [],
  flujos: [],
  lentas: [],
  ultimo_aviso: null,
  ...cambios,
});

describe("clasificarError", () => {
  it("sin error es ok", () => expect(clasificarError(null)).toBe("ok"));
  it("una regla de negocio de la base es un rechazo, no una falla", () => {
    expect(clasificarError({ code: "P0001" })).toBe("rechazado");
  });
  it("cualquier otro error es del servidor", () => {
    expect(clasificarError({ code: "57014" })).toBe("error_servidor");
    expect(clasificarError({})).toBe("error_servidor");
    expect(clasificarError({ code: null })).toBe("error_servidor");
    // Sin permiso: si una regla de seguridad rota bloquea a todos, tiene que avisar
    expect(clasificarError({ code: "42501" })).toBe("error_servidor");
  });
});

describe("resumirSalud", () => {
  it("todo bien: disponibilidad y tiempo típico de las últimas 24 h", () => {
    const r = resumirSalud(base());
    expect(r.estado).toBe("bien");
    expect(r.titulo).toBe("Todo funciona");
    expect(r.disponibilidad).toBe(91.6); // 11 de 12, redondeado para abajo (no exagera)
    expect(r.msTipico).toBe(500);
    expect(r.avisos).toEqual([]);
  });

  it("una alerta grave abierta: caída", () => {
    const r = resumirSalud(base({ abiertas: [{ clave: "app_caida", gravedad: "grave", texto: "🔴 La app no responde", desde: "2026-12-08T14:40:00Z" }] }));
    expect(r.estado).toBe("caida");
    expect(r.titulo).toBe("Hay un problema ahora");
  });

  it("solo lentitud: atención", () => {
    const r = resumirSalud(base({ abiertas: [{ clave: "flujo_lento:login", gravedad: "leve", texto: "🟠 Lento", desde: "2026-12-08T14:40:00Z" }] }));
    expect(r.estado).toBe("atencion");
    expect(r.titulo).toBe("Anda, pero lento");
  });

  it("el chequeo automático se frenó: lo avisa (si no, 'todo bien' sería engañoso)", () => {
    const r = resumirSalud(base({ ultimo_chequeo: "2026-12-08T14:20:00Z" }));
    expect(r.chequeoAtrasado).toBe(true);
    expect(r.estado).toBe("atencion");
    expect(r.titulo).toBe("Sin datos recientes");
    expect(r.avisos[0]).toMatch(/no corre hace más de 25 minutos/);
  });

  it("sin chequeos todavía", () => {
    const r = resumirSalud(base({ ultimo_chequeo: null, horas: [] }));
    expect(r.disponibilidad).toBeNull();
    expect(r.msTipico).toBeNull();
    expect(r.avisos[0]).toMatch(/Todavía no hay chequeos/);
  });

  it("Telegram sin configurar o el último aviso que no salió", () => {
    expect(resumirSalud(base({ telegram_configurado: false })).avisos).toContain("Telegram sin configurar: los avisos no le llegan a nadie.");
    expect(resumirSalud(base({ ultimo_aviso: { en: "2026-12-08T14:00:00Z", enviado: false, error: "falta configurar el bot" } })).avisos)
      .toContain("El último aviso no salió: falta configurar el bot.");
  });

  it("ordena los flujos: primero los que fallan, después los lentos", () => {
    const r = resumirSalud(base({
      flujos: [
        { flujo: "cargar_viaje", intentos: 30, errores: 0, rechazados: 2, p75_ms: 800, umbral_ms: 2000 },
        { flujo: "recordatorio", intentos: 10, errores: 0, rechazados: 0, p75_ms: 4000, umbral_ms: 2000 },
        { flujo: "registrar_cobro", intentos: 10, errores: 3, rechazados: 0, p75_ms: 500, umbral_ms: 2000 },
      ],
    }));
    expect(r.flujos.map((f) => f.estado)).toEqual(["falla", "lento", "bien"]);
    expect(r.flujos[0].porcentajeError).toBe(30);
    expect(r.flujos[0].nombre).toBe("Registrar cobro");
  });
});

describe("filaFlujo", () => {
  it("3 de 3 con falla se ve como falla (aunque sean pocos para mandar un aviso)", () => {
    expect(filaFlujo({ flujo: "login", intentos: 3, errores: 3, rechazados: 0, p75_ms: null, umbral_ms: 3000 }).estado).toBe("falla");
  });
  it("1 falla en 10 intentos no es falla", () => {
    expect(filaFlujo({ flujo: "login", intentos: 10, errores: 1, rechazados: 0, p75_ms: 900, umbral_ms: 3000 }).estado).toBe("bien");
  });
  it("solo rechazos de negocio: anda bien", () => {
    expect(filaFlujo({ flujo: "registrar_cobro", intentos: 0, errores: 0, rechazados: 4, p75_ms: null, umbral_ms: 2000 }).estado).toBe("bien");
  });
});

describe("formato", () => {
  it("milisegundos y segundos", () => {
    expect(formatearMs(850)).toBe("850 ms");
    expect(formatearMs(2400)).toBe("2,4 s");
    expect(formatearMs(null)).toBe("—");
  });
  it("duración", () => {
    expect(duracion("2026-12-08T14:00:00Z", "2026-12-08T14:12:00Z")).toBe("12 min");
    expect(duracion("2026-12-08T10:00:00Z", "2026-12-08T13:00:00Z")).toBe("3 h");
    expect(duracion("2026-12-05T10:00:00Z", "2026-12-08T10:00:00Z")).toBe("3 días");
  });
});

describe("porcentajeUso", () => {
  it("avisa desde el 80 % y redondea para abajo", () => {
    expect(porcentajeUso(399, 500)).toEqual({ porcentaje: 79, alerta: false });
    expect(porcentajeUso(400, 500)).toEqual({ porcentaje: 80, alerta: true });
  });
  it("no pasa del 100 % ni se rompe sin límite", () => {
    expect(porcentajeUso(700, 500)).toEqual({ porcentaje: 100, alerta: true });
    expect(porcentajeUso(10, 0)).toEqual({ porcentaje: 0, alerta: false });
    expect(porcentajeUso(-5, 500)).toEqual({ porcentaje: 0, alerta: false });
  });
});

describe("resultadoMail", () => {
  it("sin error, el mail salió", () => {
    expect(resultadoMail(null)).toBe("ok");
  });
  it("el SMTP rechazado o caído es una falla de la plataforma", () => {
    expect(resultadoMail({ status: 500, code: "unexpected_failure" })).toBe("error_servidor");
    expect(resultadoMail({ status: 502 })).toBe("error_servidor");
    expect(resultadoMail({ code: "unexpected_failure" })).toBe("error_servidor");
  });
  it("como llega una caída con supabase-js (AuthRetryableFetchError: 500 sin código, o 0 sin conexión)", () => {
    expect(resultadoMail({ status: 500, code: undefined })).toBe("error_servidor");
    expect(resultadoMail({ status: 0 })).toBe("error_servidor");
  });
  it("sin el SMTP propio, Supabase no manda a nadie de afuera: es caída aunque sea 400", () => {
    expect(resultadoMail({ status: 400, code: "email_address_not_authorized" })).toBe("error_servidor");
  });
  it("sin respuesta de Supabase (sin status) también es falla", () => {
    expect(resultadoMail({ code: null })).toBe("error_servidor");
  });
  it("email mal escrito, usuario existente o tope de mails no son caídas", () => {
    expect(resultadoMail({ status: 400, code: "email_address_invalid" })).toBe("rechazado");
    expect(resultadoMail({ status: 422, code: "user_already_exists" })).toBe("rechazado");
    expect(resultadoMail({ status: 429, code: "over_email_send_rate_limit" })).toBe("rechazado");
  });
});

describe("codigoMail", () => {
  it("guarda solo códigos con forma de código", () => {
    expect(codigoMail({ code: "unexpected_failure" })).toBe("unexpected_failure");
    expect(codigoMail({ code: "Algo raro con espacios" })).toBeNull();
    expect(codigoMail({ code: "x".repeat(61) })).toBeNull();
    expect(codigoMail(null)).toBeNull();
  });
  it("sin código, el estado HTTP (para saber si fue el SMTP o la conexión)", () => {
    expect(codigoMail({ status: 500 })).toBe("http_500");
    expect(codigoMail({ status: 0 })).toBe("http_0");
    expect(codigoMail({})).toBeNull();
  });
});
