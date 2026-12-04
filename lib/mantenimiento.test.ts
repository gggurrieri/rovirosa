import { describe, expect, it } from "vitest";
import {
  avisosMantenimiento,
  costoPorKm,
  estadoControl,
  kmActual,
  plantillasPara,
  reglaControl,
  sumarMeses,
  type Control,
  type Lectura,
  type Mantenimiento,
} from "./mantenimiento";

const U = "u1";
const lec = (fecha: string, km: number, fuente: Lectura["fuente"] = "ticket", unidad_id = U): Lectura => ({ unidad_id, fecha, km, fuente });

describe("sumarMeses", () => {
  it("suma meses y respeta el fin de mes", () => {
    expect(sumarMeses("2026-06-01", 12)).toBe("2027-06-01");
    expect(sumarMeses("2026-01-31", 1)).toBe("2026-02-28");
    expect(sumarMeses("2027-12-31", 2)).toBe("2028-02-29");
  });
});

describe("kmActual", () => {
  it("sin lecturas no sabe", () => {
    expect(kmActual([])).toBeNull();
  });

  it("toma la última lectura que sube", () => {
    const r = kmActual([lec("2026-11-01", 160000, "salida"), lec("2026-11-03", 161200), lec("2026-11-05", 162000, "regreso")]);
    expect(r).toMatchObject({ km: 162000, fecha: "2026-11-05", fuente: "regreso", descartadas: 0 });
  });

  it("no depende del orden en que llegan", () => {
    const r = kmActual([lec("2026-11-05", 162000), lec("2026-11-01", 160000)]);
    expect(r?.km).toBe(162000);
  });

  it("descarta una lectura menor (mal tipeada) y un salto imposible", () => {
    const r = kmActual([
      lec("2026-11-01", 160000),
      lec("2026-11-02", 16100), // le faltó un cero
      lec("2026-11-03", 1610000), // le sobró un cero
      lec("2026-11-04", 161500),
    ]);
    expect(r).toMatchObject({ km: 161500, descartadas: 2 });
  });

  it("acepta mucho recorrido si pasaron muchos días", () => {
    // 20 días × 1.500 km + 2.000 de margen = 32.000 posibles
    expect(kmActual([lec("2026-10-01", 100000), lec("2026-10-21", 130000)])?.km).toBe(130000);
    expect(kmActual([lec("2026-10-01", 100000), lec("2026-10-21", 133000)])?.km).toBe(100000);
  });

  it("la corrección manual siempre manda y vuelve a empezar desde ahí", () => {
    const r = kmActual([lec("2026-11-01", 412000, "manual"), lec("2026-11-10", 161000), lec("2026-11-20", 98000, "manual"), lec("2026-11-22", 98500)]);
    expect(r).toMatchObject({ km: 98500, fuente: "ticket", descartadas: 1 });
  });

  it("si el mismo día hay manual y ticket, la manual va primero y el ticket del día suma", () => {
    const r = kmActual([lec("2026-11-20", 98300), lec("2026-11-20", 98000, "manual")]);
    expect(r?.km).toBe(98300);
  });
});

const control = (c: Partial<Control> = {}): Control => ({
  id: "c1",
  unidad_id: U,
  nombre: "Service",
  cada_km: 20000,
  cada_meses: 12,
  ultimo_fecha: "2026-06-01",
  ultimo_km: 140000,
  aviso_km: 1500,
  aviso_dias: 15,
  activo: true,
  ...c,
});
const mant = (m: Partial<Mantenimiento> = {}): Mantenimiento => ({
  id: "m1",
  unidad_id: U,
  control_id: "c1",
  fecha: "2026-11-20",
  km: 161000,
  monto_centavos: 45000000,
  proveedor: null,
  detalle: null,
  anulado_en: null,
  ...m,
});
const HOY = "2026-11-25";

