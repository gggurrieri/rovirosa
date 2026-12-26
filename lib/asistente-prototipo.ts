import { corregir } from "@/lib/asistente-ortografia";
import { formatearPlata } from "@/lib/formato";
import type { TonoChip } from "@/components/ui";
import { hoyEnArgentina, sumarDias } from "@/lib/formato";
import { enlaceNuevoCliente, esPedidoCliente, interpretarPedidoCliente } from "./asistente-cliente";
import { MENSAJE_CELULAR } from "./cliente-nuevo";
import { esOrden, frase, interpretarOrden, textoFecha, UNIDADES, type Orden } from "./asistente-ordenes";

/**
 * Prototipo del asistente (docs/asistente-propuesta.md): respuestas FIJAS con datos de ejemplo,
 * sin IA y sin leer la base. Sirve para mostrarle la pantalla a un dueño y ver si la entiende y
 * la usaría antes de gastar en la API. Nada de esto son datos reales.
 */

export type Fila = { texto: string; monto?: string; chip?: { texto: string; tono: TonoChip }; boton?: string };

export type Respuesta = {
  clave: string;
  /** Una o dos oraciones: lo primero que lee el dueño. */
  resumen: string[];
  filas?: Fila[];
  /** Acción principal sugerida (en el prototipo no hace nada). */
  accion?: string;
  /** Datos armados para revisar (por ejemplo, el cliente nuevo). */
  datos?: { etiqueta: string; valor: string }[];
  /** Link real a una pantalla de la app (la persona revisa y guarda allá; el asistente no guarda). */
  enlace?: { texto: string; href: string };
  /** Asistente con IA: más de un link al detalle (siempre de una lista armada en el servidor). */
  enlaces?: { texto: string; href: string }[];
  /** Asistente con IA: de cuándo son los datos, o por qué respondió como la beta. */
  pie?: string;
  /**
   * Asistente con IA: cambio de estado de un viaje para confirmar con un toque. Lo arma el código con
   * datos de la base (nunca el texto del modelo) y la base lo registró: `id` es la propuesta.
   */
  propuesta?: { id: number; codigo: string; ruta: string; salida: string; desde: string; hacia: string; deshacible: boolean; href: string };
  /** Pregunta de vuelta con opciones, cuando la pregunta es ambigua. */
  opciones?: string[];
  /**
   * Orden lista para confirmar: el asistente nunca guarda solo. Opción A de la propuesta: al
   * confirmar se reserva la unidad (bloqueo del calendario) y el administrativo completa el viaje.
   */
  orden?: {
    detalle: { etiqueta: string; valor: string }[];
    confirmar: string;
    hecho: string;
    /** Solo las reservas: lo que queda como "Falta completar" en Viajes. */
    pedido?: { unidad: string; destino: string; sale: string; vuelve: string };
  };
};

const $ = (pesos: number) => formatearPlata(pesos * 100);

export const SUGERENCIAS = ["¿Quién me debe más?", "¿Qué viajes salen mañana?", "¿Quién me pagó esta semana?"] as const;

/** Órdenes de ejemplo: la primera choca con otro viaje (muestra alternativas), la segunda está libre. */
export const ORDENES = ["Agendá un viaje a Bariloche el lunes 14 con la Amarok", "Agendá un viaje a Mendoza el lunes 21 con la Amarok"] as const;

const NO_SE_GUARDO = "Es un prototipo: no se guardó nada.";

