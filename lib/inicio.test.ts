import { describe, expect, it } from "vitest";
import { fechaLarga, horaEnArgentina, nombreDePila, ordenarBloques, paraEntregarHoy, saludo, type SituacionInicio } from "./inicio";

describe("encabezado de Inicio", () => {
  it("saluda según la hora", () => {
    expect(saludo(7)).toBe("Buen día");
    expect(saludo(12)).toBe("Buen día");
    expect(saludo(13)).toBe("Buenas tardes");
    expect(saludo(19)).toBe("Buenas tardes");
    expect(saludo(20)).toBe("Buenas noches");
    expect(saludo(2)).toBe("Buenas noches");
  });

  it("la hora es la de Buenos Aires (UTC-3)", () => {
    expect(horaEnArgentina(new Date("2026-12-09T11:30:00Z"))).toBe(8);
    expect(horaEnArgentina(new Date("2026-12-10T02:30:00Z"))).toBe(23);
  });

  it("usa el nombre de pila", () => {
    expect(nombreDePila("Rodrigo Pérez")).toBe("Rodrigo");
    expect(nombreDePila("  Gabi ")).toBe("Gabi");
    expect(nombreDePila("")).toBe("");
    expect(nombreDePila(null)).toBe("");
  });

  it("fecha larga en castellano", () => {
    expect(fechaLarga("2026-12-09")).toBe("Miércoles 9 de diciembre");
    expect(fechaLarga("2027-01-01")).toBe("Viernes 1 de enero");
  });
});

describe("orden inteligente de Inicio", () => {
  const HOY = "2026-12-09";
  const nada: SituacionInicio = { rol: "dueno", hoy: HOY, atrasados: 0, enCurso: [], salenHoy: 0, cobranza: 0, hayAtencion: false, proximos: 0 };
  const con = (s: Partial<SituacionInicio>) => ordenarBloques({ ...nada, ...s });

  it("todo al día: la plata arriba y los bloques vacíos al final", () => {
    expect(con({})).toEqual({ orden: ["plata", "mes", "libre", "atencion", "enViaje", "proximos"], paraHoy: null });
  });

  it("regla 1: un viaje que no salió sube «Necesita tu atención», para hoy", () => {
    const r = con({ atrasados: 1, hayAtencion: true, enCurso: [{ fecha_llegada: HOY }], salenHoy: 1, proximos: 1, cobranza: 2 });
    expect(r.orden[0]).toBe("atencion");
    expect(r.paraHoy).toBe("atencion");
    expect(r.orden).toEqual(["atencion", "plata", "enViaje", "proximos", "mes", "libre"]);
  });

  it("regla 2: un viaje para entregar hoy sube «En viaje», aunque haya cobranza o salidas", () => {
    const r = con({ enCurso: [{ fecha_llegada: HOY }], salenHoy: 1, proximos: 1, cobranza: 3, hayAtencion: true });
    expect(r).toEqual({ orden: ["enViaje", "plata", "atencion", "proximos", "mes", "libre"], paraHoy: "enViaje" });
  });

  it("regla 2 mira la llegada: un viaje largo no sube antes del día de entrega", () => {
    expect(con({ enCurso: [{ fecha_llegada: "2026-12-12" }] }).orden[0]).toBe("plata");
    expect(con({ enCurso: [{ fecha_llegada: "2026-12-08" }] }).orden[0]).toBe("enViaje"); // llegada vencida
    expect(con({ enCurso: [{ fecha_llegada: null }] }).orden[0]).toBe("enViaje"); // sin llegada: cuenta
    expect(con({ enCurso: [{}] }).orden[0]).toBe("enViaje");
  });

  it("regla 3: sale un viaje hoy → «Próximos» arriba (solo el dueño)", () => {
    expect(con({ salenHoy: 1, proximos: 2, cobranza: 1, hayAtencion: true })).toEqual({
      orden: ["proximos", "plata", "atencion", "mes", "libre", "enViaje"],
      paraHoy: "proximos",
    });
    const admin = con({ rol: "administrativo", salenHoy: 1, proximos: 2, cobranza: 1, hayAtencion: true });
    expect(admin).toEqual({ orden: ["atencion", "plata", "proximos", "mes", "libre", "enViaje"], paraHoy: null });
  });

  it("regla 4: cobros para reclamar → «Necesita tu atención» arriba, sin «Para hoy»", () => {
    expect(con({ cobranza: 2, hayAtencion: true })).toEqual({ orden: ["atencion", "plata", "mes", "libre", "enViaje", "proximos"], paraHoy: null });
  });

  it("solo avisos de mantenimiento: la plata sigue arriba y la atención va segunda", () => {
    expect(con({ hayAtencion: true }).orden.slice(0, 2)).toEqual(["plata", "atencion"]);
  });

  it("cada bloque aparece una sola vez", () => {
    const r = con({ atrasados: 2, hayAtencion: true, enCurso: [{}], salenHoy: 1, proximos: 3, cobranza: 1 });
    expect(new Set(r.orden).size).toBe(6);
  });

  it("cuenta los viajes para entregar hoy", () => {
    expect(paraEntregarHoy([{ fecha_llegada: HOY }, { fecha_llegada: "2026-12-20" }, { fecha_llegada: null }], HOY)).toBe(2);
  });
});
