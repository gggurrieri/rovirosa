import { describe, expect, it } from "vitest";
import { type EmpresaCruda, type PersonaCruda, diasEntre, nombreSemana, resumirAdopcion, resumirEmpresa, usoDe } from "./plataforma";

const HOY = "2026-11-25"; // miércoles
const SEMANAS = ["2026-11-09", "2026-11-16", "2026-11-23"];

const persona = (x: Partial<PersonaCruda> = {}): PersonaCruda => ({
  rol: "dueno",
  orden: 1,
  activo: true,
  es_admin: false,
  llave: true,
  ultimo: null,
  dias: ["2026-11-24", "2026-11-25"],
  ...x,
});

const empresa = (x: Partial<EmpresaCruda> = {}): EmpresaCruda => ({
  id: "e1",
  nombre: "Rovirosa",
  creada: "2026-10-01",
  personas: [persona(), persona({ rol: "administrativo", llave: false, dias: ["2026-11-25"] })],
  invitaciones: [],
  semanas: SEMANAS.map(() => ({ viajes: 4, autos: 20, cobros: 3, recordatorios: 1 })),
  primer: { viaje: "2026-10-02", cobro: "2026-10-05", recordatorio: "2026-10-10" },
  ultimo: { viaje: "2026-11-24", cobro: "2026-11-24", entrega: "2026-11-20" },
  recuperado_mes: { ARS: 100 },
  recuperado_total: { ARS: 500 },
  vencido: {},
  vencidos: [2, 2, 1],
  dias_cobro_90: 9,
  entregados_90: 10,
  cobrados_90: 7,
  ...x,
});

const claves = (e: EmpresaCruda) => resumirEmpresa(e, SEMANAS, HOY).alertas.map((a) => a.clave);

describe("fechas", () => {
  it("cuenta días entre fechas, también al cambiar de mes", () => {
    expect(diasEntre("2026-11-20", "2026-11-25")).toBe(5);
    expect(diasEntre("2026-10-30", "2026-11-02")).toBe(3);
    expect(diasEntre("2026-11-25", "2026-11-25")).toBe(0);
  });
  it("nombra la semana por su lunes", () => {
    expect(nombreSemana("2026-11-23")).toBe("23/11");
  });
});

describe("uso por persona", () => {
  it("cuenta días de los últimos 7 y 30, el último ingreso y los días por semana", () => {
    const u = usoDe(persona({ dias: ["2026-10-20", "2026-11-10", "2026-11-17", "2026-11-19", "2026-11-23", "2026-11-25"] }), SEMANAS, HOY);
    expect(u.dias7).toBe(3); // 19, 23 y 25 (desde el 19)
    expect(u.dias30).toBe(5);
    expect(u.ultimo).toBe("2026-11-25");
    expect(u.porSemana).toEqual([1, 2, 2]);
  });
  it("una persona que nunca entró no tiene último ingreso", () => {
    expect(usoDe(persona({ dias: [] }), SEMANAS, HOY).ultimo).toBeNull();
  });
});