function reserva(clave: string, unidad: string, destino: string, sale: string, vuelve: string, extra?: string): Respuesta {
  const dias = Math.round((Date.parse(vuelve) - Date.parse(sale)) / 86_400_000) + 1;
  const nombre = unidad.replace(/^(el|la) /, "");
  return {
    clave,
    resumen: [`${unidad[0].toUpperCase()}${unidad.slice(1)} está libre${extra ?? ""}. ¿Te ${unidad.startsWith("el ") ? "lo" : "la"} reservo?`],
    orden: {
      detalle: [
        { etiqueta: "Unidad", valor: nombre },
        { etiqueta: "Destino", valor: destino },
        { etiqueta: "Sale", valor: textoFecha(sale) },
        { etiqueta: "Vuelve (aprox.)", valor: dias > 1 ? `${textoFecha(vuelve)} (${dias} días)` : `${textoFecha(vuelve)} (en el día)` },
      ],
      confirmar: `Reservar ${unidad}`,
      hecho: `Listo: ${unidad} quedó ${unidad.startsWith("el ") ? "reservado" : "reservada"} para ${destino}. Lo vas a ver en Viajes como «Falta completar»: ahí se cargan cliente, autos y precio. Es un prototipo: queda solo en este celular hasta que cierres la app.`,
      pedido: { unidad: nombre, destino, sale, vuelve },
    },
  };
}

