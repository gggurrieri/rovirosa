// Link de seguimiento del cliente (entrega 3): un link por cliente con sus autos en camino y los
// entregados de los últimos días. La base (seguimiento_publico) decide QUÉ sale; acá solo se arman
// los textos. Funciones puras: sirven en el servidor y en las pruebas.

import type { TonoChip } from "@/components/ui/Chip";
import { sumarDias, ZONA_HORARIA } from "./formato";
import { linkWhatsAppA, normalizarWhatsApp } from "./recordatorio";

export type EstadoSeguimiento = "programado" | "reprogramado" | "retirando" | "en_viaje" | "entregado";

/** Un auto tal como lo devuelve seguimiento_publico (sin precios, chofer, número de viaje ni direcciones). */
export type AutoSeguimiento = {
  vehiculo: string | null;
  /** Ya enmascarada por la base: «…3CD». */
  patente: string | null;
  /** Ya enmascarado por la base: «…392124» (solo si no hay patente). */
  chasis: string | null;
  estado: EstadoSeguimiento;
  salida: string;
  llegada: string | null;
  entregado: string | null;
  /** Solo la localidad (localidad_publica); null si no se pudo sacar sin publicar una dirección. */
  origen: string | null;
  destino: string | null;
  /** Token del link de la constancia, solo si está vigente y es de este cliente. */
  constancia: string | null;
};

export type Seguimiento = {
  empresa: string;
  whatsapp: string | null;
  /** Cuántos días se ven los entregados (dato de la empresa). */
  dias: number;
  mas: boolean;
  autos: AutoSeguimiento[];
};

/** Cuántos entregados se ven antes de «Ver N entregados más». */
export const ENTREGADOS_VISIBLES = 5;
export const MENSAJE_CONTACTO = "Hola, te escribo por mis autos.";
export const LINK_NO_DISPONIBLE = "Este link ya no está disponible.";
export const PEDI_UNO_NUEVO = "Pedile uno nuevo a la transportista que te lo mandó.";

const SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** «23/12» si es del año de hoy (en Argentina); si no, «28/12/2026». */
export function fechaCorta(iso: string, hoy: string): string {
  const p = SOLO_FECHA.exec(iso);
  if (!p) return iso;
  return p[1] === hoy.slice(0, 4) ? `${p[3]}/${p[2]}` : `${p[3]}/${p[2]}/${p[1]}`;
}

export type TarjetaAuto = {
  titulo: string;
  identificacion: string | null;
  chip: { texto: string; tono: TonoChip };
  /** «San Isidro → Córdoba»; null si no se sabe ninguno de los dos. */
  recorrido: string | null;
  /** Línea de fecha debajo del recorrido (null en los entregados). */
  fecha: string | null;
  /** Mostrar «Es estimada: si cambia, te avisamos.» (solo con una llegada estimada por venir). */
  aclaracion: boolean;
  acento: "ninguno" | "exito" | "advertencia";
};

/**
 * Lo que se ve del chasis (la misma regla que seguimiento_publico): «…» y los últimos 6; si tiene 6
 * o menos (autos de colección), los últimos 3, así nunca sale entero. Si ya viene enmascarado de la
 * base, queda igual.
 */
export function chasisVisible(chasis: string): string {
  if (chasis.startsWith("…")) return chasis;
  return `…${chasis.slice(chasis.length <= 6 ? -3 : -6)}`;
}

/** Patente parcial: «…» y los últimos 3 de la patente normalizada (lo que ya manda la base queda igual). */
export function patenteVisible(patente: string): string {
  if (patente.startsWith("…")) return patente;
  return `…${patente.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-3)}`;
}

/** «25 de Mayo», «Villa 9 de Julio»: la única forma en que una localidad puede llevar números (igual que la base). */
const FECHA_EN_NOMBRE =
  /^(villa )?([1-9]|[12][0-9]|3[01]) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)$/i;

/**
 * Solo la localidad de un origen o destino escrito a mano (la misma regla que localidad_publica en
 * la base): partes separadas por coma, sin vacías; 1 → esa, 2 → la segunda («calle número,
 * localidad»), 3 o más → la penúltima. Con un número (una calle con altura) o vacía, null; el único
 * número que pasa es el de una fecha en el nombre («25 de Mayo», «9 de Julio»).
 */
