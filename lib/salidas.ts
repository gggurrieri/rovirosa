// Próximas salidas con lugares libres (entrega 4). La base decide QUÉ salidas se publican, cuántos
// lugares quedan y qué pedidos ve cada uno (salidas_publicas, pedidos_lugar_oficina, lugares_viaje);
// acá solo se arman los textos. Funciones puras: sirven en el servidor, en el cliente y en las
// pruebas. Nada de plata en ningún texto.

import type { TonoChip } from "@/components/ui/Chip";
import { codigoViaje } from "./formato";
import { fechaCorta, localidadPublica } from "./seguimiento";

/** Una salida tal como la devuelve salidas_publicas (sin unidad, chofer, número, ids ni direcciones). */
export type SalidaPublica = {
  /** Referencia opaca (sale del token y del viaje); nunca el id. */
  clave: string;
  salida: string;
  origen: string | null;
  destino: string;
  /** 1, 2 o 3 (3 = «3 o más»). */
  lugares: number;
  ya_pediste: boolean;
};

/** «salio_sin_cargar»: aprobado, pero el viaje salió (o pasó la fecha) sin sus autos; ya no ocupa lugar. */
export type EstadoPedido =
  | "pendiente"
  | "vencido"
  | "aprobado"
  | "cargado"
  | "salio_sin_cargar"
  | "rechazado"
  | "cancelado"
  | "salida_cancelada";

/** Un pedido del cliente tal como lo devuelve salidas_publicas (sin motivo interno ni quién resolvió). */
export type PedidoPublico = {
  estado: EstadoPedido;
  lugares: number;
  salida: string;
  salida_pedida: string;
  origen: string | null;
  destino: string | null;
  pedido_el: string;
};

export type SalidasPublicas = { activa: boolean; horizonte: number; salidas: SalidaPublica[]; pedidos: PedidoPublico[] };

/** Motivos con los que pedir_lugar dice que no. */
export type MotivoPedido = "no_disponible" | "datos" | "ya_pediste" | "pendientes" | "espera" | "limite" | "no_entran";

/**
 * Una ciudad escrita por el cliente: solo letras (con tildes y ñ), espacios, punto, coma, guion y
 * apóstrofo, con un «número de nombre» opcional al principio («25 de Mayo», «Villa 9 de Julio»), y sin un
 * punto pegado a una letra (así no entra «alias pago.rovirosa.mp» ni un link).
 * La misma regla que ciudad_valida() en la base (migración 20270123000000).
 */