describe("estadoControl", () => {
  it("al día: faltan km y días", () => {
    const e = estadoControl(control(), [], 150000, HOY);
    expect(e).toMatchObject({ estado: "ok", proximoKm: 160000, proximaFecha: "2027-06-01", faltanKm: 10000, faltanDias: 188 });
  });

  it("próximo por km (dentro del aviso) o por días", () => {
    expect(estadoControl(control(), [], 158600, HOY).estado).toBe("proximo");
    expect(estadoControl(control({ cada_km: null, ultimo_fecha: "2025-12-05" }), [], null, HOY)).toMatchObject({ estado: "proximo", faltanDias: 10 });
  });

  it("vencido por km o por fecha (lo primero que pase)", () => {
    expect(estadoControl(control(), [], 160000, HOY)).toMatchObject({ estado: "vencido", faltanKm: 0 });
    expect(estadoControl(control({ ultimo_fecha: "2025-11-01" }), [], 150000, HOY)).toMatchObject({ estado: "vencido", faltanDias: -24 });
  });

  it("vence hoy cuenta como próximo, no como vencido", () => {
    expect(estadoControl(control({ cada_km: null, ultimo_fecha: "2025-11-25" }), [], null, HOY)).toMatchObject({ estado: "proximo", faltanDias: 0 });
  });

  it("el último mantenimiento registrado reemplaza al dato inicial; lo anulado no cuenta", () => {
    const e = estadoControl(control(), [mant(), mant({ id: "m2", fecha: "2026-11-24", km: 170000, anulado_en: "2026-11-24T10:00:00Z" })], 161500, HOY);
    expect(e).toMatchObject({ estado: "ok", base: { fecha: "2026-11-20", km: 161000 }, proximoKm: 181000, proximaFecha: "2027-11-20" });
  });

  it("los mantenimientos de otro control no cuentan", () => {
    expect(estadoControl(control(), [mant({ control_id: "otro" })], 150000, HOY).base).toEqual({ fecha: "2026-06-01", km: 140000 });
  });

  it("sin datos: no hay último, o es por km y no se sabe el km actual", () => {
    expect(estadoControl(control({ ultimo_fecha: null, ultimo_km: null }), [], 150000, HOY).estado).toBe("sin_datos");
    expect(estadoControl(control({ cada_meses: null }), [], null, HOY).estado).toBe("sin_datos");
  });

  it("si se registró sin km, por km no se puede calcular pero por fecha sí", () => {
    const e = estadoControl(control(), [mant({ km: null })], 170000, HOY);
    expect(e).toMatchObject({ estado: "ok", proximoKm: null, proximaFecha: "2027-11-20" });
  });
});

describe("avisosMantenimiento", () => {
  it("lista vencidos y próximos de controles activos, vencidos primero", () => {
    const controles = [
      control({ id: "a", nombre: "Service" }), // km 160.500 → vencido
      control({ id: "b", nombre: "Seguro", cada_km: null, ultimo_fecha: "2025-12-01" }), // faltan 6 días → próximo
      control({ id: "c", nombre: "Frenos", cada_meses: null, ultimo_km: 150000, cada_km: 40000 }), // ok
      control({ id: "d", nombre: "RTO", cada_km: null, ultimo_fecha: "2025-01-01", activo: false }), // inactivo
    ];
    const avisos = avisosMantenimiento({ unidades: [{ id: U, nombre: "Mosquito 1" }], controles, mantenimientos: [], lecturas: [lec("2026-11-24", 160500)], hoy: HOY });
    expect(avisos.map((a) => `${a.unidad} · ${a.control} · ${a.estado.estado}`)).toEqual(["Mosquito 1 · Service · vencido", "Mosquito 1 · Seguro · proximo"]);
  });
});

describe("costoPorKm", () => {
  it("centavos por km, redondeado; sin km no hay número", () => {
    expect(costoPorKm(45000000, 20000)).toBe(2250);
    expect(costoPorKm(1000, 3)).toBe(333);
    expect(costoPorKm(45000000, 0)).toBeNull();
  });
});

describe("plantillasPara", () => {
  it("sugiere las plantillas que la unidad todavía no tiene, con el service de la unidad si está cargado", () => {
    const p = plantillasPara(["Seguro"], 15000);
    expect(p.find((x) => x.nombre === "Service")).toMatchObject({ cada_km: 15000, cada_meses: 12 });
    expect(p.some((x) => x.nombre === "Seguro")).toBe(false);
    expect(p.find((x) => x.nombre === "RTO / VTV")).toMatchObject({ cada_km: null, cada_meses: 12, aviso_dias: 30 });
  });
});

describe("reglaControl", () => {
  it("dice cada cuánto toca", () => {
    expect(reglaControl({ cada_km: 20000, cada_meses: 12 })).toBe("Cada 20.000 km o 12 meses");
    expect(reglaControl({ cada_km: null, cada_meses: 1 })).toBe("Cada 1 mes");
    expect(reglaControl({ cada_km: 60000, cada_meses: null })).toBe("Cada 60.000 km");
  });
});
