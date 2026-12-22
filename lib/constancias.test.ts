import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { agruparPorCliente, firmaValida, formatearDNI, fotosParaPDF, generarPDF, limpiarDNI, mailCliente, mensajeChofer, mensajeCliente, textoPDF, textoSalida, validarEntrega } from "./constancias";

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
    expect(t).toMatch(/^Hola Carlos, este es el link para las entregas del viaje V-0012 \(Buenos Aires → Mar del Plata\)/);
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

describe("mailCliente", () => {
  const base = { numero: 41, cliente: "Juan Pérez", empresa: "Rovirosa (demo)", autos: ["Audi R8 2024"], link: "https://trakroad.com.ar/constancia/abc", vence: "2027-03-22", remitente: "Rodrigo" };

  it("un auto: asunto con número y empresa, y el cuerpo completo", () => {
    const m = mailCliente(base);
    expect(m.asunto).toBe("Constancia de entrega N° 41 · Rovirosa (demo)");
    expect(m.cuerpo).toBe(
      [
        "Hola Juan Pérez,",
        "",
        "Te escribo de Rovirosa (demo). Te comparto la constancia de entrega de tu Audi R8 2024, con la firma de quien lo recibió:",
        "",
        "https://trakroad.com.ar/constancia/abc",
        "",
        "Podés verla o descargarla en PDF hasta el 22/03/2027.",
        "Cualquier consulta, respondé este mail.",
        "",
        "Saludos,",
        "Rodrigo",
        "Rovirosa (demo)",
      ].join("\n"),
    );
  });

  it("varios autos: no los lista, dice cuántos", () => {
    const m = mailCliente({ ...base, autos: ["A", "B", "C"] });
    expect(m.cuerpo).toContain("la constancia de entrega de tus 3 autos, con la firma");
    expect(m.cuerpo).not.toContain("A, B");
  });

  it("el saludo va sin la aclaración del nombre (como en WhatsApp)", () => {
    expect(mailCliente({ ...base, cliente: "Concesionaria Norte (ficticia)" }).cuerpo.split("\n")[0]).toBe("Hola Concesionaria Norte,");
  });

  it("sin remitente se omite ese renglón", () => {
    const m = mailCliente({ ...base, remitente: null });
    expect(m.cuerpo.endsWith("Saludos,\nRovirosa (demo)")).toBe(true);
    expect(mailCliente({ ...base, remitente: "   " }).cuerpo.endsWith("Saludos,\nRovirosa (demo)")).toBe(true);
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
  it("con patente y N.º de chasis también arma el PDF (el «º» entra en la fuente del PDF)", async () => {
    const bytes = await generarPDF({
      numero: 9, empresa: "Rovirosa (demo)", cuit: null, fecha: "2026-11-25", entregado_en: "2026-11-25T18:30:00Z",
      viaje: 12, origen: "Buenos Aires", destino: "Córdoba", unidad: null, chofer: null, cliente: "Norte",
      receptor_nombre: "Juan Pérez", receptor_dni: "30123456", observaciones: null, firma: FIRMA,
      autos: [{ vehiculo: "Porsche 911", dominio: "AB123CD", vin: "…392124", entrega: "Córdoba" }],
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    expect(textoPDF("N.º de chasis")).toBe("N.º de chasis");
  });
  it("el chasis tapado («…392124») se ve en el PDF como «...392124» (la fuente no tiene «…»)", () => {
    expect(textoPDF("N.º de chasis …392124")).toBe("N.º de chasis ...392124");
  });
  it("con fotos suma una página al final (y una foto rota no rompe la constancia)", async () => {
    const fotos = [
      { momento: "retiro" as const, angulo: "frente", nota: null, ruta: "a/frente-r.jpg" },
      { momento: "entrega" as const, angulo: "frente", nota: null, ruta: "a/frente-e.jpg" },
    ];
    const bytes = await generarPDF(
      {
        numero: 8, empresa: "Rovirosa (demo)", cuit: null, fecha: "2026-11-25", entregado_en: "2026-11-25T18:30:00Z",
        viaje: 12, origen: "Buenos Aires", destino: "Córdoba", unidad: null, chofer: null, cliente: "Norte",
        receptor_nombre: "Juan Pérez", receptor_dni: "30123456", observaciones: null, firma: FIRMA,
        autos: [{ vehiculo: "Audi R8", dominio: null, vin: null, entrega: "Córdoba", retirado_en: "2026-11-24T12:00:00Z", fotos }],
      },
      new Map([["a/frente-r.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0, 1, 2])]]),
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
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

describe("fotosParaPDF", () => {
  const f = (momento: "retiro" | "entrega", angulo: string, ruta: string) => ({ momento, angulo, nota: null, ruta });
  const auto = (fotos: ReturnType<typeof f>[]) => ({ vehiculo: "Auto", dominio: null, vin: null, entrega: "X", fotos });

  it("arma pares retiro/entrega por ángulo, con la última foto de cada uno, y los daños aparte", () => {
    const a = auto([f("retiro", "frente", "r1"), f("retiro", "frente", "r1b"), f("entrega", "frente", "e1"), f("entrega", "tablero", "e2"), f("retiro", "dano", "d1")]);
    const pesos = new Map(["r1", "r1b", "e1", "e2", "d1"].map((r) => [r, 100]));
    const { porAuto, omitidas } = fotosParaPDF([a], pesos);
    expect(porAuto[0].pares.map((p) => [p.angulo, p.retiro?.ruta, p.entrega?.ruta])).toEqual([
      ["frente", "r1b", "e1"],
      ["tablero", undefined, "e2"],
    ]);
    expect(porAuto[0].danos.map((d) => d.ruta)).toEqual(["d1"]);
    expect(omitidas).toBe(0);
  });

  it("corta por peso y cuenta las que no entraron", () => {
    const a = auto([f("retiro", "frente", "r1"), f("entrega", "frente", "e1"), f("retiro", "trasera", "r2")]);
    const { porAuto, omitidas } = fotosParaPDF([a], new Map([["r1", 600], ["e1", 600], ["r2", 600]]), 1000);
    expect(porAuto[0].pares[0].retiro?.ruta).toBe("r1");
    expect(porAuto[0].pares[0].entrega).toBeUndefined();
    expect(omitidas).toBe(2);
  });
});

describe("salida del viaje en el link del chofer", () => {
  it("dice «Sale el» si todavía no salió y «Salió el» si ya salió", () => {
    expect(textoSalida("2026-12-20", "2026-12-15")).toBe("Sale el 20/12/2026");
    expect(textoSalida("2026-12-15", "2026-12-15")).toBe("Sale hoy");
    expect(textoSalida("2026-12-10", "2026-12-15")).toBe("Salió el 10/12/2026");
  });
});