const RESPUESTAS: Record<string, Respuesta> = {
  ambiguo: {
    clave: "ambiguo",
    resumen: ["Tenés dos clientes que se llaman parecido. ¿Cuál?"],
    opciones: ["¿Cuánto me debe Pérez Autos?", "¿Cuánto me debe Pérez Hnos.?"],
  },
  perezAutos: {
    clave: "perezAutos",
    resumen: [`Pérez Autos te debe ${$(1_850_000)} en 3 autos.`, "El más viejo se entregó el 02/11 (37 días)."],
    filas: [
      { texto: "Ford Mustang · 02/11", monto: $(850_000), chip: { texto: "Vencido", tono: "peligro" }, boton: "Ver viaje" },
      { texto: "BMW M3 · 10/11", monto: $(600_000), chip: { texto: "Vencido", tono: "peligro" }, boton: "Ver viaje" },
      { texto: "Audi RS3 · 01/12", monto: $(400_000), chip: { texto: "Pendiente", tono: "neutro" }, boton: "Ver viaje" },
    ],
    accion: "Recordar por WhatsApp",
  },
  perezHnos: {
    clave: "perezHnos",
    resumen: ["Pérez Hnos. no te debe nada.", `Su último pago fue el 28/11, ${$(720_000)}.`],
  },
  deuda: {
    clave: "deuda",
    resumen: [`Te deben ${$(4_310_000)} entre 4 clientes. ${$(2_650_000)} ya están vencidos.`, "Quien más te debe es Pérez Autos."],
    filas: [
      { texto: "Pérez Autos · 3 autos", monto: $(1_850_000), chip: { texto: "Vencido", tono: "peligro" }, boton: "Ver cliente" },
      { texto: "Classic Garage · 2 autos", monto: $(1_200_000), chip: { texto: "Vencido", tono: "peligro" }, boton: "Ver cliente" },
      { texto: "Concesionaria Norte · 1 auto", monto: $(860_000), chip: { texto: "Pendiente", tono: "neutro" }, boton: "Ver cliente" },
      { texto: "Martín Gómez · 1 auto", monto: $(400_000), chip: { texto: "Pendiente", tono: "neutro" }, boton: "Ver cliente" },
    ],
    accion: "Ver cobros vencidos",
  },
  viajes: {
    clave: "viajes",
    resumen: ["Mañana sale 1 viaje. La Amarok queda libre."],
    filas: [
      { texto: "Mosquito 1 · José C. Paz → Córdoba · 8 autos · Juan", chip: { texto: "Programado", tono: "neutro" }, boton: "Ver viaje" },
      { texto: "Mosquito 2 · vuelve de Rosario a la tarde", chip: { texto: "En viaje", tono: "info" }, boton: "Ver viaje" },
    ],
    accion: "Ver calendario",
  },
  cobros: {
    clave: "cobros",
    resumen: [`Esta semana te pagaron ${$(3_200_000)} en 4 pagos.`, `${$(1_100_000)} eran de autos que ya estaban vencidos.`],
    filas: [
      { texto: "Classic Garage · lunes 07/12", monto: $(1_100_000), chip: { texto: "Recuperado", tono: "exito" } },
      { texto: "Pérez Hnos. · martes 08/12", monto: $(720_000) },
      { texto: "Concesionaria Norte · martes 08/12", monto: $(980_000) },
      { texto: "Martín Gómez · miércoles 09/12", monto: $(400_000) },
    ],
    accion: "Ver cobros",
  },
  combustible: {
    clave: "combustible",
    resumen: [`En noviembre gastaste ${$(2_140_000)} en combustible, 12 % más que en octubre (${$(1_910_000)}).`, "El Mosquito 2 cargó 9 % más de lo esperado para sus kilómetros."],
    filas: [
      { texto: "Mosquito 1", monto: $(1_020_000), chip: { texto: "Normal", tono: "exito" } },
      { texto: "Mosquito 2", monto: $(890_000), chip: { texto: "9 % de más", tono: "advertencia" } },
      { texto: "Amarok", monto: $(230_000), chip: { texto: "Normal", tono: "exito" } },
    ],
    accion: "Ver gastos",
  },
  mantenimiento: {
    clave: "mantenimiento",
    resumen: ["Al Mosquito 2 le toca el service en 1.200 km, unos 2 viajes.", "El seguro de la Amarok vence el 20/12."],
    accion: "Ver mantenimiento",
  },
  ganancia: {
    clave: "ganancia",
    resumen: [`En noviembre facturaste ${$(9_800_000)} y gastaste ${$(5_350_000)}.`, `Te quedó una ganancia de ${$(4_450_000)} (45 %).`],
    filas: [
      { texto: "Facturado", monto: $(9_800_000) },
      { texto: "Gastos de viaje y choferes", monto: $(3_900_000) },
      { texto: "Costos fijos", monto: $(1_450_000) },
    ],
    accion: "Ver métricas",
  },
  viajeCobrado: {
    clave: "viajeCobrado",
    resumen: [`De este viaje te falta cobrar ${$(1_000_000)} de 2 autos.`, "Los otros 6 autos ya están cobrados."],
    filas: [
      { texto: "Ford Mustang · Pérez Autos", monto: $(850_000), chip: { texto: "Vencido", tono: "peligro" } },
      { texto: "Mini Cooper · Martín Gómez", monto: $(150_000), chip: { texto: "Parcial", tono: "advertencia" } },
    ],
    accion: "Recordar por WhatsApp",
  },
  pagoChofer: {
    clave: "pagoChofer",
    resumen: [
      `A Juan (chofer del Mosquito 1) le debés ${$(540_000)} al día de hoy.`,
      "Son 3 viajes entregados desde su último pago, el 30/11, al 12 % del precio de cada viaje.",
    ],
    filas: [
      { texto: "#7 · Buenos Aires → Córdoba · entregado 03/12", monto: $(228_000) },
      { texto: "#10 · Buenos Aires → Mendoza · entregado 06/12", monto: $(192_000) },
      { texto: "#11 · Buenos Aires → Rosario · entregado 08/12", monto: $(120_000) },
    ],
    accion: "Ver viajes de Juan",
  },
  retira: {
    clave: "retira",
    resumen: ["Retira Juan con el Mosquito 1, mañana a las 8 en José C. Paz."],
    accion: "Mandarle el link al chofer",
  },
  clienteDeuda: {
    clave: "clienteDeuda",
    resumen: [`Este cliente te debe ${$(1_850_000)} en 3 autos.`, `${$(1_450_000)} ya están vencidos.`],
    accion: "Recordar por WhatsApp",
  },
  ultimoPago: {
    clave: "ultimoPago",
    resumen: [`Su último pago fue el 28/11: ${$(720_000)} por transferencia.`, "Suele pagar a los 18 días de la entrega."],
  },
  ocupada: {
    clave: "ocupada",
    resumen: [
      "La Amarok está ocupada el lunes 14/12: vuelve de Rosario (viaje V-0012) el martes 15/12.",
      "Ida y vuelta a Bariloche son unos 4 días. Estas son las opciones libres más cercanas:",
    ],
    opciones: ["Reservar la Amarok del jueves 10/12 al domingo 13/12", "Reservar la Amarok del miércoles 16/12 al sábado 19/12", "Reservar el Mosquito 2 del lunes 14/12 al jueves 17/12"],
  },
  amarok10: reserva("amarok10", "la Amarok", "Bariloche", "2026-12-10", "2026-12-13"),
  amarok16: reserva("amarok16", "la Amarok", "Bariloche", "2026-12-16", "2026-12-19"),
  mosquito14: reserva("mosquito14", "el Mosquito 2", "Bariloche", "2026-12-14", "2026-12-17", " esos días (es un camión para 9 autos: conviene si se suma carga)"),
  bloqueo: {
    clave: "bloqueo",
    resumen: ["El Mosquito 1 está libre el viernes 11/12. ¿Lo bloqueo?"],
    orden: {
      detalle: [
        { etiqueta: "Unidad", valor: "Mosquito 1" },
        { etiqueta: "Día", valor: "viernes 11/12, todo el día" },
        { etiqueta: "Motivo", valor: "Sin motivo (lo podés agregar en el Calendario)" },
      ],
      confirmar: "Bloquear el Mosquito 1",
      hecho: `Listo: el Mosquito 1 quedó bloqueado el viernes 11/12. ${NO_SE_GUARDO}`,
    },
  },
  fueraDeTema: {
    clave: "fueraDeTema",
    resumen: ["Solo puedo responder sobre tus viajes, cobros, gastos y camiones."],
    opciones: [...SUGERENCIAS],
  },
  noSe: {
    clave: "noSe",
    resumen: ["Esa todavía no la sé responder en este prototipo.", "En la versión real voy a buscarla en tus viajes, cobros y gastos."],
    opciones: [...SUGERENCIAS],
  },
};

