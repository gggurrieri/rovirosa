/**
 * Propuestas del asistente (paso 1 de acciones): pasar un viaje a «en retiro» o «en viaje».
 * Funciones puras: qué cambios se proponen, cuáles se pueden deshacer desde el chat y cómo se elige el
 * viaje cuando la persona no dice el código. La base vuelve a controlar todo (registrar_propuesta_ia y
 * cambiar_estado_viaje).
 */
import { codigoViaje, formatearFecha } from "../formato";
import { type EstadoViaje, NOMBRE_ESTADO } from "../viajes";
import type { Enlace, Resultado } from "./resumenes";

export type HaciaPropuesta = "en_retiro" | "en_viaje";
/** Lo que puede pedir el modelo: «entregado» no se propone, se manda al viaje. */
export type EstadoPedido = HaciaPropuesta | "entregado";
export const ESTADOS_PEDIDOS: readonly EstadoPedido[] = ["en_retiro", "en_viaje", "entregado"];

// La misma lista que registrar_propuesta_ia (y un subconjunto de cambiar_estado_viaje).
const PERMITIDAS: Partial<Record<EstadoViaje, readonly HaciaPropuesta[]>> = {
  programado: ["en_retiro", "en_viaje"],
  reprogramado: ["en_retiro", "en_viaje"],
  en_retiro: ["en_viaje"],
};

export const puedeProponer = (desde: EstadoViaje, hacia: EstadoPedido): hacia is HaciaPropuesta =>
  hacia !== "entregado" && (PERMITIDAS[desde] ?? []).includes(hacia);

/** «Reprogramado → en retiro» no tiene vuelta en la base: esa tarjeta no ofrece «Deshacer». */
export const puedeDeshacer = (desde: EstadoViaje, hacia: HaciaPropuesta) => !(desde === "reprogramado" && hacia === "en_retiro");

/** Los viajes que se pueden mover desde el chat: los que no salieron y los que están en la ruta. */
const VIVOS: readonly EstadoViaje[] = ["programado", "reprogramado", "en_retiro", "en_viaje"];

export type ViajeCandidato = {
  id: string;
  numero: number;
  fecha_salida: string;
  origen: string;
  destino: string;
  estado: EstadoViaje;
};

/** La propuesta armada por código: es lo único que llega a la tarjeta (nunca el texto del modelo). */
export type Propuesta = {
  viaje_id: string;
  codigo: string;
  ruta: string;
  salida: string;
  desde: EstadoViaje;
  hacia: HaciaPropuesta;
  deshacible: boolean;
};

const sinAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Sin código: los viajes vivos cuyo destino u origen contiene lo que dijo la persona (sin acentos ni
 * mayúsculas). Primero los de destino; si hay alguno, solo esos («el de Mendoza» es el que va a Mendoza).
 */
export function candidatosPorLugar(viajes: readonly ViajeCandidato[], lugar: string): ViajeCandidato[] {
  const buscado = sinAcentos(lugar);
  if (buscado.length < 3) return [];
  const vivos = viajes.filter((v) => VIVOS.includes(v.estado));
  const porDestino = vivos.filter((v) => sinAcentos(v.destino).includes(buscado));
  const lista = porDestino.length ? porDestino : vivos.filter((v) => sinAcentos(v.origen).includes(buscado));
  return [...lista].sort((a, b) => (a.fecha_salida === b.fecha_salida ? a.numero - b.numero : a.fecha_salida < b.fecha_salida ? -1 : 1));
}

const ESTADO_TEXTO: Record<EstadoPedido, string> = { en_retiro: "En retiro", en_viaje: "En viaje", entregado: "Entregado" };
const rutaDe = (v: ViajeCandidato) => `${v.origen} → ${v.destino}`;
const enlaceViaje = (v: ViajeCandidato): Enlace => ({ texto: `Ver el ${codigoViaje(v.numero)}`, href: `/viajes/${v.id}` });

