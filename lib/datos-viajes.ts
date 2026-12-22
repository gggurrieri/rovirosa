// Consultas para cargar y seguir viajes. Como siempre, RLS filtra por empresa.

import type { TipoCancelacion } from "./entregas";
import { aCentavos, fallo } from "./datos";
import { hoyEnArgentina, type Moneda, sumarDias } from "./formato";
import type { EstadoCobro } from "./tablero";
import { crearClienteServidor } from "./supabase/server";
import type { ViajeOriginal } from "./edicion";
import type { EstadoViaje } from "./viajes";

export type Tarifa = { id: string; origen: string; destino: string; precio_base_centavos: number; moneda: Moneda };
export type Unidad = { id: string; nombre: string; capacidad_autos: number; chofer_habitual_id: string | null };
export type Chofer = { id: string; nombre: string };
export type Vehiculo = { id: string; cliente_id: string; marca: string; modelo: string; dominio: string | null; vin: string | null };
export type ViajeAgenda = {
  numero: number;
  origen: string;
  destino: string;
  unidad_id: string | null;
  chofer_id: string | null;
  fecha_salida: string;
  fecha_llegada_estimada: string | null;
  estado: EstadoViaje;
};
export type Bloqueo = {
  unidad_id: string | null;
  chofer_id: string | null;
  desde: string;
  hasta: string;
  motivo: "service" | "vtv" | "taller" | "franco" | "vacaciones" | "otro";
};

export type OpcionesViaje = {
  tarifas: Tarifa[];
  unidades: Unidad[];
  choferes: Chofer[];
  clientes: { id: string; nombre: string; whatsapp: string | null }[];
  vehiculos: Vehiculo[];
  agenda: ViajeAgenda[];
  bloqueos: Bloqueo[];
};

/** Todo lo que necesita el formulario de Nuevo viaje, en una sola ida a la base. */
export async function obtenerOpcionesViaje(): Promise<OpcionesViaje> {
  const supabase = await crearClienteServidor();
  const desde = sumarDias(hoyEnArgentina(), -60);
  const [tarifas, unidades, choferes, clientes, vehiculos, agenda, bloqueos] = await Promise.all([
    supabase.from("tarifas").select("id, origen, destino, precio_base_centavos, moneda").eq("activa", true).order("origen").order("destino"),
    supabase.from("unidades").select("id, nombre, capacidad_autos, chofer_habitual_id").eq("activa", true).order("nombre"),
    supabase.from("choferes").select("id, nombre").eq("activo", true).order("nombre"),
    supabase.from("clientes").select("id, nombre, whatsapp").order("nombre"),
    supabase.from("vehiculos").select("id, cliente_id, marca, modelo, dominio, vin").order("marca"),
    supabase
      .from("viajes")
      .select("numero, origen, destino, unidad_id, chofer_id, fecha_salida, fecha_llegada_estimada, estado")
      .gte("fecha_salida", desde)
      .neq("estado", "cancelado"),
    supabase.from("bloqueos_disponibilidad").select("unidad_id, chofer_id, desde, hasta, motivo").gte("hasta", desde).is("anulado_en", null),
  ]);
  for (const [que, r] of [
    ["las tarifas", tarifas],
    ["las unidades", unidades],
    ["los choferes", choferes],
    ["los clientes", clientes],
    ["los vehículos", vehiculos],
    ["la agenda", agenda],
    ["los bloqueos", bloqueos],
  ] as const) {
    if (r.error) fallo(que, r.error);
  }

  // Rutas más usadas primero (últimos 60 días): las frecuentes quedan a un toque.
  const usos = new Map<string, number>();
  for (const v of agenda.data ?? []) {
    const clave = `${v.origen}→${v.destino}`;
    usos.set(clave, (usos.get(clave) ?? 0) + 1);
  }
  const usoDe = (t: { origen: string; destino: string }) => usos.get(`${t.origen}→${t.destino}`) ?? 0;

  return {
    tarifas: (tarifas.data ?? [])
      .map((t) => ({ ...t, precio_base_centavos: aCentavos(t.precio_base_centavos) }))
      .sort((a, b) => usoDe(b) - usoDe(a)),
    unidades: unidades.data ?? [],
    choferes: choferes.data ?? [],
    clientes: clientes.data ?? [],
    vehiculos: vehiculos.data ?? [],
    agenda: (agenda.data ?? []).map((v) => ({ ...v, numero: Number(v.numero) })),
    bloqueos: bloqueos.data ?? [],
  };
}