/**
 * Pantallas donde NO va el ícono flotante: formularios (el ícono taparía "Guardar" en el
 * celular), la firma de entrega y la pantalla del prototipo, que ya es el asistente.
 */
const SIN_ASISTENTE = [
  /^\/viajes\/nuevo$/,
  /^\/clientes\/nuevo$/,
  /^\/viajes\/[^/]+\/(editar|entregar)$/,
  /^\/cobros\/(nuevo|usar)$/,
  /^\/cobros\/pagos\//,
  /^\/calendario\/(bloquear|bloqueos\/)/,
  /^\/configuracion\/(empresa|combustible)$/,
  /^\/configuracion\/[^/]+\/[^/]+$/,
  /^\/mantenimiento\/[^/]+\/plan$/,
  /^\/mas\/(datos-cobro|usuarios|seguridad)$/,
  /^\/diseno\/asistente$/,
];

export function muestraAsistente(ruta: string): boolean {
  return !SIN_ASISTENTE.some((r) => r.test(ruta));
}

/** Sugerencias según la pantalla donde se abre el asistente flotante. */
export function sugerenciasPara(ruta: string): string[] {
  if (/^\/viajes\/[^/]+$/.test(ruta) && ruta !== "/viajes/nuevo") return ["¿Este viaje ya está cobrado?", "¿Quién retira?", "¿Quién me debe más?"];
  if (/^\/clientes\/[^/]+$/.test(ruta)) return ["¿Cuánto me debe este cliente?", "¿Cuándo pagó la última vez?", "¿Quién me debe más?"];
  if (ruta.startsWith("/cobros")) return ["¿Quién me pagó esta semana?", "¿Quién me debe más?", "¿Cuánto gané en noviembre?"];
  if (ruta.startsWith("/gastos") || ruta.startsWith("/mantenimiento"))
    return ["¿Cuánto gasté en combustible este mes?", "¿Cuándo le toca el service al Mosquito 2?", "¿Cuánto gané en noviembre?"];
  if (ruta.startsWith("/viajes") || ruta.startsWith("/calendario")) return [ORDENES[0], "¿Qué viajes salen mañana?", "Bloqueá el Mosquito 1 el viernes"];
  return [...SUGERENCIAS, ORDENES[0]];
}

