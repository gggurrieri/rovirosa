// Los mismos casos que prueba la base (test/pruebas_mas_notificaciones.sql): el aviso de
// mantenimiento en el celular lo calcula la base, la pantalla lo calcula la app, y tienen que dar igual.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { estadoControl, kmActual, motivoAviso, type Control, type Lectura, type Mantenimiento } from "./mantenimiento";

type CasoKm = { nombre: string; lecturas: Omit<Lectura, "unidad_id">[]; esperado: { km: number; fecha: string } | null };
type CasoControl = {
  nombre: string;
  control: Omit<Control, "unidad_id" | "nombre" | "activo">;
  mantenimientos: Pick<Mantenimiento, "control_id" | "fecha" | "km" | "anulado_en">[];
  km: number | null;
  hoy: string;
  esperado: { estado: string; por: string | null; proximo_km: number | null; proxima_fecha: string | null; faltan_km: number | null; faltan_dias: number | null };
};

const casos = JSON.parse(readFileSync(new URL("../test/casos/mantenimiento.json", import.meta.url), "utf8")) as { km: CasoKm[]; controles: CasoControl[] };

describe("km actual (mismos casos que la base)", () => {
  it.each(casos.km.map((c) => [c.nombre, c] as const))("%s", (_, c) => {
    const r = kmActual(c.lecturas.map((l) => ({ ...l, unidad_id: "u" })));
    expect(r && { km: r.km, fecha: r.fecha }).toEqual(c.esperado);
  });
});

describe("estado del control (mismos casos que la base)", () => {
  it.each(casos.controles.map((c) => [c.nombre, c] as const))("%s", (_, c) => {
    const control: Control = { ...c.control, unidad_id: "u", nombre: "x", activo: true };
    const mants = c.mantenimientos.map((m, i) => ({ ...m, id: `m${i}`, unidad_id: "u", monto_centavos: 0, proveedor: null, detalle: null }));
    const e = estadoControl(control, mants, c.km, c.hoy);
    expect({
      estado: e.estado,
      por: motivoAviso(control, e),
      proximo_km: e.proximoKm,
      proxima_fecha: e.proximaFecha,
      faltan_km: e.faltanKm,
      faltan_dias: e.faltanDias,
    }).toEqual(c.esperado);
  });
});