describe("alertas", () => {
  it("una empresa que usa la app todos los días queda en verde", () => {
    const r = resumirEmpresa(empresa(), SEMANAS, HOY);
    expect(r.alertas).toEqual([]);
    expect(r.semaforo).toBe("verde");
    expect(r.cobradosPct).toBe(70);
    expect(r.viajes4).toBe(12);
  });

  it("soporte (admin de plataforma) no cuenta como uso: la empresa sin dueño propio queda en rojo", () => {
    const e = empresa({ personas: [persona({ es_admin: true }), persona({ rol: "administrativo" })] });
    const r = resumirEmpresa(e, SEMANAS, HOY);
    expect(r.alertas.map((a) => a.clave)).toEqual(["sin_dueno"]);
    expect(r.semaforo).toBe("rojo");
    expect(r.soporte).toBe(1);
    expect(r.personas.map((p) => p.nombre)).toEqual(["Administrativo"]);
  });

  it("un rol con invitación pendiente es leve (amarillo), no grave", () => {
    const e = empresa({ personas: [persona()], invitaciones: [{ rol: "administrativo", vencida: false }] });
    const r = resumirEmpresa(e, SEMANAS, HOY);
    expect(r.alertas.map((a) => a.clave)).toEqual(["invitado_administrativo"]);
    expect(r.semaforo).toBe("amarillo");
  });

  it("una invitación vencida es grave y lo dice (no 'no hay usuario')", () => {
    const e = empresa({ personas: [persona()], invitaciones: [{ rol: "administrativo", vencida: true }] });
    expect(resumirEmpresa(e, SEMANAS, HOY).alertas.map((a) => [a.clave, a.gravedad])).toEqual([["vencida_administrativo", "grave"]]);
  });

  it("quien no entra hace más de 60 días conserva su último ingreso (no figura como 'nunca entró')", () => {
    const e = empresa({ personas: [persona(), persona({ rol: "administrativo", dias: [], ultimo: "2026-08-01" })] });
    const r = resumirEmpresa(e, SEMANAS, HOY);
    expect(r.alertas.map((a) => a.texto)).toEqual(["Administrativo no entra hace 116 días"]);
    expect(r.personas[1].ultimo).toBe("2026-08-01");
  });

  it("varias personas del mismo rol se numeran sin contar a soporte", () => {
    const e = empresa({
      personas: [
        persona({ es_admin: true }),
        persona({ orden: 2 }),
        persona({ rol: "administrativo" }),
        persona({ rol: "administrativo", orden: 2 }),
      ],
    });
    const r = resumirEmpresa(e, SEMANAS, HOY);
    expect(r.personas.map((p) => [p.nombre, p.clave])).toEqual([
      ["Dueño", "dueno-1"],
      ["Administrativo 1", "administrativo-1"],
      ["Administrativo 2", "administrativo-2"],
    ]);
  });

  it("los usuarios desactivados no cuentan", () => {
    const e = empresa({ personas: [persona(), persona({ rol: "administrativo", orden: 2, activo: false })] });
    expect(claves(e)).toEqual(["sin_administrativo"]);
  });

  it("avisa a los 3 días sin entrar, no a los 2", () => {
    const dos = empresa({ personas: [persona({ dias: ["2026-11-23"] }), persona({ rol: "administrativo" })] });
    expect(claves(dos)).toEqual([]);
    const tres = empresa({ personas: [persona({ dias: ["2026-11-22"] }), persona({ rol: "administrativo" })] });
    const r = resumirEmpresa(tres, SEMANAS, HOY);
    expect(r.alertas.map((a) => a.texto)).toEqual(["Dueño no entra hace 3 días"]);
  });

  it("alguien que nunca entró se avisa distinto", () => {
    const e = empresa({ personas: [persona(), persona({ rol: "administrativo", dias: [] })] });
    expect(resumirEmpresa(e, SEMANAS, HOY).alertas[0].texto).toBe("Administrativo: nunca entró");
  });

  it("una semana sin cargar viajes es grave", () => {
    expect(claves(empresa({ ultimo: { viaje: "2026-11-18", cobro: "2026-11-24", entrega: "2026-11-20" } }))).toEqual(["sin_viajes"]);
    expect(claves(empresa({ ultimo: { viaje: "2026-11-19", cobro: "2026-11-24", entrega: "2026-11-20" } }))).toEqual([]);
  });

  it("entregas recientes sin cobros registrados en 14 días: puede que cobren y no lo carguen", () => {
    expect(claves(empresa({ ultimo: { viaje: "2026-11-24", cobro: "2026-11-11", entrega: "2026-11-20" } }))).toEqual(["sin_cobros"]);
    // Sin entregas en el último mes no hay nada que cobrar: no se avisa
    expect(claves(empresa({ ultimo: { viaje: "2026-11-24", cobro: "2026-10-01", entrega: "2026-10-20" } }))).toEqual([]);
    expect(claves(empresa({ ultimo: { viaje: "2026-11-24", cobro: null, entrega: "2026-11-20" } }))).toEqual(["sin_cobros"]);
  });

  it("los vencidos que crecen dos semanas seguidas son una alerta leve", () => {
    expect(claves(empresa({ vencidos: [1, 2, 3] }))).toEqual(["vencidos_crecen"]);
    expect(claves(empresa({ vencidos: [1, 3, 3] }))).toEqual([]);
  });

  it("las graves van primero", () => {
    const e = empresa({ vencidos: [1, 2, 3], ultimo: { viaje: "2026-11-01", cobro: "2026-11-24", entrega: "2026-11-20" } });
    expect(claves(e)).toEqual(["sin_viajes", "vencidos_crecen"]);
  });

  it("una empresa recién creada y sin viajes no se juzga: 'nueva', no rojo", () => {
    const e = empresa({
      creada: "2026-11-23",
      personas: [persona()],
      primer: { viaje: null, cobro: null, recordatorio: null },
      ultimo: { viaje: null, cobro: null, entrega: null },
    });
    const r = resumirEmpresa(e, SEMANAS, HOY);
    expect(r.semaforo).toBe("nueva");
    expect(r.alertas.map((a) => a.clave)).toEqual(["sin_administrativo"]); // igual se muestra qué falta
  });
});