/** Sin tildes, en minúscula y sin signos: para comparar palabras. */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** El orden importa: "¿cuánto me falta cobrar?" es deuda, "¿quién me pagó?" es cobros. */
const REGLAS: [RegExp, string][] = [
  [/\bperez\b.*\bhnos?\b|\bhermanos\b/, "perezHnos"],
  [/\bperez\b.*\bautos?\b/, "perezAutos"],
  [/\bperez\b/, "ambiguo"],
  [/\b(clima|lluvia|dolar|futbol|chiste|receta)\b/, "fueraDeTema"],
  [/\beste viaje\b/, "viajeCobrado"],
  [/\b(quien retira|retira|retiro)\b/, "retira"],
  [/\beste cliente\b.*\b(debe|deuda|saldo)/, "clienteDeuda"],
  [/\b(ultima vez|ultimo pago)\b/, "ultimoPago"],
  // Pagarle a un chofer: antes que "deuda" y "viajes" ("¿cuánto le debo al chofer?").
  [/\b(chofer|choferes|juan)\b.*\b(pag|liquid|sueldo|debo|deuda|cobra)|\b(pagarle|pagar|liquidar|liquidacion|sueldo|le debo)\b.*\b(chofer|choferes|juan)\b/, "pagoChofer"],
  [/\b(debe|deben|deuda|adeud|vencid|saldo|falta cobrar|me falta)/, "deuda"],
  [/\b(pago|pagaron|pagos|cobre|cobramos|cobraste|cobros|entro plata)/, "cobros"],
  [/\b(combustible|gasoil|diesel|nafta|litros)/, "combustible"],
  [/\b(service|mantenimiento|vtv|seguro|cubiertas|aceite|vence|vencimiento)/, "mantenimiento"],
  [/\b(gane|ganancia|gananci|ganamos|resultado|facture|facturacion|margen|gaste|gastos?)\b/, "ganancia"],
  // Solo preguntas de agenda: una palabra suelta como "chofer" no alcanza (mejor "no sé" que una
  // respuesta equivocada dicha con seguridad).
  [/\b(viajes?|sale|salen|semana que viene|libre|libres|ocupad[ao]s?)\b|\b(que|quien|donde)\b.*\b(camion|camiones|mosquito|amarok|chofer|choferes)\b/, "viajes"],
];

/** Las alternativas de la Amarok ocupada: se reconocen tal cual se ofrecen. */
const ALTERNATIVAS: Record<string, string> = Object.fromEntries(
  (RESPUESTAS.ocupada.opciones ?? []).map((o, i) => [normalizar(o), ["amarok10", "amarok16", "mosquito14"][i]]),
);

const EJEMPLOS_DESTINO = ["Córdoba", "Rosario", "Mendoza"];

/** Orden de agenda: pregunta lo que falta (de a una cosa) o arma la tarjeta para confirmar. */
function responderOrden(o: Orden, hoy: string): Respuesta {
  if (o.choque) {
    const { porDia, porNumero } = o.choque;
    return {
      clave: "ordenFecha",
      resumen: [`El ${+porNumero.slice(8, 10)} es ${textoFecha(porNumero).split(" ")[0]}. ¿Qué día sale?`],
      opciones: [frase({ ...o, fecha: porNumero }), frase({ ...o, fecha: porDia })],
    };
  }
  if (!o.destino) {
    return { clave: "ordenDestino", resumen: ["¿A dónde es el viaje?", "Decímelo o tocá uno de estos ejemplos."], opciones: EJEMPLOS_DESTINO.map((d) => frase({ ...o, destino: d })) };
  }
  if (!o.fecha) {
    const opciones = [1, 2, 3].map((n) => frase({ ...o, fecha: sumarDias(hoy, n) }));
    return { clave: "ordenFecha", resumen: [`¿Qué día sale el viaje a ${o.destino}?`], opciones };
  }
  if (!o.unidad) {
    const unidades = o.unidadAmbigua ? UNIDADES.filter((u) => u.includes("Mosquito")) : UNIDADES;
    return {
      clave: "ordenUnidad",
      resumen: [o.unidadAmbigua ? "Tenés dos camiones. ¿Cuál?" : `¿Con qué unidad va a ${o.destino}?`],
      opciones: unidades.map((u) => frase({ ...o, unidad: u })),
    };
  }
  // Ejemplo armado para mostrar las alternativas: la Amarok está ocupada el lunes 14/12.
  if (o.destino === "Bariloche" && o.unidad === "la Amarok" && o.fecha.endsWith("-12-14")) return RESPUESTAS.ocupada;
  return reserva("reserva", o.unidad, o.destino, o.fecha, sumarDias(o.fecha, o.dias - 1));
}

