// Lógica de viajes: estados, armado del viaje antes de guardarlo y avisos de
// disponibilidad. Funciones puras; la base vuelve a validar todo.

import { celularNuevo, MENSAJE_CELULAR } from "./cliente-nuevo";
import { parsearPlata, type ResultadoParseo } from "./cobros";
import { codigoViaje, formatearFecha, type Moneda } from "./formato";
import { mensajeFaltaIdentificacion, validarIdentificacion } from "./identificacion-auto";

export type EstadoViaje =
  | "programado"
  | "en_retiro"
  | "en_viaje"
  | "entregado"
  | "cerrado"
  | "reprogramado"
  | "cancelado";

const SIGUIENTE: Partial<Record<EstadoViaje, EstadoViaje>> = {
  programado: "en_retiro",
  reprogramado: "en_retiro",
  en_retiro: "en_viaje",
  en_viaje: "entregado",
  entregado: "cerrado",
};

const ANTERIOR: Partial<Record<EstadoViaje, EstadoViaje>> = {
  en_retiro: "programado",
  en_viaje: "programado", // "Empezó el viaje" salta directo a en viaje: deshacer vuelve a programado
  entregado: "en_viaje",
  cerrado: "entregado",
};

const TEXTO_AVANZAR: Partial<Record<EstadoViaje, string>> = {
  en_retiro: "Marcar en retiro",
  en_viaje: "Marcar en viaje",
  entregado: "Marcar entregado",
  cerrado: "Cerrar viaje",
};

export const NOMBRE_ESTADO: Record<EstadoViaje, string> = {
  programado: "Programado",
  en_retiro: "En retiro",
  en_viaje: "En viaje",
  entregado: "Entregado",
  cerrado: "Cerrado",
  reprogramado: "Reprogramado",
  cancelado: "Cancelado",
};

export const siguienteEstado = (estado: EstadoViaje) => SIGUIENTE[estado] ?? null;
export const estadoAnterior = (estado: EstadoViaje) => ANTERIOR[estado] ?? null;

export function textoAvanzar(estado: EstadoViaje): string | null {
  const siguiente = siguienteEstado(estado);
  return siguiente ? (TEXTO_AVANZAR[siguiente] ?? null) : null;
}

/** Se cancela solo un viaje que todavía no salió. Con pagos, se elige seña o a favor. */
export function puedeCancelar(estado: EstadoViaje) {
  return estado === "programado" || estado === "reprogramado" || estado === "en_retiro";
}

export function validarCapacidad(cantidad: number, capacidad: number, unidad: string): string | null {
  return cantidad > capacidad ? `${unidad} lleva hasta ${capacidad} ${capacidad === 1 ? "auto" : "autos"}.` : null;
}

/** Como parsearPlata, pero acepta $ 0 (un favor, un viaje propio). */
export function parsearPrecio(texto: string): ResultadoParseo {
  if (/^\s*(US)?\$?\s*0+(,0{1,2})?\s*$/i.test(texto)) return { ok: true, centavos: 0 };
  return parsearPlata(texto);
}

// -----------------------------------------------------------------------------
// Armado del viaje
// -----------------------------------------------------------------------------

export type AutoBorrador = {
  cliente_id: string | null;
  cliente_nuevo: { nombre: string; whatsapp: string } | null;
  vehiculo_id: string | null;
  marca: string;
  modelo: string;
  precio: string;
  /** "Se entrega en": ciudad o dirección donde se deja ESE auto (viajes con varias paradas). */
  entrega?: string;
  /** Fecha que pidió el cliente ("AAAA-MM-DD"; "" = sin fecha) y su margen en días. */
  fecha_deseada?: string;
  flexibilidad?: number;
  /** Patente y N.º de chasis: uno de los dos, o «Lo completo después». En un auto ya cargado, solo completan lo que le falta. */
  dominio?: string;
  chasis?: string;
  /** «Lo completo después»: se carga sin patente ni chasis a propósito (no se guarda; queda pendiente). */
  identificar_despues?: boolean;
  /** Auto ya cargado que ya tiene patente o chasis (lo calcula la pantalla y el servidor, de la base). */
  ya_identificado?: boolean;
};

export type ViajeBorrador = {
  origen: string;
  destino: string;
  tarifa_id: string | null;
  moneda: Moneda;
  fecha_salida: string;
  fecha_llegada: string | null;
  unidad_id: string | null;
  unidad_nombre: string;
  capacidad: number | null;
  chofer_id: string | null;
  notas: string;
  autos: AutoBorrador[];
};

