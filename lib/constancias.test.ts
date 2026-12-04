import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { agruparPorCliente, firmaValida, formatearDNI, generarPDF, limpiarDNI, mensajeChofer, mensajeCliente, textoPDF, validarEntrega } from "./constancias";

// PNG de 1 × 1 válido, repetido en base64 solo para superar el largo mínimo no sirve: se usa uno real.
const PNG_1x1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const FIRMA = `data:image/png;base64,${PNG_1x1}`;
// PNG en blanco de 600 × 240, como sale del recuadro de firma
const FIRMA_LARGA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII=";
// PNG que dice medir 5000 × 5000 (armado a mano para tirar abajo el PDF)
const FIRMA_GIGANTE = `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAE4gAABOICAYAAABytg0kAAAAC0lEQVR42mNgQAcAABIAAeRVjecAAAAASUVORK5CYII=${"A".repeat(200)}`;

describe("DNI", () => {
  it("acepta 7 u 8 números con puntos o espacios", () => {
    expect(limpiarDNI("30.123.456")).toBe("30123456");
    expect(limpiarDNI(" 5 123 456 ")).toBe("5123456");
    expect(limpiarDNI("301234")).toBeNull();
    expect(limpiarDNI("301234567")).toBeNull();
    expect(limpiarDNI("30A23456")).toBeNull();
  });
  it("lo muestra con puntos", () => {
    expect(formatearDNI("30123456")).toBe("30.123.456");
    expect(formatearDNI("5123456")).toBe("5.123.456");
  });
});

describe("validarEntrega", () => {
  const ok = { items: ["a"], nombre: "Juan Pérez", dni: "30.123.456", firma: FIRMA_LARGA };
  it("pide autos, nombre, DNI y firma", () => {
    expect(validarEntrega(ok)).toBeNull();
    expect(validarEntrega({ ...ok, items: [] })).toMatch(/al menos un auto/);
    expect(validarEntrega({ ...ok, nombre: " J " })).toMatch(/nombre/);
    expect(validarEntrega({ ...ok, dni: "123" })).toMatch(/DNI/);
    expect(validarEntrega({ ...ok, firma: "" })).toMatch(/firma/);
    expect(validarEntrega({ ...ok, firma: `data:image/png;base64,${"A".repeat(300_001)}` })).toMatch(/demasiado grande/);
    expect(validarEntrega({ ...ok, nombre: "Juan\u0081Pérez" })).toMatch(/caracteres raros/);
    expect(validarEntrega({ ...ok, observaciones: "Rayón\nen la puerta" })).toBeNull();
    expect(validarEntrega({ ...ok, items: Array.from({ length: 51 }, (_, i) => String(i)) })).toMatch(/Demasiados/);
  });
  it("la firma tiene que ser un PNG de verdad y de tamaño razonable", () => {
    expect(firmaValida(FIRMA_LARGA)).toBe(true);
    expect(firmaValida(`data:image/png;base64,${"A".repeat(400)}`)).toBe(false);
    expect(firmaValida(FIRMA_GIGANTE)).toBe(false);
    expect(validarEntrega({ ...ok, firma: FIRMA_GIGANTE })).toMatch(/no se pudo leer/);
  });
});

describe("agruparPorCliente", () => {
  it("junta los autos de cada cliente", () => {
    const auto = (item_id: string, cliente_id: string) => ({ item_id, cliente_id, cliente: cliente_id.toUpperCase(), vehiculo: null, dominio: null, entrega: "X", contacto: null, entregado: false, constancia: null });
    const g = agruparPorCliente([auto("1", "a"), auto("2", "b"), auto("3", "a")]);
    expect(g.map((x) => [x.cliente, x.autos.map((a) => a.item_id)])).toEqual([["A", ["1", "3"]], ["B", ["2"]]]);
  });
});

describe("mensajes", () => {
  it("al chofer: el link y qué hacer en cada entrega", () => {
    const t = mensajeChofer({ chofer: "Carlos Gómez", numero: 12, origen: "Buenos Aires", destino: "Mar del Plata", link: "https://x/entrega/abc" });
    expect(t).toMatch(/^Hola Carlos, este es el link para las entregas del viaje #12 \(Buenos Aires → Mar del Plata\)/);
    expect(t).toContain("nombre y DNI de quien recibe");
    expect(t).toContain("gastos (combustible, peajes, viáticos) con la foto del ticket");
    expect(t.endsWith("https://x/entrega/abc")).toBe(true);
  });
  it("al cliente: sin la aclaración del nombre, con su auto o la cantidad", () => {
    expect(mensajeCliente({ cliente: "Concesionaria Norte (ficticia)", empresa: "Rovirosa", autos: ["Audi R8"], link: "L" })).toBe(
      "Hola Concesionaria Norte, te escribo de Rovirosa. Te comparto la constancia de entrega de tu Audi R8, con la firma de quien lo recibió:\nL",
    );
    expect(mensajeCliente({ cliente: "Ana", empresa: "R", autos: ["A", "B"], link: "L" })).toContain("de tus 2 autos");
  });
});

describe("generarPDF", () => {
  it("arma una página con la constancia y la firma", async () => {
    const bytes = await generarPDF({
      numero: 7, empresa: "Rovirosa (demo)", cuit: "30-12345678-9", fecha: "2026-11-25", entregado_en: "2026-11-25T18:30:00Z",
      viaje: 12, origen: "Buenos Aires", destino: "Mar del Plata", unidad: "Mosquito 2", chofer: "Chofer B", cliente: "Concesionaria Norte",
      receptor_nombre: "Juan Pérez", receptor_dni: "30123456", observaciones: "Rayón en puerta trasera izquierda, ya estaba al retirar",
      firma: FIRMA, autos: [{ vehiculo: "Audi R8 2024", dominio: "AF123BC", vin: null, entrega: "Concesionaria Norte, Av. Colón 1234" }],
    });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Constancia de entrega N° 7");
  });
  it("saca los caracteres que las fuentes del PDF no tienen", () => {
    expect(textoPDF("Buenos Aires → Córdoba 🚚")).toBe("Buenos Aires - Córdoba ");
    expect(textoPDF("Juan\u0081 Pérez\u0007")).toBe("Juan Pérez");
  });
});

describe("hora de la constancia", () => {
  it("va en formato de 24 horas y en hora argentina", async () => {
    const { horaConstancia } = await import("./constancias");
    expect(horaConstancia("2026-11-29T16:50:00Z")).toBe("13:50");
    expect(horaConstancia("2026-11-29T02:05:00Z")).toBe("23:05");
  });
});