const EJEMPLO_CLIENTE = "Creá un cliente Tiberio con celular 11 6455-2139";

/** «Creá un cliente…»: arma los datos y el link a «Nuevo cliente»; si falta algo, lo pide. */
function responderCliente(pregunta: string): Respuesta {
  const { nombre, numeroEscrito, celular } = interpretarPedidoCliente(pregunta);
  if (!nombre) {
    return {
      clave: "clienteNombre",
      resumen: ["¿Cómo se llama el cliente nuevo?", `Escribime el nombre y su WhatsApp, por ejemplo: «${EJEMPLO_CLIENTE}».`],
      enlace: { texto: "Cargarlo a mano", href: enlaceNuevoCliente("") },
    };
  }
  if (!celular) {
    return {
      clave: "clienteWhatsApp",
      resumen: [`¿Cuál es el WhatsApp de ${nombre}?`, `Escribilo con la característica, por ejemplo: «Creá un cliente ${nombre} con celular 11 5555-1234».`],
      enlace: { texto: "Cargarlo sin WhatsApp", href: enlaceNuevoCliente(nombre) },
    };
  }
  if ("error" in celular) {
    return {
      clave: "clienteWhatsApp",
      resumen: [`No entendí bien el número ${numeroEscrito}.`, MENSAJE_CELULAR[celular.error]],
      enlace: { texto: "Revisarlo en «Nuevo cliente»", href: enlaceNuevoCliente(nombre, numeroEscrito) },
    };
  }
  return {
    clave: "clienteNuevo",
    resumen: ["Te armé el cliente nuevo.", "Revisalo y guardalo vos: hasta entonces no se guarda nada. Si ya existe uno con ese nombre, te aviso ahí."],
    datos: [
      { etiqueta: "Nombre", valor: nombre },
      { etiqueta: "WhatsApp", valor: celular.vista },
    ],
    enlace: { texto: "Revisar y guardar", href: enlaceNuevoCliente(nombre, celular.vista) },
  };
}

/** Elige la respuesta de ejemplo para lo que escribió o dictó el dueño. `hoy` es "AAAA-MM-DD". */
export function responder(pregunta: string, hoy: string = hoyEnArgentina()): Respuesta {
  const tal = normalizar(pregunta);
  if (!tal) return RESPUESTAS.noSe;
  if (ALTERNATIVAS[tal]) return RESPUESTAS[ALTERNATIVAS[tal]];
  if (tal === normalizar(ORDENES[0])) return RESPUESTAS.ocupada; // el ejemplo sugerido, en cualquier fecha
  const texto = corregir(tal); // "chofores" → "choferes"
  if (esPedidoCliente(tal) || esPedidoCliente(texto)) return responderCliente(pregunta);
  if (/\b(bloquea|bloquear|bloqueame)\b/.test(texto)) return RESPUESTAS.bloqueo;
  if (esOrden(texto, pregunta, hoy)) return responderOrden(interpretarOrden(texto, hoy), hoy);
  for (const [regla, clave] of REGLAS) {
    if (regla.test(texto)) return RESPUESTAS[clave];
  }
  return RESPUESTAS.noSe;
}
