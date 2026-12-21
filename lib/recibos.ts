// Recibo de pago: el número y el monto en letras, el mensaje para WhatsApp y el PDF (A4).
// No reemplaza la factura (ARCA): el PDF lo aclara al pie.
import { degrees, PDFDocument, type PDFPage, rgb, StandardFonts } from "pdf-lib";
import { textoPDF } from "./constancias";
import { formatearFecha, formatearPlata, type Moneda } from "./formato";

export type MedioPago = "transferencia" | "efectivo" | "cheque" | "otro";

export type DatosRecibo = {
  numero: number;
  empresa: string;
  cuit: string | null;
  emitido_en: string;
  fecha: string;
  cliente: string;
  monto_centavos: number;
  moneda: Moneda;
  medio: MedioPago;
  anulado: boolean;
  /** Sin origen ni destino si el viaje no estaba entregado al emitir (el link se puede reenviar). */
  /**
   * viaje_codigo («V-0012») viene en los recibos emitidos desde la numeración por empresa. Los de
   * antes solo tienen viaje (el número global de entonces): se muestran «Viaje #187» tal cual,
   * porque leído como código nuevo apuntaría a otro viaje.
   */
  aplicaciones: { viaje: number; viaje_codigo?: string | null; origen: string | null; destino: string | null; vehiculo: string | null; monto_centavos: number }[];
  a_favor_centavos: number;
};

const UNIDADES = [
  "cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

/** 0 a 99. Con `corto`, "uno" pasa a "un" (veintiún mil, treinta y un millones). */
function decenas(n: number, corto: boolean): string {
  if (n < 30) return corto && n === 1 ? "un" : corto && n === 21 ? "veintiún" : UNIDADES[n];
  const u = n % 10;
  return u === 0 ? DECENAS[Math.floor(n / 10)] : `${DECENAS[Math.floor(n / 10)]} y ${corto && u === 1 ? "un" : UNIDADES[u]}`;
}

/** 1 a 999 (0 da vacío). */
function centenas(n: number, corto: boolean): string {
  if (n === 0) return "";
  if (n === 100) return "cien";
  const c = Math.floor(n / 100);
  const r = n % 100;
  return [CENTENAS[c], r > 0 ? decenas(r, corto) : ""].filter(Boolean).join(" ");
}

function letras(n: number, corto: boolean): string {
  if (n === 0) return "cero";
  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  if (millones > 0) partes.push(millones === 1 ? "un millón" : `${letras(millones, true)} millones`);
  if (miles > 0) partes.push(miles === 1 ? "mil" : `${centenas(miles, true)} mil`);
  if (resto > 0) partes.push(centenas(resto, corto));
  return partes.join(" ");
}

/** Un entero en palabras, como se escribe en un recibo: 950000 → "novecientos cincuenta mil". */
export function enLetras(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`Número inválido: ${n}`);
  return letras(n, false);
}

/** "pesos novecientos cincuenta mil" / "dólares estadounidenses dos mil" / "pesos ciento veintitrés con 45/100". */
export function montoEnLetras(centavos: number, moneda: Moneda): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0) throw new Error(`El monto debe ser un entero en centavos: ${centavos}`);
  const entero = Math.floor(centavos / 100);
  const cts = centavos % 100;
  const nombre = moneda === "USD" ? "dólares estadounidenses" : "pesos";
  return `${nombre} ${enLetras(entero)}${cts > 0 ? ` con ${String(cts).padStart(2, "0")}/100` : ""}`;
}

/** Número del recibo con 4 cifras como mínimo: 12 → "0012". */
export const numeroRecibo = (n: number) => String(n).padStart(4, "0");

/** Cómo se pagó, listo para la frase "la suma de … en efectivo". */
export function textoMedio(medio: MedioPago): string {
  return { efectivo: "en efectivo", transferencia: "por transferencia", cheque: "con cheque", otro: "" }[medio];
}

/** "Juan Pérez (dueño del GT3)" → "Juan Pérez": lo de entre paréntesis es una aclaración interna. */
export const nombreSinAclaracion = (nombre: string) => nombre.replace(/\s*\([^)]*\)\s*$/, "").trim() || nombre.trim();

/** Mensaje para mandarle el recibo al cliente por WhatsApp. */
export function mensajeRecibo(d: { cliente: string; empresa: string; numero: number; montoCentavos: number; moneda: Moneda; link: string }): string {
  const nombre = nombreSinAclaracion(d.cliente);
  return `Hola ${nombre}, te escribo de ${d.empresa}. Te mando el recibo N° ${numeroRecibo(d.numero)} por ${formatearPlata(d.montoCentavos, d.moneda)}. ¡Gracias!\n${d.link}`;
}

/** «Viaje V-0012» (recibo nuevo) o «Viaje #187» (recibo emitido antes de la numeración por empresa, congelado). */
export function textoViajeRecibo(a: { viaje: number; viaje_codigo?: string | null }): string {
  return a.viaje_codigo ? `Viaje ${a.viaje_codigo}` : `Viaje #${a.viaje}`;
}

/** PDF (A4) del recibo. Si el pago se anuló, sale con la marca ANULADO. */
/**
 * Lo que dice el recibo, renglón por renglón. Lo usan el PDF y la pantalla de la app: así lo que
 * ve la transportista es exactamente lo que recibe el cliente.
 */
