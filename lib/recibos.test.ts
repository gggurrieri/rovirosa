import { describe, expect, it } from "vitest";
import { contenidoRecibo, type DatosRecibo, enLetras, generarPDFRecibo, mensajeRecibo, montoEnLetras, nombreSinAclaracion, numeroRecibo, textoMedio, textoViajeRecibo } from "./recibos";

describe("enLetras", () => {
  it.each([
    [0, "cero"],
    [1, "uno"],
    [16, "dieciséis"],
    [21, "veintiuno"],
    [22, "veintidós"],
    [31, "treinta y uno"],
    [100, "cien"],
    [101, "ciento uno"],
    [500, "quinientos"],
    [999, "novecientos noventa y nueve"],
    [1000, "mil"],
    [1001, "mil uno"],
    [2000, "dos mil"],
    [21000, "veintiún mil"],
    [31000, "treinta y un mil"],
    [100000, "cien mil"],
    [101000, "ciento un mil"],
    [950000, "novecientos cincuenta mil"],
    [1000000, "un millón"],
    [1250000, "un millón doscientos cincuenta mil"],
    [2500000, "dos millones quinientos mil"],
    [21000000, "veintiún millones"],
    [1000000000, "mil millones"],
  ])("%i → %s", (n, texto) => {
    expect(enLetras(n)).toBe(texto);
  });
});

describe("montoEnLetras", () => {
  it("pesos sin centavos", () => {
    expect(montoEnLetras(95000000, "ARS")).toBe("pesos novecientos cincuenta mil");
  });
  it("con centavos, como en un cheque", () => {
    expect(montoEnLetras(12345, "ARS")).toBe("pesos ciento veintitrés con 45/100");
    expect(montoEnLetras(5, "ARS")).toBe("pesos cero con 05/100");
  });
  it("dólares", () => {
    expect(montoEnLetras(200000, "USD")).toBe("dólares estadounidenses dos mil");
  });
  it("un solo peso o dólar", () => {
    expect(montoEnLetras(100, "ARS")).toBe("pesos uno");
  });
});

describe("numeroRecibo", () => {
  it("cuatro cifras como mínimo", () => {
    expect(numeroRecibo(12)).toBe("0012");
    expect(numeroRecibo(12345)).toBe("12345");
  });
});

describe("textoMedio", () => {
  it("nombra el medio en minúscula, listo para la frase", () => {
    expect(textoMedio("efectivo")).toBe("en efectivo");
    expect(textoMedio("transferencia")).toBe("por transferencia");
    expect(textoMedio("cheque")).toBe("con cheque");
    expect(textoMedio("otro")).toBe("");
  });
});

describe("nombreSinAclaracion", () => {
  it("saca la aclaración interna del final y deja el nombre", () => {
    expect(nombreSinAclaracion("Juan Pérez (dueño del GT3)")).toBe("Juan Pérez");
    expect(nombreSinAclaracion("Autos del Sur SA")).toBe("Autos del Sur SA");
    expect(nombreSinAclaracion("(sin nombre)")).toBe("(sin nombre)");
  });
});

describe("mensajeRecibo", () => {
  it("saluda por el nombre (sin la aclaración entre paréntesis) y dice número y monto", () => {
    const m = mensajeRecibo({ cliente: "Juan Pérez (ficticio)", empresa: "Rovirosa", numero: 12, montoCentavos: 95000000, moneda: "ARS", link: "https://x/recibo/abc" });
    expect(m).toBe("Hola Juan Pérez, te escribo de Rovirosa. Te mando el recibo N° 0012 por $ 950.000. ¡Gracias!\nhttps://x/recibo/abc");
  });
});

const base: DatosRecibo = {
  numero: 12,
  empresa: "Rovirosa (demo)",
  cuit: "30-12345678-9",
  emitido_en: "2026-11-24T15:00:00Z",
  fecha: "2026-11-24",
  cliente: "Juan Pérez",
  monto_centavos: 150000000,
  moneda: "ARS",
  medio: "efectivo",
  anulado: false,
  aplicaciones: [
    { viaje: 7, origen: "Buenos Aires", destino: "Córdoba", vehiculo: "Porsche 911 1990", monto_centavos: 100000000 },
    { viaje: 8, origen: "Rosario", destino: "Salta", vehiculo: null, monto_centavos: 40000000 },
  ],
  a_favor_centavos: 10000000,
};

describe("generarPDFRecibo", () => {
  it("arma un PDF", async () => {
    const pdf = await generarPDFRecibo(base);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
  });
  it("sin recorrido (viaje todavía no entregado) también sale", async () => {
    const pdf = await generarPDFRecibo({ ...base, aplicaciones: [{ viaje: 9, origen: null, destino: null, vehiculo: "Ferrari 488", monto_centavos: 100 }] });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
  });
  it("anulado, en dólares y sin aplicaciones también sale", async () => {
    const pdf = await generarPDFRecibo({ ...base, anulado: true, moneda: "USD", aplicaciones: [], a_favor_centavos: 0, cuit: null });
    expect(pdf.length).toBeGreaterThan(500);
  });
  it("con muchos autos pasa a otra hoja en lugar de salirse", async () => {
    const muchas = Array.from({ length: 60 }, (_, i) => ({ viaje: i + 1, origen: "A", destino: "B", vehiculo: "Auto", monto_centavos: 100 }));
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.load(await generarPDFRecibo({ ...base, aplicaciones: muchas }));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });
});

describe("contenidoRecibo", () => {
  it("arma los renglones que comparten el PDF y la pantalla", () => {
    const c = contenidoRecibo(base);
    expect(c.titulo).toMatch(/^Recibo N° \d{4}/);
    expect(c.frase.startsWith("Recibimos de ")).toBe(true);
    expect(c.aplicaciones).toHaveLength(base.aplicaciones.length);
    expect(c.total.texto).toBe("Total recibido");
    expect(c.anulado).toBeNull();
    expect(c.pie).toBe("Documento no válido como factura.");
  });
  it("anulado y con saldo a favor", () => {
    const c = contenidoRecibo({ ...base, anulado: true, a_favor_centavos: 5000 });
    expect(c.anulado).toContain("no tiene validez");
    expect(c.aFavor?.texto).toBe("Queda a favor del cliente");
  });
  it("sin recorrido: solo el viaje y el auto", () => {
    const c = contenidoRecibo({ ...base, aplicaciones: [{ viaje: 9, origen: null, destino: null, vehiculo: "Ferrari 488", monto_centavos: 100 }] });
    expect(c.aplicaciones[0].texto).toBe("Viaje #9 · Ferrari 488");
  });
  it("recibo nuevo: el viaje con su código (V-0012)", () => {
    const c = contenidoRecibo({ ...base, aplicaciones: [{ viaje: 12, viaje_codigo: "V-0012", origen: "Buenos Aires", destino: "Rosario", vehiculo: null, monto_centavos: 100 }] });
    expect(c.aplicaciones[0].texto).toBe("Viaje V-0012 (Buenos Aires - Rosario)");
  });
  it("recibo emitido antes de la numeración por empresa: «Viaje #187» tal cual (nunca V-0187, que sería otro viaje)", () => {
    expect(textoViajeRecibo({ viaje: 187 })).toBe("Viaje #187");
    expect(textoViajeRecibo({ viaje: 187, viaje_codigo: null })).toBe("Viaje #187");
    expect(textoViajeRecibo({ viaje: 12, viaje_codigo: "V-0012" })).toBe("Viaje V-0012");
  });
});