export async function existeViaje(id: string): Promise<boolean> {
  const supabase = await crearClienteServidor();
  const { count, error } = await supabase.from("viajes").select("id", { count: "exact", head: true }).eq("id", id);
  if (error) fallo("el viaje", error);
  return (count ?? 0) > 0;
}

export type AutoDelViaje = {
  item_id: string;
  cliente_id: string;
  cliente_nombre: string;
  vehiculo: string | null;
  moneda: Moneda;
  precio_centavos: number;
  cobrado_centavos: number;
  saldo_centavos: number;
  estado_cobro: EstadoCobro;
  vencido: boolean;
  fecha_entrega: string | null;
  /** "Se entrega en" (null = el destino del viaje). */
  entrega: string | null;
  /** Fecha que pidió el cliente y su margen en días. */
  fecha_deseada: string | null;
  flexibilidad: number;
  /** El vehículo y su patente y N.º de chasis (normalizados; null = sin cargar). */
  vehiculo_id: string | null;
  dominio: string | null;
  chasis: string | null;
};

export type DetalleViaje = {
  id: string;
  numero: number;
  /** Número global de antes de la numeración por empresa (20270119): solo en pantallas internas. */
  numero_anterior: number | null;
  fecha_salida: string;
  fecha_llegada_estimada: string | null;
  origen: string;
  destino: string;
  estado: EstadoViaje;
  notas: string | null;
  unidad_id: string | null;
  chofer_id: string | null;
  unidad: string | null;
  chofer: string | null;
  /** Solo en viajes cancelados (los cancelados antes del 03/01/2027 no tienen tipo). */
  cancelado_tipo: TipoCancelacion | null;
  cancelado_motivo: string | null;
  cancelado_en: string | null;
  autos: AutoDelViaje[];
};

