// Constancia de entrega con firma: validaciones, agrupado de autos, mensajes de WhatsApp y PDF.
// Sin servicios pagos: el PDF se arma con pdf-lib en el servidor.

import { degrees, PDFDocument, type PDFFont, rgb, StandardFonts } from "pdf-lib";
import { codigoViaje, formatearFecha, ZONA_HORARIA } from "./formato";
import { textoIdentificacionConstancia } from "./identificacion-auto";

export type AutoAEntregar = {
  item_id: string;
  cliente_id: string;
  cliente: string;
  vehiculo: string | null;
  dominio: string | null;
  /** N.º de chasis: enmascarado («…234567») en el link del chofer, completo en la app. */
  chasis?: string | null;
  /** Tiene patente o chasis (sin eso no se puede entregar). */
  identificado?: boolean;
  entrega: string;
  contacto: string | null;
  entregado: boolean;
  constancia: number | null;
  /** Hora del retiro con fotos (link del chofer). */
  retirado_en?: string | null;
  /** Fotos ya subidas y sin confirmar (para retomar si se cortó). */
  fotos?: { id: string; momento: "retiro" | "entrega"; angulo: "frente" | "trasera" | "lateral_izq" | "lateral_der" | "tablero" | "dano" }[];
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

/** Cuándo sale el viaje, para el link del chofer: no dice «Salió» si todavía no salió. Fechas "AAAA-MM-DD". */
export function textoSalida(fechaSalida: string, hoy: string): string {
  if (fechaSalida === hoy) return "Sale hoy";
  return `${fechaSalida > hoy ? "Sale" : "Salió"} el ${formatearFecha(fechaSalida)}`;
}

/** Mensaje para mandarle el link al chofer. */

export function mensajeChofer(d: { chofer: string | null; numero: number; origen: string; destino: string; link: string }): string {
  const saludo = d.chofer ? `Hola ${d.chofer.split(" ")[0]}` : "Hola";
  return `${saludo}, este es el link para las entregas del viaje ${codigoViaje(d.numero)} (${d.origen} → ${d.destino}). Al cargar cada auto tocá Retirar y sacale las fotos. En cada entrega, sacale las fotos de nuevo, cargá nombre y DNI de quien recibe y que firme en la pantalla. Ahí mismo cargá los gastos (combustible, peajes, viáticos) con la foto del ticket:\n${d.link}`;
}

/** "Concesionaria Norte (ficticia)" → "Concesionaria Norte": la aclaración no va en el saludo. */
const nombreSaludo = (cliente: string) => cliente.replace(/\s*\([^)]*\)\s*$/, "").trim();
const queAutos = (autos: string[]) => (autos.length === 1 ? `de tu ${autos[0]}` : `de tus ${autos.length} autos`);

/** Mensaje para mandarle la constancia al cliente. */
export function mensajeCliente(d: { cliente: string; empresa: string; autos: string[]; link: string }): string {
  return `Hola ${nombreSaludo(d.cliente)}, te escribo de ${d.empresa}. Te comparto la constancia de entrega ${queAutos(d.autos)}, con la firma de quien lo recibió:\n${d.link}`;
}

/**
 * Mail para mandarle la constancia al cliente (se abre con mailto: desde la casilla del usuario,
 * sin servicio de mail). `vence`: hasta cuándo anda el link ("AAAA-MM-DD"). Sin remitente
 * (nombre del usuario), ese renglón no va.
 */
export function mailCliente(d: { numero: number; cliente: string; empresa: string; autos: string[]; link: string; vence: string; remitente: string | null }): {
  asunto: string;
  cuerpo: string;
} {
  const firma = ["Saludos,", d.remitente?.trim() || null, d.empresa].filter(Boolean);
  const cuerpo = [
    `Hola ${nombreSaludo(d.cliente)},`,
    "",
    `Te escribo de ${d.empresa}. Te comparto la constancia de entrega ${queAutos(d.autos)}, con la firma de quien lo recibió:`,
    "",
    d.link,
    "",
    `Podés verla o descargarla en PDF hasta el ${formatearFecha(d.vence)}.`,
    "Cualquier consulta, respondé este mail.",
    "",
    ...firma,
  ].join("\n");
  return { asunto: `Constancia de entrega N° ${d.numero} · ${d.empresa}`, cuerpo };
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
  autos: {
    vehiculo: string | null;
    dominio: string | null;
    /** N.º de chasis tapado: «…» y los últimos 6 (constancia_publica; la base lo llama vin, en la interfaz nunca «VIN»). */
    vin: string | null;
    entrega: string;
    retirado_en?: string | null;
    /** Fotos de retiro y entrega (la ruta en Storage; el servidor baja los archivos). */
    fotos?: FotoConstancia[];
  }[];
};

