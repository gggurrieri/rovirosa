// Constancia de entrega con firma: validaciones, agrupado de autos, mensajes de WhatsApp y PDF.
// Sin servicios pagos: el PDF se arma con pdf-lib en el servidor.

import { degrees, PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { formatearFecha, ZONA_HORARIA } from "./formato";

export type AutoAEntregar = {
  item_id: string;
  cliente_id: string;
  cliente: string;
  vehiculo: string | null;
  dominio: string | null;
  entrega: string;
  contacto: string | null;
  entregado: boolean;
  constancia: number | null;
};

/** Autos agrupados por cliente: una constancia es de un solo cliente (cada parada, en general). */
export function agruparPorCliente(autos: AutoAEntregar[]): { cliente_id: string; cliente: string; autos: AutoAEntregar[] }[] {
  const grupos = new Map<string, { cliente_id: string; cliente: string; autos: AutoAEntregar[] }>();
  for (const a of autos) {
    const g = grupos.get(a.cliente_id) ?? { cliente_id: a.cliente_id, cliente: a.cliente, autos: [] };
    g.autos.push(a);
    grupos.set(a.cliente_id, g);
  }
  return [...grupos.values()];
}

/** "30.123.456" o "30 123 456" → "30123456". null si no son 7 u 8 números. */
export function limpiarDNI(texto: string): string | null {
  const solo = texto.replace(/[\s.\-]/g, "");
  return /^\d{7,8}$/.test(solo) ? solo : null;
}

/** "30123456" → "30.123.456" (como figura en el documento). */
export function formatearDNI(dni: string): string {
  return dni.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * ¿Es un PNG de verdad y de tamaño razonable? (La base revisa lo mismo.) Sin esto, una firma
 * armada a mano podría dejar la constancia imposible de abrir.
 */
export function firmaValida(dataUrl: string): boolean {
  if (!dataUrl.startsWith("data:image/png;base64,") || dataUrl.length < 200 || dataUrl.length > 300_000) return false;
  try {
    const bin = atob(dataUrl.slice(22, 22 + 44));
    const b = (i: number) => bin.charCodeAt(i);
    const firmaPNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b(i) === x);
    const ihdr = bin.slice(12, 16) === "IHDR";
    const ancho = ((b(16) << 24) | (b(17) << 16) | (b(18) << 8) | b(19)) >>> 0;
    const alto = ((b(20) << 24) | (b(21) << 16) | (b(22) << 8) | b(23)) >>> 0;
    return firmaPNG && ihdr && ancho >= 1 && ancho <= 1200 && alto >= 1 && alto <= 600;
  } catch {
    return false;
  }
}

/** Sin caracteres de control (los saltos de línea solo en observaciones). */
const conControles = (t: string, saltos: boolean) => (saltos ? /[\u0001-\u0009\u000b-\u001f\u007f-\u009f]/ : /[\u0001-\u001f\u007f-\u009f]/).test(t);

export function validarEntrega(d: { items: string[]; nombre: string; dni: string; firma: string; observaciones?: string }): string | null {
  if (d.items.length === 0) return "Elegí al menos un auto.";
  if (d.items.length > 50) return "Demasiados autos en una entrega.";
  if (d.nombre.trim().replace(/\s+/g, " ").length < 3) return "Escribí el nombre y apellido de quien recibe.";
  if (conControles(d.nombre, false) || conControles(d.observaciones ?? "", true)) return "Hay caracteres raros en el nombre o las observaciones.";
  if (!limpiarDNI(d.dni)) return "Revisá el DNI: son 7 u 8 números.";
  if (!d.firma.startsWith("data:image/png;base64,") || d.firma.length < 200) return "Falta la firma de quien recibe.";
  if (d.firma.length > 300_000) return "La firma es demasiado grande. Borrala y firmá de nuevo.";
  if (!firmaValida(d.firma)) return "La firma no se pudo leer. Borrala y firmá de nuevo.";
  return null;
}

/** Mensaje para mandarle el link al chofer. */
export function mensajeChofer(d: { chofer: string | null; numero: number; origen: string; destino: string; link: string }): string {
  const saludo = d.chofer ? `Hola ${d.chofer.split(" ")[0]}` : "Hola";
  return `${saludo}, este es el link para las entregas del viaje #${d.numero} (${d.origen} → ${d.destino}). En cada entrega, marcá los autos, cargá nombre y DNI de quien recibe y que firme en la pantalla. Ahí mismo cargá los gastos (combustible, peajes, viáticos) con la foto del ticket:\n${d.link}`;
}

/** Mensaje para mandarle la constancia al cliente. */
export function mensajeCliente(d: { cliente: string; empresa: string; autos: string[]; link: string }): string {
  const nombre = d.cliente.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const que = d.autos.length === 1 ? `de tu ${d.autos[0]}` : `de tus ${d.autos.length} autos`;
  return `Hola ${nombre}, te escribo de ${d.empresa}. Te comparto la constancia de entrega ${que}, con la firma de quien lo recibió:\n${d.link}`;
}

export type DatosConstancia = {
  numero: number;
  empresa: string;
  cuit: string | null;
  fecha: string;
  entregado_en: string;
  viaje: number;
  origen: string;
  destino: string;
  unidad: string | null;
  chofer: string | null;
  cliente: string;
  receptor_nombre: string;
  receptor_dni: string;
  observaciones: string | null;
  firma: string;
  anulada?: boolean;
  autos: { vehiculo: string | null; dominio: string | null; vin: string | null; entrega: string }[];
};

export const horaConstancia = (iso: string) => new Intl.DateTimeFormat("es-AR", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/** Las fuentes estándar de PDF solo tienen letras latinas: "→" pasa a "-" y lo demás se saca. */
export const textoPDF = (t: string) => t.replace(/→/g, "-").replace(/[\r\n\t]+/g, " ").replace(/[^ -~ -ÿ]/g, "");

/** PDF de una página (A4) con la constancia, lista para mandar o imprimir. */
export async function generarPDF(d: DatosConstancia): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Constancia de entrega N° ${d.numero}`);
  pdf.setAuthor(d.empresa);
  pdf.setCreator("TrakRoad");
  const pagina = pdf.addPage([595, 842]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const gris = rgb(0.35, 0.4, 0.45);
  const azul = rgb(0.01, 0.41, 0.63);
  let y = 790;
  const M = 50;
  const linea = (texto: string, o: { tam?: number; fuente?: typeof normal; color?: ReturnType<typeof rgb>; x?: number } = {}) => {
    const tam = o.tam ?? 11;
    const fuente = o.fuente ?? normal;
    // Corta en renglones que entren en el ancho de la hoja
    const palabras = textoPDF(texto).split(" ");
    let renglon = "";
    const ancho = 595 - M - (o.x ?? M);
    for (const p of palabras) {
      const prueba = renglon ? `${renglon} ${p}` : p;
      if (fuente.widthOfTextAtSize(prueba, tam) > ancho && renglon) {
        pagina.drawText(renglon, { x: o.x ?? M, y, size: tam, font: fuente, color: o.color });
        y -= tam + 5;
        renglon = p;
      } else renglon = prueba;
    }
    pagina.drawText(renglon, { x: o.x ?? M, y, size: tam, font: fuente, color: o.color });
    y -= tam + 7;
  };

  linea(d.empresa, { tam: 18, fuente: negrita });
  if (d.cuit) linea(`CUIT ${d.cuit}`, { color: gris });
  y -= 6;
  linea(`Constancia de entrega N° ${d.numero}`, { tam: 15, fuente: negrita, color: azul });
  linea(`${formatearFecha(d.fecha)} a las ${horaConstancia(d.entregado_en)} hs`, { color: gris });
  y -= 6;
  linea(`Viaje #${d.viaje}: ${d.origen} → ${d.destino}`);
  linea(`Unidad: ${d.unidad ?? "-"} · Chofer: ${d.chofer ?? "-"}`, { color: gris });
  linea(`Cliente: ${d.cliente}`);
  y -= 8;

  linea(d.autos.length === 1 ? "Vehículo entregado" : `Vehículos entregados (${d.autos.length})`, { tam: 12, fuente: negrita });
  for (const a of d.autos) {
    const extra = [a.dominio && `dominio ${a.dominio}`, a.vin && `VIN ${a.vin}`].filter(Boolean).join(", ");
    linea(`- ${a.vehiculo ?? "Auto"}${extra ? ` (${extra})` : ""}`);
    linea(`Entregado en: ${a.entrega}`, { color: gris, x: M + 12 });
  }
  y -= 8;

  linea("Recibió conforme", { tam: 12, fuente: negrita });
  linea(`${d.receptor_nombre} · DNI ${formatearDNI(d.receptor_dni)}`);
  if (d.observaciones) d.observaciones.split(/\r?\n/).forEach((r, i) => linea(i === 0 ? `Observaciones: ${r}` : r));
  y -= 4;

  const firma = await pdf.embedPng(Buffer.from(d.firma.replace(/^data:image\/png;base64,/, ""), "base64"));
  const escala = Math.min(260 / firma.width, 110 / firma.height);
  const alto = firma.height * escala;
  pagina.drawImage(firma, { x: M, y: y - alto, width: firma.width * escala, height: alto });
  y -= alto + 4;
  pagina.drawLine({ start: { x: M, y }, end: { x: M + 260, y }, thickness: 0.8, color: gris });
  y -= 14;
  linea(`Firma de ${d.receptor_nombre}`, { tam: 10, color: gris });

  if (d.anulada) {
    pagina.drawText("ANULADA", { x: 150, y: 400, size: 90, font: negrita, color: rgb(0.8, 0.1, 0.1), opacity: 0.25, rotate: degrees(30) });
  }
  pagina.drawText(textoPDF(`Generada con TrakRoad · ${d.empresa} · Constancia N° ${d.numero}`), { x: M, y: 40, size: 8, font: normal, color: gris });
  return pdf.save();
}