export function contenidoRecibo(d: DatosRecibo) {
  const plata = formatearPlata(d.monto_centavos, d.moneda);
  const medio = textoMedio(d.medio);
  return {
    titulo: `Recibo N° ${numeroRecibo(d.numero)}`,
    empresa: d.empresa,
    cuit: d.cuit ? `CUIT ${d.cuit}` : null,
    fecha: `Fecha del pago: ${formatearFecha(d.fecha)}`,
    frase: `Recibimos de ${nombreSinAclaracion(d.cliente)} la suma de ${plata} (${montoEnLetras(d.monto_centavos, d.moneda)})${medio ? ` ${medio}` : ""}.`,
    aplicaciones: d.aplicaciones.map((a) => ({
      texto: `${textoViajeRecibo(a)}${a.origen && a.destino ? ` (${a.origen} - ${a.destino})` : ""}${a.vehiculo ? ` · ${a.vehiculo}` : ""}`,
      monto: formatearPlata(a.monto_centavos, d.moneda),
    })),
    aFavor: d.a_favor_centavos > 0 ? { texto: "Queda a favor del cliente", monto: formatearPlata(d.a_favor_centavos, d.moneda) } : null,
    total: { texto: "Total recibido", monto: plata },
    anulado: d.anulado ? "Este pago fue anulado: el recibo no tiene validez." : null,
    pie: "Documento no válido como factura.",
  };
}

export async function generarPDFRecibo(d: DatosRecibo): Promise<Uint8Array> {
  const c = contenidoRecibo(d);
  const pdf = await PDFDocument.create();
  const n = numeroRecibo(d.numero);
  pdf.setTitle(`Recibo N° ${n}`);
  pdf.setAuthor(d.empresa);
  pdf.setCreator("TrakRoad");
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const gris = rgb(0.35, 0.4, 0.45);
  const azul = rgb(0.01, 0.41, 0.63);
  const M = 50;
  const ANCHO = 595;
  const paginas: PDFPage[] = [];
  let pagina = pdf.addPage([ANCHO, 842]);
  paginas.push(pagina);
  let y = 790;

  const nuevaHojaSiHaceFalta = (alto: number) => {
    if (y - alto < 80) {
      pagina = pdf.addPage([ANCHO, 842]);
      paginas.push(pagina);
      y = 790;
    }
  };
  const linea = (texto: string, o: { tam?: number; fuente?: typeof normal; color?: ReturnType<typeof rgb>; x?: number } = {}) => {
    const tam = o.tam ?? 11;
    const fuente = o.fuente ?? normal;
    const x = o.x ?? M;
    const ancho = ANCHO - M - x;
    const renglones: string[] = [];
    let renglon = "";
    for (const p of textoPDF(texto).split(" ")) {
      const prueba = renglon ? `${renglon} ${p}` : p;
      if (fuente.widthOfTextAtSize(prueba, tam) > ancho && renglon) {
        renglones.push(renglon);
        renglon = p;
      } else renglon = prueba;
    }
    renglones.push(renglon);
    for (const r of renglones) {
      nuevaHojaSiHaceFalta(tam + 7);
      pagina.drawText(r, { x, y, size: tam, font: fuente, color: o.color });
      y -= tam + 5;
    }
    y -= 2;
  };
  /** Renglón con el texto a la izquierda y el monto alineado a la derecha. */
  const conMonto = (texto: string, monto: string, o: { fuente?: typeof normal; tam?: number } = {}) => {
    const tam = o.tam ?? 11;
    const fuente = o.fuente ?? normal;
    const m = textoPDF(monto);
    const anchoMonto = fuente.widthOfTextAtSize(m, tam);
    nuevaHojaSiHaceFalta(tam + 7);
    const yMonto = y;
    const derecha = ANCHO - M;
    const xTexto = M + 12;
    // El texto se corta antes del monto para que no se pisen
    const disponible = derecha - anchoMonto - 16 - xTexto;
    let t = textoPDF(texto);
    if (fuente.widthOfTextAtSize(t, tam) > disponible) {
      while (t.length > 1 && fuente.widthOfTextAtSize(`${t}...`, tam) > disponible) t = t.slice(0, -1);
      t = `${t.trimEnd()}...`;
    }
    pagina.drawText(t, { x: xTexto, y, size: tam, font: fuente });
    pagina.drawText(m, { x: derecha - anchoMonto, y: yMonto, size: tam, font: fuente });
    y -= tam + 7;
  };

  linea(c.empresa, { tam: 18, fuente: negrita });
  if (c.cuit) linea(c.cuit, { color: gris });
  y -= 6;
  linea(c.titulo, { tam: 15, fuente: negrita, color: azul });
  linea(c.fecha, { color: gris });
  y -= 10;

  linea(c.frase, { tam: 12 });
  y -= 8;

  if (c.aplicaciones.length > 0) {
    linea("Corresponde a", { tam: 12, fuente: negrita });
    for (const a of c.aplicaciones) conMonto(a.texto, a.monto);
  }
  if (c.aFavor) conMonto(c.aFavor.texto, c.aFavor.monto);
  nuevaHojaSiHaceFalta(30);
  pagina.drawLine({ start: { x: M, y: y + 2 }, end: { x: ANCHO - M, y: y + 2 }, thickness: 0.8, color: gris });
  y -= 12;
  conMonto(c.total.texto, c.total.monto, { fuente: negrita, tam: 12 });

  if (c.anulado) {
    y -= 8;
    linea(c.anulado, { fuente: negrita, color: rgb(0.7, 0.1, 0.1) });
  }

  for (const p of paginas) {
    if (d.anulado) p.drawText("ANULADO", { x: 150, y: 400, size: 90, font: negrita, color: rgb(0.8, 0.1, 0.1), opacity: 0.25, rotate: degrees(30) });
    p.drawText(c.pie, { x: M, y: 54, size: 9, font: negrita, color: gris });
    p.drawText(textoPDF(`Generado con TrakRoad · ${d.empresa} · Recibo N° ${n}`), { x: M, y: 40, size: 8, font: normal, color: gris });
  }
  return pdf.save();
}