export type ResultadoPropuesta = Resultado & { propuesta?: Propuesta };

/**
 * Arma la respuesta para un pedido de cambio de estado. `viajes`: los que coinciden con lo que dijo la
 * persona (ya buscados por código o por lugar). `buscado`: lo que dijo, para los mensajes.
 */
export function armarPropuesta(viajes: readonly ViajeCandidato[], hacia: EstadoPedido, buscado: string): ResultadoPropuesta {
  const objetivo = ESTADO_TEXTO[hacia];
  if (viajes.length === 0) {
    return {
      datos: { encontrados: 0, aclaracion: `No hay un viaje «${buscado}» por salir ni en la ruta.` },
      resumen: [`No encontré un viaje «${buscado}» por salir ni en la ruta.`, "Decime el código, por ejemplo «V-0012»."],
      enlace: { texto: "Ver viajes", href: "/viajes" },
    };
  }
  if (viajes.length > 1) {
    const lista = viajes.slice(0, 5);
    return {
      datos: {
        encontrados: viajes.length,
        aclaracion: "Hay más de un viaje: pedile a la persona que diga el código.",
        viajes: lista.map((v) => ({ codigo: codigoViaje(v.numero), ruta: rutaDe(v), salida: formatearFecha(v.fecha_salida), estado: NOMBRE_ESTADO[v.estado] })),
      },
      resumen: [
        `Hay ${viajes.length} viajes «${buscado}». ¿Cuál pasa a ${objetivo}?`,
        ...lista.map((v) => `${codigoViaje(v.numero)}: ${rutaDe(v)}, sale el ${formatearFecha(v.fecha_salida)} (${NOMBRE_ESTADO[v.estado]})`),
      ],
      enlace: { texto: "Ver viajes", href: "/viajes" },
    };
  }
  const v = viajes[0];
  const codigo = codigoViaje(v.numero);
  const base = { codigo, ruta: rutaDe(v), estado_actual: NOMBRE_ESTADO[v.estado] };
  if (hacia === "entregado") {
    return {
      datos: { ...base, aclaracion: "La entrega se marca desde el viaje (con la firma y la fecha). La app agrega el botón." },
      resumen: [`La entrega del ${codigo} se marca desde el viaje, con la firma y la fecha.`, `${rutaDe(v)} · ahora: ${NOMBRE_ESTADO[v.estado]}`],
      enlace: { texto: `Ir al ${codigo}`, href: `/viajes/${v.id}` },
    };
  }
  if (v.estado === hacia) {
    return { datos: { ...base, aclaracion: `Ya está ${objetivo}.` }, resumen: [`El ${codigo} ya está ${objetivo}.`], enlace: enlaceViaje(v) };
  }
  if (!puedeProponer(v.estado, hacia)) {
    return {
      datos: { ...base, aclaracion: `Desde ${NOMBRE_ESTADO[v.estado]} no se puede pasar a ${objetivo}.` },
      resumen: [`El ${codigo} está ${NOMBRE_ESTADO[v.estado]}: no se puede pasar a ${objetivo} desde acá.`],
      enlace: enlaceViaje(v),
    };
  }
  return {
    datos: { ...base, estado_propuesto: objetivo, aclaracion: "La app muestra la propuesta con un botón «Confirmar». Todavía no cambió nada." },
    resumen: [`¿Paso el ${codigo} a ${objetivo}?`, `${rutaDe(v)} · sale el ${formatearFecha(v.fecha_salida)} · ahora: ${NOMBRE_ESTADO[v.estado]}`],
    enlace: enlaceViaje(v),
    propuesta: {
      viaje_id: v.id,
      codigo,
      ruta: rutaDe(v),
      salida: formatearFecha(v.fecha_salida),
      desde: v.estado,
      hacia,
      deshacible: puedeDeshacer(v.estado, hacia),
    },
  };
}