export type ItemNuevo = {
  cliente_id?: string;
  cliente_nuevo?: { nombre: string; whatsapp: string | null };
  vehiculo_id?: string;
  /** Auto nuevo: marca y modelo (y patente o chasis). Auto ya cargado: solo patente o chasis para completarlo. */
  vehiculo?: { marca?: string; modelo?: string; dominio?: string; chasis?: string };
  /** Sin patente ni chasis a propósito («Lo completo después»). La base solo acepta el JSON true. */
  identificar_despues?: true;
  precio_centavos: number;
  entrega?: string;
  fecha_deseada?: string;
  flexibilidad_dias?: number;
};

export type ViajeArmado =
  | { ok: true; items: ItemNuevo[]; total: number; autosEnCero: number; /** Autos con «Lo completo después». */ sinIdentificar: number }
  | { ok: false; error: string };

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const normalizar = (texto: string) =>
  texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export const MAXIMO_ENTREGA = 120;

/** "  Bariloche,   Río Negro " → "Bariloche, Río Negro"; "" → null; más de 120 letras → false. */
export function limpiarEntrega(texto: string | null | undefined): string | null | false {
  const t = (texto ?? "").trim().replace(/\s+/g, " ");
  if (t === "") return null;
  return t.length > MAXIMO_ENTREGA ? false : t;
}

export const MAXIMO_FLEXIBILIDAD = 30;