export type FotoConstancia = { momento: "retiro" | "entrega"; angulo: string; nota: string | null; ruta: string };

/** Hasta cuánto pesa lo que se mete en el PDF (Netlify devuelve hasta 6 MB). */
export const MAX_BYTES_FOTOS_PDF = 4_000_000;
const ORDEN_PDF = ["frente", "trasera", "tablero", "lateral_izq", "lateral_der"];
const NOMBRE_PDF: Record<string, string> = { frente: "Frente", trasera: "Trasera", tablero: "Tablero", lateral_izq: "Lateral izquierdo", lateral_der: "Lateral derecho", dano: "Daño" };

/**
 * Qué fotos entran en el PDF, en orden: por auto, de a pares retiro/entrega por ángulo y después
 * los daños. Si se pasan del peso, se cortan (el resto se ve en la app de la transportista).
 */
export function fotosParaPDF(autos: DatosConstancia["autos"], pesos: Map<string, number>, max = MAX_BYTES_FOTOS_PDF) {
  let total = 0;
  let omitidas = 0;
  const entra = (f: FotoConstancia | undefined) => {
    if (!f) return undefined;
    const p = pesos.get(f.ruta);
    if (p == null) return undefined;
    if (total + p > max) {
      omitidas++;
      return undefined;
    }
    total += p;
    return f;
  };
  const porAuto = autos.map((a) => {
    const fs = a.fotos ?? [];
    const ultima = (m: string, ang: string) => fs.filter((f) => f.momento === m && f.angulo === ang).at(-1);
    const pares = ORDEN_PDF.filter((ang) => ultima("retiro", ang) || ultima("entrega", ang)).map((ang) => ({
      angulo: ang,
      retiro: entra(ultima("retiro", ang)),
      entrega: entra(ultima("entrega", ang)),
    }));
    const danos = fs.filter((f) => f.angulo === "dano").map(entra).filter((f): f is FotoConstancia => Boolean(f));
    return { pares, danos };
  });
  return { porAuto, omitidas };
}

