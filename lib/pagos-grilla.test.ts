import { describe, expect, it } from "vitest";
import { aplicadoA, csvPagos, FILTROS_PAGOS_VACIOS, filtrosPagosAURL, filtrosPagosDesdeURL, totalPagos, type FilaPagoGrilla } from "./pagos-grilla";

const ID = "11111111-2222-4333-8444-555555555555";

const pago = (cambios: Partial<FilaPagoGrilla> = {}): FilaPagoGrilla => ({
  id: "p1",
  fecha: "2026-12-10",
  cliente_nombre: "Autos del Sur SA",
  monto_centavos: 150_000_00,
  moneda: "ARS",
  medio: "transferencia",
  titular: null,
  anulado_en: null,
  anulado_motivo: null,
  a_favor_centavos: 0,
  comprobante_path: null,
  aplicaciones: [{ viaje_numero: 12, cliente_nombre: "Autos del Sur SA", monto_centavos: 150_000_00, desaplicado: false }],
  ...cambios,
});

describe("filtros de pagos en la URL", () => {
  it("lee los filtros válidos e ignora lo inválido", () => {
    const f = filtrosPagosDesdeURL({ cliente: ID, desde: "2026-12-01", hasta: "2026-12-31", medio: "efectivo", anulados: "1", pagina: "3" });
    expect(f).toEqual({ cliente: ID, desde: "2026-12-01", hasta: "2026-12-31", medio: "efectivo", anulados: true, pagina: 3, fechasInvertidas: false });
    expect(filtrosPagosDesdeURL({ cliente: "x'; drop", desde: "ayer", medio: "bitcoin", pagina: "-2" })).toEqual(FILTROS_PAGOS_VACIOS);
  });

  it("ignora fechas que no existen y limita la página", () => {
    const f = filtrosPagosDesdeURL({ desde: "2026-13-45", hasta: "2026-02-30", pagina: "99999999999" });
    expect(f.desde).toBeNull();
    expect(f.hasta).toBeNull();
    expect(f.pagina).toBe(10_000);
    expect(filtrosPagosDesdeURL({ desde: "2028-02-29" }).desde).toBe("2028-02-29");
  });

  it("da vuelta las fechas si vienen al revés y lo avisa", () => {
    const f = filtrosPagosDesdeURL(new URLSearchParams("desde=2026-12-31&hasta=2026-12-01"));
    expect([f.desde, f.hasta, f.fechasInvertidas]).toEqual(["2026-12-01", "2026-12-31", true]);
  });

  it("escribe solo lo que no es por defecto (ida y vuelta)", () => {
    expect(filtrosPagosAURL(FILTROS_PAGOS_VACIOS)).toBe("");
    const f = filtrosPagosDesdeURL({ cliente: ID, medio: "cheque", anulados: "1" });
    expect(filtrosPagosAURL(f, { pagina: 2 })).toBe(`cliente=${ID}&medio=cheque&anulados=1&pagina=2`);
    expect(filtrosPagosDesdeURL(new URLSearchParams(filtrosPagosAURL(f)))).toEqual(f);
  });
});

describe("total cobrado", () => {
  it("suma por moneda y no cuenta los anulados", () => {
    const filas = [
      pago({ monto_centavos: 100_00 }),
      pago({ monto_centavos: 50_00 }),
      pago({ monto_centavos: 7_00, moneda: "USD" }),
      pago({ monto_centavos: 999_00, anulado_en: "2026-12-11T10:00:00Z" }),
    ];
    expect(totalPagos(filas)).toEqual({ ARS: 150_00, USD: 7_00 });
    expect(totalPagos([])).toEqual({});
  });
});

describe("a qué se aplicó", () => {
  it("lista los viajes y el saldo a favor", () => {
    expect(aplicadoA(pago())).toBe("V-0012");
    expect(
      aplicadoA(
        pago({
          a_favor_centavos: 200_000_00,
          aplicaciones: [
            { viaje_numero: 12, cliente_nombre: "x", monto_centavos: 1, desaplicado: false },
            { viaje_numero: 15, cliente_nombre: "x", monto_centavos: 1, desaplicado: true },
          ],
        }),
      ),
    ).toBe("V-0012 · a favor $ 200.000");
    expect(aplicadoA(pago({ aplicaciones: [], a_favor_centavos: 150_000_00 }))).toBe("a favor $ 150.000");
  });
});

describe("CSV de pagos para Excel", () => {
  it("tiene BOM, separador ; y montos que Excel puede sumar", () => {
    const csv = csvPagos([pago({ titular: "Juan Pérez", comprobante_path: "a/b.png" }), pago({ moneda: "USD", monto_centavos: 1_234_50 })]);
    const [encabezado, uno, dos] = csv.replace("﻿", "").split("\r\n");
    expect(csv.startsWith("﻿")).toBe(true);
    expect(encabezado).toBe("Fecha;Cliente;Monto $;Monto US$;Medio;Titular;Aplicado a;A favor $;A favor US$;Comprobante;Estado;Motivo de anulación");
    expect(uno).toBe("10/12/2026;Autos del Sur SA;150000;;Transferencia;Juan Pérez;V-0012;0;;Sí;Vigente;");
    expect(dos).toBe("10/12/2026;Autos del Sur SA;;1234,50;Transferencia;;V-0012;;0;No;Vigente;");
  });

  it("marca los anulados y neutraliza textos que Excel tomaría como fórmula", () => {
    const csv = csvPagos([pago({ cliente_nombre: "=HYPERLINK(1)", anulado_en: "2026-12-11T10:00:00Z", anulado_motivo: "Se cargó dos veces" })]);
    const fila = csv.split("\r\n")[1];
    expect(fila).toContain("'=HYPERLINK(1)");
    expect(fila.endsWith(";Anulado;Se cargó dos veces")).toBe(true);
  });
});