/** Una fecha "AAAA-MM-DD" que existe en el calendario (no 30/02). */
export function esFechaReal(texto: string): boolean {
  if (!FECHA.test(texto)) return false;
  const [a, m, d] = texto.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Fecha que pidió el cliente: real y entre 2020 y 2100 (un año mal tipeado, 2062, igual pasa: avisa el rango). */
const esFechaPedidaValida = (texto: string) => esFechaReal(texto) && texto >= "2020-01-01" && texto <= "2100-12-31";

/** Fecha que pidió el cliente: null = sin fecha; o el error para mostrar (sin el prefijo del auto). */
export function validarPedido(
  fecha: string | null | undefined,
  flexibilidad: number | undefined,
): { ok: true; pedido: { fecha_deseada: string; flexibilidad_dias: number } | null } | { ok: false; error: string } {
  const f = (fecha ?? "").trim();
  if (f === "") return { ok: true, pedido: null };
  if (!esFechaPedidaValida(f)) return { ok: false, error: "revisá la fecha que pidió el cliente." };
  const margen = flexibilidad ?? 0;
  if (!Number.isInteger(margen) || margen < 0 || margen > MAXIMO_FLEXIBILIDAD) {
    return { ok: false, error: `el margen va de 0 a ${MAXIMO_FLEXIBILIDAD} días.` };
  }
  return { ok: true, pedido: { fecha_deseada: f, flexibilidad_dias: margen } };
}

const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;

/** "05/12/2026 (±2 días)". */
export function textoPedido(fecha: string, flexibilidad: number): string {
  const margen = flexibilidad === 0 ? "día exacto" : `±${flexibilidad} ${flexibilidad === 1 ? "día" : "días"}`;
  return `${ddmmaaaa(fecha)} (${margen})`;
}

/** Días entre dos fechas "AAAA-MM-DD" (b − a). */
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * Avisos (no bloquean) cuando el viaje sale fuera de lo que pidió algún cliente.
 * Los autos sin fecha o con datos inválidos no avisan nada.
 */
export function avisosFechaPedida(
  fechaSalida: string,
  autos: { cliente: string; fecha_deseada: string | null | undefined; flexibilidad: number | undefined }[],
): string[] {
  if (!esFechaReal(fechaSalida)) return [];
  const avisos: string[] = [];
  for (const a of autos) {
    const v = validarPedido(a.fecha_deseada, a.flexibilidad);
    if (!v.ok || !v.pedido) continue;
    const dif = diasEntre(v.pedido.fecha_deseada, fechaSalida);
    if (Math.abs(dif) <= v.pedido.flexibilidad_dias) continue;
    avisos.push(
      `${a.cliente} lo pidió para el ${textoPedido(v.pedido.fecha_deseada, v.pedido.flexibilidad_dias)} y el viaje sale ${dif < 0 ? "antes" : "después"}, el ${ddmmaaaa(fechaSalida)}.`,
    );
  }
  return [...new Set(avisos)];
}

/** Valida un auto del formulario y lo deja listo para la base. n: número de auto (para los mensajes). */
export function armarItem(a: AutoBorrador, n: number): { ok: true; item: ItemNuevo } | { ok: false; error: string } {
  const falla = (error: string) => ({ ok: false as const, error });
  const item: Partial<ItemNuevo> = {};

  if (a.cliente_id) {
    item.cliente_id = a.cliente_id;
  } else if (a.cliente_nuevo) {
    const nombre = a.cliente_nuevo.nombre.trim().replace(/\s+/g, " ");
    if (nombre === "") return falla(`Escribí el nombre del cliente nuevo (auto ${n}).`);
    // Igual que en «Nuevo cliente»: formato internacional, y sin 15 ni característica faltante
    // (un número así se guardaría mal y el recordatorio no llegaría).
    let whatsapp: string | null = null;
    if (a.cliente_nuevo.whatsapp.trim() !== "") {
      const celular = celularNuevo(a.cliente_nuevo.whatsapp);
      if ("error" in celular) return falla(`Auto ${n}: ${MENSAJE_CELULAR[celular.error]}`);
      whatsapp = celular.numero;
    }
    item.cliente_nuevo = { nombre, whatsapp };
  } else {
    return falla(`Elegí el cliente del auto ${n}.`);
  }

  const id = validarIdentificacion({ dominio: a.dominio, chasis: a.chasis });
  const identificacion = id.ok ? { ...(id.dominio && { dominio: id.dominio }), ...(id.chasis && { chasis: id.chasis }) } : {};
  if (a.vehiculo_id) {
    item.vehiculo_id = a.vehiculo_id;
    // Auto ya cargado: lo escrito solo completa lo que le falta (la base no pisa lo que tiene).
    if (!id.ok) return falla(`Auto ${n}: ${id.error}`);
    if (id.dominio || id.chasis) item.vehiculo = identificacion;
  } else {
    const marca = a.marca.trim();
    const modelo = a.modelo.trim();
    if (marca === "" || modelo === "") return falla(`Escribí marca y modelo del auto ${n}.`);
    if (!id.ok) return falla(`Auto ${n}: ${id.error}`);
    item.vehiculo = { marca, modelo, ...identificacion };
  }
  // Patente o chasis: obligatorios, salvo un auto ya cargado que los tenga o «Lo completo después».
  if (!a.ya_identificado && !id.dominio && !id.chasis) {
    if (!a.identificar_despues) return falla(mensajeFaltaIdentificacion(n));
    item.identificar_despues = true;
  }

  const precio = parsearPrecio(a.precio);
  if (!precio.ok) return falla(`Auto ${n}: ${precio.error}`);
  item.precio_centavos = precio.centavos;
  const entrega = limpiarEntrega(a.entrega);
  if (entrega === false) return falla(`Auto ${n}: el lugar de entrega es muy largo (hasta ${MAXIMO_ENTREGA} letras).`);
  if (entrega) item.entrega = entrega;
  const pedido = validarPedido(a.fecha_deseada, a.flexibilidad);
  if (!pedido.ok) return falla(`Auto ${n}: ${pedido.error}`);
  if (pedido.pedido) Object.assign(item, pedido.pedido);
  return { ok: true, item: item as ItemNuevo };
}

export function armarViaje(b: ViajeBorrador): ViajeArmado {
  const falla = (error: string): ViajeArmado => ({ ok: false, error });

  if (b.origen.trim() === "" || b.destino.trim() === "") return falla("Elegí la ruta o escribí origen y destino.");
  if (normalizar(b.origen) === normalizar(b.destino)) return falla("El origen y el destino son iguales.");
  if (!b.unidad_id) return falla("Elegí la unidad.");
  if (!FECHA.test(b.fecha_salida)) return falla("Revisá la fecha de salida.");
  if (b.fecha_llegada) {
    if (!FECHA.test(b.fecha_llegada)) return falla("Revisá la fecha de llegada.");
    if (b.fecha_llegada < b.fecha_salida) return falla("La llegada no puede ser antes de la salida.");
  }
  if (b.autos.length === 0) return falla("Agregá al menos un auto.");
  if (b.capacidad !== null) {
    const error = validarCapacidad(b.autos.length, b.capacidad, b.unidad_nombre);
    if (error) return falla(error);
  }

  const items: ItemNuevo[] = [];
  for (const [indice, a] of b.autos.entries()) {
    const item = armarItem(a, indice + 1);
    if (!item.ok) return falla(item.error);
    items.push(item.item);
  }

  return {
    ok: true,
    items,
    total: items.reduce((suma, i) => suma + i.precio_centavos, 0),
    autosEnCero: items.filter((i) => i.precio_centavos === 0).length,
    sinIdentificar: items.filter((i) => i.identificar_despues).length,
  };
}

// -----------------------------------------------------------------------------
// Avisos de disponibilidad (avisan, no impiden)
// -----------------------------------------------------------------------------

type ViajeAgenda = {
  numero: number;
  unidad_id: string | null;
  chofer_id: string | null;
  fecha_salida: string;
  fecha_llegada_estimada: string | null;
  estado: EstadoViaje;
};

type Bloqueo = {
  unidad_id: string | null;
  chofer_id: string | null;
  desde: string;
  hasta: string;
  motivo: "service" | "vtv" | "taller" | "franco" | "vacaciones" | "otro";
};

const MOTIVO: Record<Bloqueo["motivo"], string> = {
  service: "en service",
  vtv: "en la VTV",
  taller: "en el taller",
  franco: "de franco",
  vacaciones: "de vacaciones",
  otro: "bloqueado",
};

const seSuperponen = (desde1: string, hasta1: string, desde2: string, hasta2: string) =>
  desde1 <= hasta2 && desde2 <= hasta1;

export function avisosDisponibilidad(
  consulta: {
    unidad_id: string | null;
    unidad_nombre: string;
    chofer_id: string | null;
    chofer_nombre: string;
    desde: string;
    hasta: string;
  },
  viajes: ViajeAgenda[],
  bloqueos: Bloqueo[],
): string[] {
  const avisos: string[] = [];
  const { desde, hasta } = consulta;

  for (const v of viajes) {
    if (v.estado === "cancelado") continue;
    if (!seSuperponen(desde, hasta, v.fecha_salida, v.fecha_llegada_estimada ?? v.fecha_salida)) continue;
    const cuando = `${codigoViaje(v.numero)} (${formatearFecha(v.fecha_salida)})`;
    if (consulta.unidad_id && v.unidad_id === consulta.unidad_id) {
      avisos.push(`${consulta.unidad_nombre} ya tiene el viaje ${cuando}.`);
    }
    if (consulta.chofer_id && v.chofer_id === consulta.chofer_id) {
      avisos.push(`${consulta.chofer_nombre} ya maneja el viaje ${cuando}.`);
    }
  }

  for (const b of bloqueos) {
    if (!seSuperponen(desde, hasta, b.desde, b.hasta)) continue;
    const periodo = `${MOTIVO[b.motivo]} del ${formatearFecha(b.desde)} al ${formatearFecha(b.hasta)}`;
    if (consulta.unidad_id && b.unidad_id === consulta.unidad_id) avisos.push(`${consulta.unidad_nombre} está ${periodo}.`);
    if (consulta.chofer_id && b.chofer_id === consulta.chofer_id) avisos.push(`${consulta.chofer_nombre} está ${periodo}.`);
  }

  return avisos;
}

const CODIGO_VIAJE = /^\s*(?:viaje\s*)?(v\s*-?\s*|#\s*)?0*(\d{1,9})\s*$/i;

/**
 * Lo que escribe la persona en Buscar, leído como código de viaje: "V-12", "v12", "V-0012",
 * "#12", "12" o "Viaje #12" → 12 (null si no parece un código). Con "V" (soloActual) se busca
 * solo el número actual; con "#" o solo el número, también el número de antes de la numeración
 * por empresa (numero_anterior), para reconocer documentos viejos («#187»).
 */
export function numeroDeCodigo(texto: string): { numero: number; soloActual: boolean } | null {
  const m = CODIGO_VIAJE.exec(texto);
  if (!m) return null;
  const numero = Number(m[2]);
  if (numero <= 0) return null;
  return { numero, soloActual: (m[1] ?? "").trim().toLowerCase().startsWith("v") };
}

/** Para no crear dos veces el mismo cliente: "¿Es Juan Pérez (ficticio)?" */
export function clientesParecidos<T extends { nombre: string }>(texto: string, clientes: T[]): T[] {
  const palabras = normalizar(texto).split(/\s+/).filter((p) => p.length >= 3);
  if (palabras.length === 0) return [];
  return clientes.filter((c) => {
    const nombre = normalizar(c.nombre);
    return palabras.every((p) => nombre.includes(p));
  });
}