export const horaConstancia = (iso: string) => new Intl.DateTimeFormat("es-AR", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/** Las fuentes estándar de PDF solo tienen letras latinas: "→" pasa a "-" y lo demás se saca. */
export const textoPDF = (t: string) => t.replace(/→/g, "-").replace(/…/g, "...").replace(/[\r\n\t]+/g, " ").replace(/[^ -~ -ÿ]/g, "");

/** PDF (A4) con la constancia, lista para mandar o imprimir; con fotos, suma páginas al final. */
export async function generarPDF(d: DatosConstancia, archivos?: Map<string, Uint8Array>): Promise<Uint8Array> {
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
  linea(`Viaje ${codigoViaje(d.viaje)}: ${d.origen} → ${d.destino}`);
  linea(`Unidad: ${d.unidad ?? "-"} · Chofer: ${d.chofer ?? "-"}`, { color: gris });
  linea(`Cliente: ${d.cliente}`);
  y -= 8;

  linea(d.autos.length === 1 ? "Vehículo entregado" : `Vehículos entregados (${d.autos.length})`, { tam: 12, fuente: negrita });
  for (const a of d.autos) {
    const extra = textoIdentificacionConstancia(a.dominio, a.vin);
    linea(`- ${a.vehiculo ?? "Auto"}${extra ? ` (${extra})` : ""}`);
    linea(`Entregado en: ${a.entrega}`, { color: gris, x: M + 12 });
  }
  if (archivos && archivos.size > 0) linea("Fotos del estado al retirar y al entregar: en las páginas siguientes.", { color: gris, tam: 10 });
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
  if (archivos && archivos.size > 0) await paginasDeFotos(pdf, d, archivos, { normal, negrita, gris });
  return pdf.save();
}

/** Páginas con las fotos: retiro a la izquierda, entrega a la derecha, por ángulo. */
async function paginasDeFotos(
  pdf: PDFDocument,
  d: DatosConstancia,
  archivos: Map<string, Uint8Array>,
  f: { normal: PDFFont; negrita: PDFFont; gris: ReturnType<typeof rgb> },
) {
  const pesos = new Map([...archivos].map(([k, v]) => [k, v.length]));
  const { porAuto, omitidas } = fotosParaPDF(d.autos, pesos);
  const M = 50;
  const ANCHO = 240;
  const ALTO = 180;
  let pagina = pdf.addPage([595, 842]);
  let y = 790;
  const texto = (t: string, tam = 11, fuente = f.normal, color?: ReturnType<typeof rgb>, x = M) => {
    pagina.drawText(textoPDF(t), { x, y, size: tam, font: fuente, color });
  };
  const nuevaPagina = () => {
    pagina = pdf.addPage([595, 842]);
    y = 790;
  };
  const lugar = (alto: number) => {
    if (y - alto < 60) nuevaPagina();
  };
  const imagen = async (ruta: string | undefined, x: number, titulo: string) => {
    texto(titulo, 9, f.normal, f.gris, x);
    if (!ruta) {
      pagina.drawRectangle({ x, y: y - ALTO - 6, width: ANCHO, height: ALTO, borderColor: f.gris, borderWidth: 0.5, opacity: 0 });
      pagina.drawText("Sin foto", { x: x + ANCHO / 2 - 18, y: y - ALTO / 2 - 6, size: 10, font: f.normal, color: f.gris });
      return;
    }
    try {
      const img = await pdf.embedJpg(archivos.get(ruta)!);
      const escala = Math.min(ANCHO / img.width, ALTO / img.height);
      pagina.drawImage(img, { x, y: y - 6 - img.height * escala, width: img.width * escala, height: img.height * escala });
    } catch {
      pagina.drawText("No se pudo mostrar", { x, y: y - 20, size: 10, font: f.normal, color: f.gris });
    }
  };

  texto(`Estado de los vehículos · Constancia N° ${d.numero}`, 15, f.negrita);
  y -= 22;
  texto("Fotos sacadas por el chofer al retirar y al entregar cada vehículo.", 10, f.normal, f.gris);
  y -= 24;
  for (const [i, a] of d.autos.entries()) {
    const { pares, danos } = porAuto[i];
    if (pares.length === 0 && danos.length === 0) continue;
    lugar(ALTO + 50);
    const extra = a.dominio ? ` (dominio ${a.dominio})` : "";
    texto(`${a.vehiculo ?? "Vehículo"}${extra}`, 12, f.negrita);
    y -= 14;
    texto(`Retiro${a.retirado_en ? `: ${formatearFecha(new Date(a.retirado_en))} ${horaConstancia(a.retirado_en)} hs` : ""}`, 10, f.negrita, f.gris);
    texto(`Entrega: ${formatearFecha(d.fecha)} ${horaConstancia(d.entregado_en)} hs`, 10, f.negrita, f.gris, M + ANCHO + 15);
    y -= 16;
    for (const p of pares) {
      lugar(ALTO + 24);
      await imagen(p.retiro?.ruta, M, NOMBRE_PDF[p.angulo] ?? p.angulo);
      await imagen(p.entrega?.ruta, M + ANCHO + 15, NOMBRE_PDF[p.angulo] ?? p.angulo);
      y -= ALTO + 24;
    }
    for (let j = 0; j < danos.length; j += 2) {
      lugar(ALTO + 24);
      for (const [k, dn] of danos.slice(j, j + 2).entries()) {
        await imagen(dn.ruta, M + k * (ANCHO + 15), `Daño (${dn.momento}): ${dn.nota ?? "sin nota"}`.slice(0, 60));
      }
      y -= ALTO + 24;
    }
    y -= 6;
  }
  if (omitidas > 0) {
    lugar(20);
    texto(`${omitidas} foto${omitidas === 1 ? "" : "s"} más en el sistema de ${d.empresa}.`, 10, f.normal, f.gris);
  }
}