describe("embudo de activación", () => {
  it("marca los pasos cumplidos", () => {
    const e = empresa({ personas: [persona({ llave: false })], primer: { viaje: "2026-11-01", cobro: null, recordatorio: null } });
    const pasos = resumirEmpresa(e, SEMANAS, HOY).embudo;
    expect(pasos.map((p) => [p.clave, p.hecho])).toEqual([
      ["empresa", true],
      ["usuarios", false],
      ["viaje", true],
      ["cobro", false],
      ["recordatorio", false],
      ["llave", false],
    ]);
  });
  it("la llave de soporte no cuenta como Face ID de la empresa", () => {
    const e = empresa({ personas: [persona({ es_admin: true, llave: true }), persona({ rol: "administrativo", llave: false })] });
    expect(resumirEmpresa(e, SEMANAS, HOY).embudo.find((p) => p.clave === "llave")?.hecho).toBe(false);
  });
});

describe("orden", () => {
  it("las empresas que necesitan atención van primero", () => {
    const r = resumirAdopcion({
      hoy: HOY,
      semanas: SEMANAS,
      empresas: [empresa({ id: "verde" }), empresa({ id: "rojo", personas: [] }), empresa({ id: "amarilla", vencidos: [1, 2, 3] })],
    });
    expect(r.map((e) => e.id)).toEqual(["rojo", "amarilla", "verde"]);
  });

  it("las empresas de prueba van al final", () => {
    const r = resumirAdopcion({
      hoy: HOY,
      semanas: SEMANAS,
      empresas: [empresa({ id: "demo", es_prueba: true }), empresa({ id: "nueva", creada: "2026-11-24", primer: { viaje: null, cobro: null, recordatorio: null } }), empresa({ id: "verde" })],
    });
    expect(r.map((e) => e.id)).toEqual(["verde", "nueva", "demo"]);
  });
});

describe("empresa de prueba", () => {
  it("no genera alertas aunque nadie la use", () => {
    const r = resumirEmpresa(empresa({ es_prueba: true, personas: [], vencidos: [1, 2, 3] }), SEMANAS, HOY);
    expect(r.semaforo).toBe("prueba");
    expect(r.alertas).toEqual([]);
  });

  it("sin la marca, la misma empresa sí alerta", () => {
    const r = resumirEmpresa(empresa({ personas: [], vencidos: [1, 2, 3] }), SEMANAS, HOY);
    expect(r.semaforo).toBe("rojo");
  });
});