export function localidadPublica(texto: string | null | undefined): string | null {
  const partes = (texto ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const elegida = partes.length === 0 ? null : partes.length === 1 ? partes[0] : partes.length === 2 ? partes[1] : partes[partes.length - 2];
  return elegida && (!/\d/.test(elegida) || FECHA_EN_NOMBRE.test(elegida)) ? elegida : null;
}


/** «San Isidro → Córdoba», «A confirmar → Córdoba»; sin ninguno de los dos, null (no hay línea). */
export function textoRecorrido(origen: string | null, destino: string | null): string | null {
  const o = localidadPublica(origen);
  const d = localidadPublica(destino);
  if (!o && !d) return null;
  return `${o ?? "A confirmar"} → ${d ?? "A confirmar"}`;
}

/** «escribile a Rovirosa» si la empresa cargó su WhatsApp (hay botón); si no, «comunicate con Rovirosa». */
const paraSaberMas = (empresa: string, conWhatsApp: boolean) => `Para saber más, ${conWhatsApp ? "escribile a" : "comunicate con"} ${empresa}.`;

/**
 * Lo que muestra la tarjeta de un auto, según su estado y la fecha de hoy ("AAAA-MM-DD").
 * `conWhatsApp`: la empresa tiene WhatsApp de contacto (cambia el «Para saber más…» de las demoras).
 */
export function tarjetaAuto(a: AutoSeguimiento, hoy: string, empresa: string, conWhatsApp: boolean): TarjetaAuto {
  const comun = {
    titulo: a.vehiculo?.trim() || "Tu auto",
    identificacion: a.patente ? `Patente ${patenteVisible(a.patente)}` : a.chasis ? `Chasis ${chasisVisible(a.chasis)}` : null,
    recorrido: textoRecorrido(a.origen, a.destino),
  };
  const f = (d: string) => fechaCorta(d, hoy);
  const demorado = (fecha: string): TarjetaAuto => ({ ...comun, chip: { texto: "Demorado", tono: "advertencia" }, fecha, aclaracion: false, acento: "advertencia" });
  if (a.estado === "entregado" || a.entregado) {
    return { ...comun, chip: { texto: a.entregado ? `Entregado el ${f(a.entregado)}` : "Entregado", tono: "exito" }, fecha: null, aclaracion: false, acento: "exito" };
  }
  if (a.llegada && a.llegada < hoy) {
    return demorado(`Estaba estimada para el ${f(a.llegada)} y todavía no llegó. ${paraSaberMas(empresa, conWhatsApp)}`);
  }
  // Todavía no salió y la salida ya pasó: no se muestra «Sale el» con una fecha vieja
  if ((a.estado === "programado" || a.estado === "reprogramado") && a.salida < hoy) {
    return demorado(`Estaba previsto que saliera el ${f(a.salida)}. ${paraSaberMas(empresa, conWhatsApp)}`);
  }
  const llegada = `Llegada estimada: ${a.llegada ? f(a.llegada) : "a confirmar"}`;
  const aclaracion = a.llegada !== null;
  switch (a.estado) {
    case "programado":
      return { ...comun, chip: { texto: "Programado", tono: "neutro" }, fecha: `Sale el ${f(a.salida)} · ${llegada}`, aclaracion, acento: "ninguno" };
    case "reprogramado":
      return { ...comun, chip: { texto: "Nueva fecha", tono: "advertencia" }, fecha: `Nueva salida: ${f(a.salida)} · ${llegada}`, aclaracion, acento: "advertencia" };
    case "retirando":
      return { ...comun, chip: { texto: "Lo estamos retirando", tono: "info" }, fecha: llegada, aclaracion, acento: "ninguno" };
    default:
      return { ...comun, chip: { texto: "En viaje", tono: "info" }, fecha: llegada, aclaracion, acento: "ninguno" };
  }
}

/** «Entregados (últimos 30 días)»; con 1, «Entregados (último día)». */
export const tituloEntregados = (dias: number) => `Entregados (${dias === 1 ? "último día" : `últimos ${dias} días`})`;

/** Estados de viaje en los que un auto sin entregar sale en el seguimiento (igual que seguimiento_publico). */
const EN_CURSO = ["programado", "reprogramado", "en_retiro", "en_viaje"];

/**
 * Clientes de un viaje cuyo seguimiento muestra algún auto de ESTE viaje (la misma regla que
 * seguimiento_publico): cliente activo, auto no cancelado, viaje no cancelado, y sin entregar con el
 * viaje en curso, o entregado dentro de los últimos `dias`. Sin ninguno, no hay botón.
 */
export function clientesConSeguimiento(
  autos: { cliente_id: string; cliente_nombre: string; cancelado: boolean; fecha_entrega: string | null }[],
  estadoViaje: string,
  hoy: string,
  dias: number,
  activos: Set<string>,
): [string, string][] {
  if (estadoViaje === "cancelado") return [];
  const desde = sumarDias(hoy, -dias);
  const salen = autos.filter(
    (a) => !a.cancelado && activos.has(a.cliente_id) && (a.fecha_entrega === null ? EN_CURSO.includes(estadoViaje) : a.fecha_entrega >= desde),
  );
  return [...new Map(salen.map((a) => [a.cliente_id, a.cliente_nombre])).entries()];
}

/**
 * En camino ordenados por llegada estimada (los sin fecha al final, por salida) y entregados del
 * más nuevo al más viejo. La base ya los manda así; se ordena igual por si acaso.
 */
export function separarAutos(autos: AutoSeguimiento[]): { enCamino: AutoSeguimiento[]; entregados: AutoSeguimiento[] } {
  const entregado = (a: AutoSeguimiento) => a.estado === "entregado" || a.entregado !== null;
  const enCamino = autos
    .filter((a) => !entregado(a))
    .sort((x, y) => (x.llegada ?? "9999").localeCompare(y.llegada ?? "9999") || x.salida.localeCompare(y.salida));
  const entregados = autos.filter(entregado).sort((x, y) => (y.entregado ?? "").localeCompare(x.entregado ?? ""));
  return { enCamino, entregados };
}

const diaHora = new Intl.DateTimeFormat("es-AR", { timeZone: ZONA_HORARIA, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** «Actualizado el 22/12 a las 14:32» (hora de Buenos Aires). */
export function textoActualizado(ahora: Date): string {
  const p = Object.fromEntries(diaHora.formatToParts(ahora).map((x) => [x.type, x.value]));
  return `Actualizado el ${p.day}/${p.month} a las ${p.hour}:${p.minute}`;
}

export const textoEnCamino = (n: number) => `En camino (${n})`;

/** Hasta acá el nombre entra en una línea del botón a 375 px; más largo, el botón no lo repite. */
export const NOMBRE_EN_BOTON = 18;

/**
 * Botón «Escribirle a {empresa}» con el WhatsApp de la empresa; sin número que sirva, no hay botón.
 * Con un nombre largo dice «Escribir por WhatsApp» (el nombre ya está arriba de la página).
 */
export function botonContacto(empresa: string, whatsapp: string | null): { texto: string; href: string } | null {
  const numero = whatsapp ? normalizarWhatsApp(whatsapp) : null;
  if (!numero || !/^\+?\d{8,19}$/.test(whatsapp ?? "")) return null;
  const nombre = empresa.trim();
  const texto = nombre && nombre.length <= NOMBRE_EN_BOTON ? `Escribirle a ${nombre}` : "Escribir por WhatsApp";
  return { texto, href: linkWhatsAppA(numero, MENSAJE_CONTACTO) };
}

export const textoSinContacto = (empresa: string) => `Si tenés dudas, comunicate con ${empresa}.`;

export const linkSeguimiento = (base: string, token: string) => `${base}/seguimiento/${token}`;

/** "Concesionaria Norte (ficticia)" → "Concesionaria Norte": las aclaraciones no van en el saludo. */
const nombreSaludo = (cliente: string) => cliente.replace(/\s*\([^)]*\)\s*$/, "").trim();

/** «tu Porsche 911», «Porsche 911 y Ferrari F40», «A, B y C»; con más de 3 o alguno sin nombre, «tus 4 autos». */
export function listaAutos(autos: (string | null)[]): string {
  if (autos.length === 0) return "tus autos";
  const nombres = autos.map((a) => a?.trim()).filter((a): a is string => Boolean(a));
  if (nombres.length !== autos.length || nombres.length > 3) return autos.length === 1 ? "tu auto" : `tus ${autos.length} autos`;
  if (nombres.length === 1) return `tu ${nombres[0]}`;
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/** Mensaje de «📍 Mandar seguimiento» desde la ficha del cliente. */
export function mensajeSeguimientoFicha(d: { cliente: string; empresa: string; link: string; conSalidas?: boolean }): string {
  const salidas = d.conSalidas ? ", y las próximas salidas con lugar" : "";
  return `Hola ${nombreSaludo(d.cliente)}, te paso el link para seguir tus autos con ${d.empresa}:\n${d.link}\n\nAhí ves en qué anda cada uno y la fecha estimada de entrega${salidas}. Es el mismo link para todos tus viajes: guardalo.`;
}

/** Mensaje de «📍 Mandar seguimiento» desde el viaje (con los autos de ese cliente en el viaje). */
export function mensajeSeguimientoViaje(d: { cliente: string; empresa: string; autos: (string | null)[]; link: string }): string {
  return `Hola ${nombreSaludo(d.cliente)}, podés seguir ${listaAutos(d.autos)} en este link:\n${d.link}\n\nEs el mismo para todos tus viajes con ${d.empresa}: guardalo.`;
}