export async function obtenerViaje(id: string): Promise<DetalleViaje | null> {
  const supabase = await crearClienteServidor();
  const [viaje, autos, entregas] = await Promise.all([
    supabase
      .from("viajes")
      .select("id, numero, numero_anterior, fecha_salida, fecha_llegada_estimada, origen, destino, estado, notas, unidad_id, chofer_id, cancelado_tipo, cancelado_motivo, cancelado_en, unidades(nombre), choferes(nombre)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("v_items_saldo")
      .select("id, cliente_id, cliente_nombre, vehiculo, moneda, precio_centavos, cobrado_centavos, saldo_centavos, estado_cobro, vencido, fecha_entrega")
      .eq("viaje_id", id)
      .order("cliente_nombre"),
    supabase.from("items_viaje").select("id, vehiculo_id, entrega_direccion, fecha_deseada, flexibilidad_dias").eq("viaje_id", id),
  ]);
  if (viaje.error) fallo("el viaje", viaje.error);
  if (autos.error) fallo("los autos del viaje", autos.error);
  if (entregas.error) fallo("dónde se entrega cada auto", entregas.error);
  // Patente y chasis de los autos del viaje (RLS: solo vehículos de la empresa)
  const idsVehiculos = [...new Set((entregas.data ?? []).map((e) => e.vehiculo_id as string | null).filter((v): v is string => Boolean(v)))];
  const vehiculos = idsVehiculos.length
    ? await supabase.from("vehiculos").select("id, dominio, vin").in("id", idsVehiculos)
    : { data: [] as { id: string; dominio: string | null; vin: string | null }[], error: null };
  if (vehiculos.error) fallo("la patente de los autos", vehiculos.error);
  const vehiculoDe = new Map((entregas.data ?? []).map((e) => [e.id as string, (e.vehiculo_id as string | null) ?? null]));
  const identificacionDe = new Map((vehiculos.data ?? []).map((v) => [v.id as string, { dominio: (v.dominio as string | null) ?? null, chasis: (v.vin as string | null) ?? null }]));
  const entregaDe = new Map((entregas.data ?? []).map((e) => [e.id as string, (e.entrega_direccion as string | null) ?? null]));
  const pedidoDe = new Map(
    (entregas.data ?? []).map((e) => [e.id as string, { fecha_deseada: (e.fecha_deseada as string | null) ?? null, flexibilidad: Number(e.flexibilidad_dias ?? 0) }]),
  );
  if (!viaje.data) return null;

  const v = viaje.data;
  return {
    id: v.id,
    numero: Number(v.numero),
    numero_anterior: v.numero_anterior === null || v.numero_anterior === undefined ? null : Number(v.numero_anterior),
    fecha_salida: v.fecha_salida,
    fecha_llegada_estimada: v.fecha_llegada_estimada,
    origen: v.origen,
    destino: v.destino,
    estado: v.estado,
    notas: v.notas,
    unidad_id: v.unidad_id,
    chofer_id: v.chofer_id,
    unidad: (v.unidades as unknown as { nombre: string } | null)?.nombre ?? null,
    chofer: (v.choferes as unknown as { nombre: string } | null)?.nombre ?? null,
    cancelado_tipo: (v.cancelado_tipo as TipoCancelacion | null) ?? null,
    cancelado_motivo: (v.cancelado_motivo as string | null) ?? null,
    cancelado_en: (v.cancelado_en as string | null) ?? null,
    autos: (autos.data ?? []).map((a) => ({
      item_id: a.id,
      cliente_id: a.cliente_id,
      cliente_nombre: a.cliente_nombre,
      vehiculo: a.vehiculo,
      moneda: a.moneda,
      precio_centavos: aCentavos(a.precio_centavos),
      cobrado_centavos: aCentavos(a.cobrado_centavos),
      saldo_centavos: aCentavos(a.saldo_centavos),
      estado_cobro: a.estado_cobro,
      vencido: a.vencido === true,
      fecha_entrega: a.fecha_entrega,
      entrega: entregaDe.get(a.id) ?? null,
      fecha_deseada: pedidoDe.get(a.id)?.fecha_deseada ?? null,
      flexibilidad: pedidoDe.get(a.id)?.flexibilidad ?? 0,
      vehiculo_id: vehiculoDe.get(a.id) ?? null,
      dominio: identificacionDe.get(vehiculoDe.get(a.id) ?? "")?.dominio ?? null,
      chasis: identificacionDe.get(vehiculoDe.get(a.id) ?? "")?.chasis ?? null,
    })),
  };
}

/** Nombre de un auto para mensajes e historial: "Audi R8 (Juan Pérez)". */
export const nombreAuto = (a: Pick<AutoDelViaje, "vehiculo" | "cliente_nombre">) =>
  `${a.vehiculo ?? "auto"} (${a.cliente_nombre})`;

/** Versión del viaje para el bloqueo optimista (ver version_viaje en la base). */
export async function obtenerVersionViaje(id: string): Promise<string> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("version_viaje", { p_viaje_id: id });
  if (error) fallo("la versión del viaje", error);
  return data as string;
}

/** El viaje como lo necesita la edición: solo autos activos, con nombre para los mensajes. */
export function viajeOriginal(v: DetalleViaje): ViajeOriginal {
  return {
    estado: v.estado,
    fecha_salida: v.fecha_salida,
    fecha_llegada: v.fecha_llegada_estimada,
    origen: v.origen,
    destino: v.destino,
    unidad_id: v.unidad_id,
    chofer_id: v.chofer_id,
    notas: v.notas,
    autos: v.autos
      .filter((a) => a.estado_cobro !== "cancelado")
      .map((a) => ({
        item_id: a.item_id,
        nombre: nombreAuto(a),
        moneda: a.moneda,
        precio_centavos: a.precio_centavos,
        cobrado_centavos: a.cobrado_centavos,
        entrega: a.entrega,
        fecha_deseada: a.fecha_deseada,
        flexibilidad: a.flexibilidad,
      })),
  };
}
