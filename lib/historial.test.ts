import { describe, expect, it } from "vitest";
import { armarHistorial, type EventoAuditoria, formatearMomento } from "./historial";

const ctx = {
  usuarios: new Map([["u1", "Gabi"], ["u2", "Admin"]]),
  unidades: new Map([["m1", "Mosquito 1"], ["m2", "Mosquito 2"]]),
  choferes: new Map([["c1", "Chofer A"]]),
  autos: new Map([["i1", "Audi R8 (Juan)"], ["i2", "BMW M3 (Juan)"]]),
};
const viaje = { estado: "programado", fecha_salida: "2026-12-01", fecha_llegada_estimada: null, origen: "Buenos Aires", destino: "Rosario", unidad_id: "m1", chofer_id: "c1", notas: null };
const ev = (e: Partial<EventoAuditoria>): EventoAuditoria => ({
  tabla: "viajes",
  registro_id: "v1",
  accion: "UPDATE",
  antes: viaje,
  despues: viaje,
  usuario: "u2",
  en: "2026-11-26T17:05:00Z",
  motivo: null,
  ...e,
});

describe("armarHistorial", () => {
  it("«Mostrar en próximas salidas»: dice si se prendió o apagó, y nada con versiones viejas sin el campo", () => {
    const apagar = armarHistorial([ev({ antes: { ...viaje, publicar_salida: true }, despues: { ...viaje, publicar_salida: false } })], ctx);
    expect(apagar[0]?.cambios).toEqual(["Dejó de mostrarse en próximas salidas"]);
    const prender = armarHistorial([ev({ antes: { ...viaje, publicar_salida: false }, despues: { ...viaje, publicar_salida: true } })], ctx);
    expect(prender[0]?.cambios).toEqual(["Se muestra en próximas salidas"]);
    const vieja = armarHistorial([ev({ antes: viaje, despues: { ...viaje, publicar_salida: true, notas: "x" } })], ctx);
    expect(vieja[0]?.cambios).toEqual(["Cambió las notas"]);
  });

  it("al crear el viaje muestra una sola línea (sin una por cada auto)", () => {
    const r = armarHistorial(
      [
        ev({ accion: "INSERT", antes: null, usuario: "u1", en: "2026-11-20T12:00:00Z" }),
        ev({ tabla: "items_viaje", registro_id: "i1", accion: "INSERT", antes: null, despues: { precio_centavos: 1, moneda: "ARS" }, usuario: "u1", en: "2026-11-20T12:00:00Z" }),
      ],
      ctx,
    );
    expect(r).toEqual([{ en: "2026-11-20T12:00:00Z", quien: "Gabi", cambios: ["Creó el viaje"], motivo: null }]);
  });

  it("agrupa los cambios de un mismo guardado y los traduce", () => {
    const r = armarHistorial(
      [
        ev({ despues: { ...viaje, fecha_salida: "2026-12-02", unidad_id: "m2", chofer_id: null, notas: "Retirar 9 hs" } }),
        ev({ tabla: "items_viaje", registro_id: "i1", antes: { precio_centavos: 90000000, moneda: "ARS", cancelado: false }, despues: { precio_centavos: 95000000, moneda: "ARS", cancelado: false } }),
        ev({ tabla: "items_viaje", registro_id: "i2", antes: { precio_centavos: 1, moneda: "ARS", cancelado: false }, despues: { precio_centavos: 1, moneda: "ARS", cancelado: true } }),
      ],
      ctx,
    );
    expect(r).toEqual([
      {
        en: "2026-11-26T17:05:00Z",
        quien: "Admin",
        cambios: [
          "Salida: 01/12/2026 → 02/12/2026",
          "Unidad: Mosquito 1 → Mosquito 2",
          "Chofer: Chofer A → sin chofer",
          "Cambió las notas",
          "Precio del Audi R8 (Juan): $ 900.000 → $ 950.000",
          "Quitó el BMW M3 (Juan)",
        ],
        motivo: null,
      },
    ]);
  });

  it("muestra el motivo y ordena del más nuevo al más viejo", () => {
    const r = armarHistorial(
      [
        ev({ en: "2026-11-21T10:00:00Z", despues: { ...viaje, estado: "en_viaje" } }),
        ev({ tabla: "items_viaje", registro_id: "i1", en: "2026-11-25T10:00:00Z", motivo: "Peaje extra", antes: { precio_centavos: 100, moneda: "USD" }, despues: { precio_centavos: 250, moneda: "USD" } }),
      ],
      ctx,
    );
    expect(r.map((l) => l.cambios[0])).toEqual(["Precio del Audi R8 (Juan): US$ 1 → US$ 2,50", "Estado: Programado → En viaje"]);
    expect(r[0].motivo).toBe("Peaje extra");
  });

  it("al cancelar el viaje no repite una línea por cada auto", () => {
    const r = armarHistorial(
      [
        ev({ despues: { ...viaje, estado: "cancelado" } }),
        ev({ tabla: "items_viaje", registro_id: "i1", antes: { cancelado: false }, despues: { cancelado: true } }),
      ],
      ctx,
    );
    expect(r[0].cambios).toEqual(["Estado: Programado → Cancelado"]);
  });

  it("autos agregados después y usuarios o autos desconocidos", () => {
    const r = armarHistorial(
      [ev({ tabla: "items_viaje", registro_id: "i9", accion: "INSERT", antes: null, despues: { precio_centavos: 1 }, usuario: null })],
      ctx,
    );
    expect(r).toEqual([{ en: "2026-11-26T17:05:00Z", quien: "Alguien", cambios: ["Agregó un auto"], motivo: null }]);
  });

  it("patente y N.º de chasis de los autos del viaje, con el motivo", () => {
    const conAutos = { ...ctx, vehiculos: new Map([["ve1", "Audi R8"]]) };
    const auto = (antes: Record<string, unknown>, despues: Record<string, unknown>, motivo: string | null = null) =>
      ev({ tabla: "vehiculos", registro_id: "ve1", antes: { marca: "Audi", ...antes }, despues: { marca: "Audi", ...despues }, motivo });
    expect(armarHistorial([auto({ dominio: "AB123CD", vin: null }, { dominio: "AC456DE", vin: null }, "Estaba mal tipeada")], conAutos)).toEqual([
      { en: "2026-11-26T17:05:00Z", quien: "Admin", cambios: ["Patente del Audi R8: AB 123 CD → AC 456 DE"], motivo: "Estaba mal tipeada" },
    ]);
    expect(armarHistorial([auto({ dominio: null, vin: null }, { dominio: "A123BCD", vin: "XYZ9" })], conAutos)[0].cambios).toEqual([
      "Patente del Audi R8: sin patente → A 123 BCD",
      "N.º de chasis del Audi R8: sin chasis → XYZ9",
    ]);
    expect(armarHistorial([auto({ dominio: "AB123CD", vin: "XYZ9" }, { dominio: null, vin: null })], conAutos)[0].cambios).toEqual([
      "Patente del Audi R8: AB 123 CD → sin patente",
      "N.º de chasis del Audi R8: XYZ9 → sin chasis",
    ]);
  });

  it("autos: el alta, otros datos o la normalización (ab-123-cd → AB123CD) no suman líneas", () => {
    const conAutos = { ...ctx, vehiculos: new Map([["ve1", "Audi R8"]]) };
    expect(
      armarHistorial(
        [
          ev({ tabla: "vehiculos", registro_id: "ve1", accion: "INSERT", antes: null, despues: { dominio: "AB123CD" } }),
          ev({ tabla: "vehiculos", registro_id: "ve1", antes: { dominio: "ab-123-cd" }, despues: { dominio: "AB123CD" }, en: "2026-11-27T10:00:00Z" }),
          ev({ tabla: "vehiculos", registro_id: "ve1", antes: { anio: 2020 }, despues: { anio: 2021 }, en: "2026-11-28T10:00:00Z" }),
        ],
        conAutos,
      ),
    ).toEqual([]);
    // Un auto desconocido
    expect(armarHistorial([ev({ tabla: "vehiculos", registro_id: "ve9", antes: { dominio: null }, despues: { dominio: "AB123CD" } })], ctx)[0].cambios).toEqual([
      "Patente de un auto: sin patente → AB 123 CD",
    ]);
  });

  it("descarta cambios sin nada visible", () => {
    expect(armarHistorial([ev({ despues: { ...viaje, km_salida: 10 } })], ctx)).toEqual([]);
  });
});

describe("formatearMomento", () => {
  it("fecha y hora de Argentina", () => {
    expect(formatearMomento("2026-11-26T17:05:00Z")).toBe("26/11/2026 14:05");
  });
});