export const CIUDAD_PERMITIDA = /^((villa )?[0-9]{1,2} de )?[A-Za-zÀ-ÖØ-öø-ÿ .,'-]+$/i;
const PUNTO_PEGADO = /\.[A-Za-zÀ-ÖØ-öø-ÿ]/;
export const ciudadValida = (texto: string) => CIUDAD_PERMITIDA.test(texto) && !PUNTO_PEGADO.test(texto);

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

function diaSemana(iso: string): number | null {
  const p = SOLO_FECHA.exec(iso);
  return p ? new Date(Date.UTC(Number(p[1]), Number(p[2]) - 1, Number(p[3]))).getUTCDay() : null;
}

/** «jueves 14/01» (con el año si no es el de hoy). */
export function diaLargo(iso: string, hoy: string): string {
  const d = diaSemana(iso);
  return d === null ? iso : `${DIAS[d]} ${fechaCorta(iso, hoy)}`;
}

/** «Jueves 14/01»: el título de cada tarjeta. */
export function diaTitulo(iso: string, hoy: string): string {
  const t = diaLargo(iso, hoy);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** «jue 14/01»: para el push y las filas de la oficina. */
export function diaCorto(iso: string, hoy: string): string {
  const d = diaSemana(iso);
  return d === null ? iso : `${DIAS_CORTOS[d]} ${fechaCorta(iso, hoy)}`;
}

export const textoAutos = (n: number) => (n === 1 ? "1 auto" : `${n} autos`);
export const textoLugares = (n: number) => (n === 1 ? "1 lugar" : `${n} lugares`);

/** Chip de lugar: con 3 o más no se dice el número (no se publica cuánto carga el camión). */
export function chipLugares(lugares: number): { texto: string; tono: TonoChip } {
  if (lugares >= 3) return { texto: "Hay lugar", tono: "exito" };
  return { texto: `Lugar para ${textoAutos(Math.max(lugares, 1))}`, tono: "advertencia" };
}

/** Cuántos autos se pueden elegir en el formulario: de 1 a 4, sin pasarse de los libres que se ven. */
export function opcionesCantidad(lugares: number): number[] {
  const hasta = lugares >= 3 ? 4 : Math.max(1, Math.min(lugares, 4));
  return Array.from({ length: hasta }, (_, i) => i + 1);
}

/** «¿Más de 4? Escribile a …»: solo cuando se ve «Hay lugar» (puede que entren más). */
export const textoMasDeCuatro = (lugares: number, empresa: string) => (lugares >= 3 ? `¿Más de 4? Escribile a ${empresa}.` : null);

/** «Pilar → Córdoba»; sin origen público, «Hacia Córdoba». */
export function recorridoSalida(origen: string | null, destino: string | null): string {
  if (!destino) return origen ? `Desde ${origen}` : "Salida";
  return origen ? `${origen} → ${destino}` : `Hacia ${destino}`;
}

export const tituloSalidas = "Próximas salidas";
export const bajadaSalidas = (horizonte: number, empresa: string) =>
  `Salidas con lugar en los próximos ${horizonte} días. Pedí lugar y ${empresa} te confirma.`;
export const vacioSalidas = (horizonte: number) => `No hay salidas con lugar en los próximos ${horizonte} días.`;
export const vacioSalidasAyuda = (empresa: string) => `Escribile a ${empresa} y te dice cuándo sale la próxima.`;
export const ERROR_SALIDAS = "No pudimos cargar las próximas salidas. Probá de nuevo en un rato.";
export const notaPedido = (empresa: string) => `No queda reservado hasta que ${empresa} te lo confirme.`;
export const AYUDA_RETIRO = "Solo la ciudad. La dirección la coordinás después.";
export const AYUDA_DETALLE = "Solo marca y modelo, sin patentes ni datos personales.";
export const YA_PEDISTE_CHIP = "Ya pediste lugar · esperando confirmación";

export function mensajeExitoPedido(d: { lugares: number; salida: string; destino: string }, empresa: string, hoy: string): string {
  return `Listo, pediste lugar para ${textoAutos(d.lugares)} el ${diaLargo(d.salida, hoy)} hacia ${d.destino}. Cuando ${empresa} lo confirme, lo vas a ver acá.`;
}

/** Lo que ve el cliente cuando la base dice que no (los datos escritos se conservan). */
export function errorPedido(motivo: MotivoPedido | null, empresa: string, lugares: number): string {
  switch (motivo) {
    case "no_entran":
      return `En esta salida ya no entran ${textoAutos(lugares)}. Elegí menos o mirá otra fecha.`;
    case "no_disponible":
      return `Esta salida ya no tiene lugar. Mirá las otras fechas o escribile a ${empresa}.`;
    case "ya_pediste":
      return `Ya pediste lugar en esta salida. ${empresa} te va a confirmar.`;
    case "pendientes":
      return `Tenés 3 pedidos esperando confirmación. Esperá la respuesta o escribile a ${empresa}.`;
    case "espera":
      return "Esperá un minuto para pedir en otra salida.";
    case "limite":
      return `Ya mandaste varios pedidos. Esperá un rato o escribile a ${empresa}.`;
    case "datos":
      return "Revisá cuántos autos son y escribí la ciudad de retiro: solo el nombre, sin números ni links.";
    default:
      return `No pudimos mandar tu pedido. Probá de nuevo en un rato o escribile a ${empresa}.`;
  }
}

export type TarjetaPedido = {
  /** «2 autos · jueves 14/01 · Pilar → Córdoba». */
  titulo: string;
  chip: { texto: string; tono: TonoChip };
  texto: string;
  /** «La salida cambió al sábado 16/01.» (reprogramado), o null. */
  cambio: string | null;
};

/** Lo que muestra una tarjeta de «Tus pedidos de lugar». */
export function tarjetaPedido(p: PedidoPublico, empresa: string, hoy: string): TarjetaPedido {
  const titulo = `${textoAutos(p.lugares)} · ${diaLargo(p.salida, hoy)} · ${recorridoSalida(p.origen, p.destino)}`;
  const abierto = p.estado === "pendiente" || p.estado === "aprobado" || p.estado === "cargado";
  const cambio = abierto && p.salida !== p.salida_pedida ? `La salida cambió al ${diaLargo(p.salida, hoy)}.` : null;
  const base = { titulo, cambio };
  switch (p.estado) {
    case "pendiente":
      return { ...base, chip: { texto: "Esperando confirmación", tono: "advertencia" }, texto: `Pediste el ${fechaCorta(p.pedido_el, hoy)}.` };
    case "aprobado":
    case "cargado":
      return {
        ...base,
        chip: { texto: "Confirmado", tono: "exito" },
        texto: `Tenés ${textoLugares(p.lugares)}. ${empresa} te va a escribir para coordinar el retiro.`,
      };
    case "rechazado":
      return { ...base, chip: { texto: "No hubo lugar", tono: "neutro" }, texto: `Mirá otras fechas abajo o escribile a ${empresa}.` };
    case "salida_cancelada":
      return { ...base, chip: { texto: "Salida cancelada", tono: "neutro" }, texto: `Escribile a ${empresa} para ver otra fecha.` };
    case "cancelado":
      return { ...base, chip: { texto: "Reserva cancelada", tono: "neutro" }, texto: `Escribile a ${empresa} para ver otra fecha.` };
    case "salio_sin_cargar":
      return { ...base, chip: { texto: "La salida ya pasó", tono: "neutro" }, texto: `Si todavía necesitás lugar, escribile a ${empresa}.` };
    default:
      return {
        ...base,
        chip: { texto: "Sin respuesta", tono: "neutro" },
        texto: "La salida ya pasó. Si todavía necesitás lugar, pedí en otra fecha.",
      };
  }
}

// -----------------------------------------------------------------------------
// Oficina
// -----------------------------------------------------------------------------

/** Un pedido tal como lo devuelve pedidos_lugar_oficina. */
export type PedidoOficina = {
  id: string;
  estado: EstadoPedido;
  cliente_id: string;
  cliente: string;
  cliente_activo: boolean;
  whatsapp: string | null;
  lugares: number;
  /** Lugares de la reserva que todavía no se cargaron (0 si no está aprobado). */
  faltan: number;
  retiro: string;
  entrega: string | null;
  detalle: string | null;
  motivo: string | null;
  creado_en: string;
  resuelto_en: string | null;
  resuelto_por: string | null;
  cargado_en: string | null;
  viaje_id: string;
  viaje_numero: number | null;
  viaje_estado: string;
  salida: string;
  salida_pedida: string;
  /** El último día que la oficina le avisó al cliente (sin aviso todavía, el día que pidió). */
  salida_avisada: string;
  origen: string | null;
  destino: string | null;
  unidad: string | null;
  capacidad: number | null;
  ocupados: number;
  reservados: number;
  libres: number | null;
};

/** Lugares de un viaje (lugares_viaje). */
export type LugaresViaje = {
  activa: boolean;
  publicar: boolean;
  capacidad: number | null;
  ocupados: number;
  reservados: number;
  libres: number | null;
  sobrevendido: boolean;
  motivo: MotivoNoPublicada | null;
  /** Desde qué día se va a mostrar (si hoy está fuera del horizonte). */
  desde: string | null;
  /** Lo que ve el cliente (lo arma la base con las mismas funciones que su link); null si no se publica. */
  publico: VistaCliente | null;
};

/** Una salida como la ve el cliente: día y ciudades (localidad_salida en la base). */
export type VistaCliente = { salida: string; origen: string | null; destino: string | null };

/** Una fila de «Salidas que ven tus clientes» (salidas_vista_cliente). */
export type SalidaVistaCliente = VistaCliente & {
  viaje_id: string;
  numero: number | null;
  /** null: se publica. «destino»: quedó afuera porque el destino no parece una ciudad. */
  motivo: MotivoNoPublicada | null;
  /** El destino tal como está cargado (solo si quedó afuera por eso). */
  destino_cargado: string | null;
};

/** «El cliente ve: Pilar → Córdoba · jueves 14/01» (los mismos textos que la tarjeta de su link). */
export const textoElClienteVe = (v: VistaCliente, hoy: string) =>
  `El cliente ve: ${recorridoSalida(v.origen, v.destino)} · ${diaLargo(v.salida, hoy)}`;

export const MOTIVO_DESTINO = "No se muestra: el destino no parece una ciudad. Editá el destino y dejá solo la ciudad (por ejemplo «Córdoba»).";

export type MotivoNoPublicada = "no_encontrado" | "apagada" | "no_publicar" | "estado" | "hoy" | "lejos" | "sin_unidad" | "destino" | "service" | "sin_lugar";

export type FiltroPedidos = "pendientes" | "cargar" | "resueltos";
export const FILTROS_PEDIDOS: { valor: FiltroPedidos; texto: string }[] = [
  { valor: "pendientes", texto: "Pendientes" },
  { valor: "cargar", texto: "Para cargar" },
  { valor: "resueltos", texto: "Resueltos" },
];
export const filtroPedidos = (v: unknown): FiltroPedidos => (v === "cargar" || v === "resueltos" ? v : "pendientes");

export const VACIO_PEDIDOS = "No hay pedidos de lugar. Cuando un cliente pida lugar desde su link, aparece acá.";
export const ERROR_PEDIDOS = "No pudimos cargar los pedidos. Probá de nuevo.";

/** Chip del estado de un pedido en la oficina. */
export function chipEstadoOficina(p: Pick<PedidoOficina, "estado" | "faltan">): { texto: string; tono: TonoChip } {
  switch (p.estado) {
    case "pendiente":
      return { texto: "Esperando respuesta", tono: "advertencia" };
    case "aprobado":
      return { texto: "Reservado · falta cargar", tono: "info" };
    case "salio_sin_cargar":
      return { texto: "Salió sin cargar", tono: "neutro" };
    case "cargado":
      return { texto: "Cargado", tono: "exito" };
    case "rechazado":
      return { texto: "Rechazado", tono: "neutro" };
    case "cancelado":
      return { texto: "Reserva liberada", tono: "neutro" };
    case "salida_cancelada":
      return { texto: "Viaje cancelado", tono: "neutro" };
    default:
      return { texto: "Venció sin respuesta", tono: "neutro" };
  }
}

/** Destino para los textos: la ciudad si se puede sacar; si no, lo escrito. */
export const ciudadDestino = (destino: string | null) => localidadPublica(destino) ?? destino?.trim() ?? "";

/** «Retira en Pilar · Entrega en Córdoba». */
export function textoRetiroEntrega(retiro: string, entrega: string | null): string {
  return entrega ? `Retira en ${retiro} · Entrega en ${entrega}` : `Retira en ${retiro}`;
}

/** «V-0012 · jueves 14/01 · Pilar → Córdoba · Mosquito 1». */
export function textoSalidaOficina(p: Pick<PedidoOficina, "viaje_numero" | "salida" | "origen" | "destino" | "unidad">, hoy: string): string {
  return [
    p.viaje_numero !== null ? codigoViaje(p.viaje_numero) : null,
    diaLargo(p.salida, hoy),
    recorridoSalida(localidadPublica(p.origen) ?? p.origen, ciudadDestino(p.destino) || null),
    p.unidad,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** «5 de 9 ocupados · 2 reservados · 2 libres» (sin unidad: «Sin unidad asignada»). */
export function resumenLugares(l: Pick<LugaresViaje, "capacidad" | "ocupados" | "reservados" | "libres">): string {
  if (l.capacidad === null) return "Sin unidad asignada: asigná una para saber cuántos lugares quedan.";
  const partes = [`${l.ocupados} de ${l.capacidad} ocupados`];
  if (l.reservados > 0) partes.push(`${l.reservados} ${l.reservados === 1 ? "reservado" : "reservados"}`);
  partes.push(`${l.libres ?? 0} ${l.libres === 1 ? "libre" : "libres"}`);
  return partes.join(" · ");
}

/** «Si aprobás, queda 1.» / «quedan 3» / «no queda ninguno». */
export function textoSiApruebas(libres: number, lugares: number): string {
  const quedan = libres - lugares;
  if (quedan <= 0) return "Si aprobás, no queda ningún lugar.";
  return quedan === 1 ? "Si aprobás, queda 1." : `Si aprobás, quedan ${quedan}.`;
}

/** El pedido no entra con los libres de hoy: qué ofrecerle. */
export function textoNoEntra(libres: number, lugares: number): string {
  if (libres <= 0) return "No entra: no queda lugar. Escribile para ofrecerle otra fecha.";
  return `No entra: ${libres === 1 ? "queda 1 lugar" : `quedan ${libres} lugares`} y pide ${lugares}. Escribile para ofrecerle ${libres} u otra fecha.`;
}

export const entra = (p: Pick<PedidoOficina, "libres" | "lugares">) => p.libres !== null && p.libres >= p.lugares;

/** «Reservaste 2 lugares en V-0012. Falta cargar 1 auto y su precio.» (faltan: los que quedan de verdad). */
export const textoAprobado = (lugares: number, numero: number | null, faltan: number) =>
  `Reservaste ${textoLugares(lugares)}${numero !== null ? ` en ${codigoViaje(numero)}` : ""}. Falta cargar ${textoAutos(Math.max(faltan, 1))} y ${
    faltan > 1 ? "sus precios" : "su precio"
  }.`;

/** Al aprobar desde la fila, la base dijo que ya no estaba pendiente: otra persona lo resolvió. */
export function textoYaResuelto(nombre: string | null, resuelto: string | null): string {
  if (!nombre || !resuelto) return "Ya lo resolvió otra persona.";
  const hora = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(resuelto));
  return `Ya lo resolvió ${nombre} a las ${hora}.`;
}

/** Se cargan autos solo mientras el viaje no salió a retirar. */
export const puedeCargarAutos = (viajeEstado: string) => viajeEstado === "programado" || viajeEstado === "reprogramado";
export const NO_CARGAR_EN_RETIRO = "El viaje ya está en retiro: no se pueden sumar autos.";

export const AVISO_DESHACER = "El pedido vuelve a «Esperando respuesta» y el lugar queda libre. Si ya le avisaste al cliente, escribile.";

/** Por qué una salida prendida no se ve (null: se ve, o el interruptor está apagado). */
export function textoMotivoNoPublicada(motivo: MotivoNoPublicada | null, desde: string | null, hoy: string): string | null {
  switch (motivo) {
    case "apagada":
      return "No se muestra: «Próximas salidas» está apagada en Configuración → Funciones.";
    case "estado":
      return "No se muestra: el viaje ya salió o está cancelado.";
    case "hoy":
      return "No se muestra: sale hoy o ya salió.";
    case "lejos":
      return desde ? `Se va a mostrar desde el ${fechaCorta(desde, hoy)}.` : "Todavía falta para que se muestre.";
    case "sin_unidad":
      return "No se muestra: falta asignar unidad.";
    case "destino":
      return MOTIVO_DESTINO;
    case "service":
      return "No se muestra: la unidad está en service ese día.";
    case "sin_lugar":
      return "No se muestra: no queda lugar.";
    default:
      return null;
  }
}

export const AYUDA_PUBLICAR =
  "Los clientes con link de seguimiento ven el día, la ciudad y si hay lugar. Nunca la unidad, el chofer ni direcciones.";

// -----------------------------------------------------------------------------
// Respuesta por WhatsApp (la manda la oficina con un toque)
// -----------------------------------------------------------------------------

export type MotivoRechazo = "sin_lugar" | "ciudad" | "otro";
export const MOTIVOS_RECHAZO: { valor: MotivoRechazo; texto: string }[] = [
  { valor: "sin_lugar", texto: "Sin lugar" },
  { valor: "ciudad", texto: "No vamos a esa ciudad" },
  { valor: "otro", texto: "Otro motivo" },
];
export const motivoRechazo = (v: unknown): MotivoRechazo => (v === "ciudad" || v === "otro" ? v : "sin_lugar");
export const textoMotivoRechazo = (m: MotivoRechazo) => MOTIVOS_RECHAZO.find((x) => x.valor === m)?.texto ?? "Sin lugar";

/** "Concesionaria Norte (ficticia)" → "Concesionaria Norte". */
const saludo = (cliente: string) => cliente.replace(/\s*\([^)]*\)\s*$/, "").trim();

type DatosMensaje = { cliente: string; lugares: number; salida: string; destino: string | null; retiro: string; entrega: string | null; link: string };

const haciaDestino = (d: DatosMensaje, hoy: string) => {
  const ciudad = ciudadDestino(d.destino);
  return `el ${diaLargo(d.salida, hoy)}${ciudad ? ` hacia ${ciudad}` : ""}`;
};

export function mensajeAprobado(d: DatosMensaje, hoy: string): string {
  return `Hola ${saludo(d.cliente)}, te confirmo ${textoLugares(d.lugares)} para ${haciaDestino(d, hoy)}. Te escribo para coordinar el retiro en ${d.retiro}. También lo ves en tu link: ${d.link}`;
}

export function mensajeRechazo(motivo: MotivoRechazo, d: DatosMensaje, hoy: string): string {
  const s = haciaDestino(d, hoy);
  switch (motivo) {
    case "ciudad": {
      // En primera persona y sobre el destino que pidió (su entrega, o el de la salida)
      const destino = d.entrega?.trim() || ciudadDestino(d.destino);
      return `Hola ${saludo(d.cliente)}, ${destino ? `a ${destino}` : "a esa ciudad"} no estoy yendo por ahora. Fijate las otras salidas en tu link: ${d.link}`;
    }
    case "otro":
      return `Hola ${saludo(d.cliente)}, sobre tu pedido para ${s}: `;
    default:
      return `Hola ${saludo(d.cliente)}, para ${s} no me queda lugar. Fijate las otras salidas en tu link: ${d.link}`;
  }
}

/** Pedidos que todavía esperan algo del viaje: pendientes y reservas con lugares sin cargar. */
export const pedidosAbiertos = (pedidos: PedidoOficina[]) =>
  pedidos.filter((p) => p.estado === "pendiente" || (p.estado === "aprobado" && p.faltan > 0));

/** El viaje se reprogramó y el cliente todavía no se enteró: la salida no es el último día que sabe. */
export const cambioLaFecha = (p: Pick<PedidoOficina, "salida" | "salida_avisada">) => p.salida !== p.salida_avisada;

/**
 * Lo que se cae al cancelar el viaje (igual que el trigger cancelar_pedidos_de_viaje): todo pedido
 * pendiente, aunque ya figure «vencido», y toda reserva sin autos cargados. Para el mensaje, un
 * vencido cuenta como pedido y una reserva que salió sin cargar, como reserva.
 */
export function pedidosQueSeCancelan(pedidos: PedidoOficina[]): PedidoOficina[] {
  return pedidos
    .filter((p) => p.estado === "pendiente" || p.estado === "vencido" || ((p.estado === "aprobado" || p.estado === "salio_sin_cargar") && !p.cargado_en && p.faltan > 0))
    .map((p) => ({ ...p, estado: p.estado === "vencido" ? "pendiente" : p.estado === "salio_sin_cargar" ? "aprobado" : p.estado }));
}

/** Por qué no hay botón para avisarle: el cliente desactivado no tiene link; sin WhatsApp, lo ve en el link. */
export const textoSinAviso = (p: Pick<PedidoOficina, "cliente_activo">) =>
  p.cliente_activo ? "Sin WhatsApp cargado: lo ve en su link." : "Cliente desactivado: no tiene link ni recibe avisos.";

type DatosAviso = {
  cliente: string;
  estado: EstadoPedido;
  lugares: number;
  salida: string;
  salida_pedida: string;
  salida_avisada?: string;
  destino: string | null;
  entrega?: string | null;
};

/** Palabras que delatan un lugar privado o una dirección (la misma lista que localidad_salida en la base). */
const LUGAR_PRIVADO =
  /(^|[^a-z0-9_])(casa|club|country|barrio|lote|galpon|haras|autodromo|estancia|campo|chacra|quinta|deposito|taller|concesionaria|calle|avenida|av|ruta|km|piso|depto|local|predio|parque industrial|nave|establecimiento)(?![a-z0-9_])/;

/** La ciudad que se puede nombrar fuera de la oficina (como localidad_salida): sin lugares privados ni textos largos. */
export function localidadSalida(texto: string | null | undefined): string | null {
  const l = localidadPublica(texto);
  if (!l || l.length > 45 || l.split(/\s+/).length > 6) return null;
  const plano = l.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return LUGAR_PRIVADO.test(plano) ? null : l;
}

/** Hacia dónde va el aviso: la ciudad de entrega que pidió el cliente o la del viaje si se puede nombrar. */
const ciudadAviso = (d: DatosAviso) => d.entrega?.trim() || localidadSalida(d.destino);

/** Aviso al cliente de que su salida cambió de día (reserva o pedido todavía sin responder). */
export function mensajeCambioFecha(d: DatosAviso, hoy: string): string {
  const ciudad = ciudadAviso(d);
  const cambio = `la salida${ciudad ? ` hacia ${ciudad}` : ""} pasó del ${diaLargo(d.salida_avisada ?? d.salida_pedida, hoy)} al ${diaLargo(d.salida, hoy)}`;
  return d.estado === "aprobado"
    ? `Hola ${saludo(d.cliente)}, te aviso que ${cambio}. Tu reserva de ${textoLugares(d.lugares)} sigue en pie. Si la nueva fecha no te sirve, avisame.`
    : `Hola ${saludo(d.cliente)}, sobre tu pedido de lugar: ${cambio}. ¿Te sirve la nueva fecha?`;
}

/** Aviso al cliente de que la salida se canceló (su pedido o reserva se cae con el viaje). */
export function mensajeSalidaCancelada(d: Omit<DatosAviso, "salida_pedida">, hoy: string): string {
  const ciudad = ciudadAviso({ ...d, salida_pedida: d.salida });
  const que = d.estado === "aprobado" ? `tu reserva de ${textoLugares(d.lugares)}` : "tu pedido de lugar";
  return `Hola ${saludo(d.cliente)}, te aviso que se canceló la salida del ${diaLargo(d.salida, hoy)}${ciudad ? ` hacia ${ciudad}` : ""}, así que ${que} queda sin efecto. Si querés, vemos otra fecha.`;
}

export const SIN_WHATSAPP_CLIENTE = "No tiene WhatsApp cargado: la respuesta la va a ver en su link.";

/** «Pidió el 10/01 a las 21:14 desde su link» (hora de Buenos Aires). */
export function textoPidio(creado: string, hoy: string): string {
  const f = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(creado)).map((x) => [x.type, x.value]));
  return `Pidió el ${fechaCorta(`${p.year}-${p.month}-${p.day}`, hoy)} a las ${p.hour}:${p.minute} desde su link`;
}

/** Fecha del pedido en Buenos Aires ("AAAA-MM-DD"), para las columnas. */
export function fechaPedido(creado: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(creado));
}

/** Link de «Cargar autos»: abre la edición del viaje con el cliente y N renglones ya puestos. */
export const linkCargarAutos = (viaje: string, cliente: string, autos: number) =>
  `/viajes/${viaje}/editar?cargar=${encodeURIComponent(cliente)}&autos=${Math.max(1, Math.min(autos, 9))}`;
