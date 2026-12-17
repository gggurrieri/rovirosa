// Consultas de cobros. Como en datos.ts, nunca se filtra por empresa: lo hace RLS.

import { type FilaSaldoCliente, type ItemPendiente, resumenPorCliente } from "./cobros";
import { aCentavos, fallo } from "./datos";
import type { Moneda } from "./formato";
import { type FiltrosPagos, totalPagos } from "./pagos-grilla";
import { crearClienteServidor } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof crearClienteServidor>>;
import type { Montos } from "./tablero";

export type Cliente = { id: string; nombre: string };

/** Ítem pendiente con lo necesario para mostrarlo en la sugerencia. */
export type ItemPendienteDetalle = ItemPendiente & {
  origen: string;
  destino: string;
  vehiculo: string | null;
};

export type AplicacionDetalle = { viaje_numero: number; cliente_nombre: string; monto_centavos: number; desaplicado: boolean };

export type Pago = {
  id: string;
  cliente_id: string;
  cliente_nombre: string;
  fecha: string;
  monto_centavos: number;
  moneda: Moneda;
  medio: string;
  titular: string | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
  a_favor_centavos: number;
  comprobante_path: string | null;
  aplicaciones: AplicacionDetalle[];
};

export async function obtenerClientes(): Promise<Cliente[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("clientes").select("id, nombre").order("nombre");
  if (error) fallo("los clientes", error);
  return data ?? [];
}

/** Autos con saldo pendiente (sin cancelados), de todos los clientes. */
export async function obtenerPendientes(): Promise<ItemPendienteDetalle[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("v_items_saldo")
    .select("id, cliente_id, viaje_numero, fecha_salida, fecha_entrega, moneda, saldo_centavos, origen, destino, vehiculo")
    .gt("saldo_centavos", 0)
    .neq("estado_cobro", "cancelado");
  if (error) fallo("los saldos pendientes", error);
  return (data ?? []).map((f) => ({
    item_id: f.id,
    cliente_id: f.cliente_id,
    viaje_numero: Number(f.viaje_numero),
    fecha_salida: f.fecha_salida,
    fecha_entrega: f.fecha_entrega,
    moneda: f.moneda,
    saldo_centavos: aCentavos(f.saldo_centavos),
    origen: f.origen,
    destino: f.destino,
    vehiculo: f.vehiculo,
  }));
}

/** Quién debe y cuánto, más el saldo a favor de cada cliente. */
export async function obtenerSaldosClientes() {
  const supabase = await crearClienteServidor();
  const [items, pagos] = await Promise.all([
    supabase.from("v_items_saldo").select("cliente_id, cliente_nombre, moneda, saldo_centavos, estado_cobro, vencido"),
    supabase.from("v_pagos").select("cliente_id, moneda, a_favor_centavos").gt("a_favor_centavos", 0),
  ]);
  if (items.error) fallo("los saldos", items.error);
  if (pagos.error) fallo("los saldos a favor", pagos.error);

  const filas: FilaSaldoCliente[] = (items.data ?? []).map((f) => ({
    ...f,
    saldo_centavos: aCentavos(f.saldo_centavos),
    vencido: f.vencido === true,
  }));

  const aFavor = new Map<string, Montos>();
  for (const p of pagos.data ?? []) {
    const montos = aFavor.get(p.cliente_id) ?? {};
    const moneda = p.moneda as Moneda;
    montos[moneda] = (montos[moneda] ?? 0) + aCentavos(p.a_favor_centavos);
    aFavor.set(p.cliente_id, montos);
  }

  return resumenPorCliente(filas).map((c) => ({ ...c, aFavor: aFavor.get(c.cliente_id) ?? {} }));
}

const COLUMNAS_PAGO =
  "id, cliente_id, cliente_nombre, fecha, monto_centavos, moneda, medio, titular, anulado_en, anulado_motivo, a_favor_centavos, comprobante_path";

/**
 * Los últimos pagos CARGADOS (no los de fecha más nueva): un pago de hace dos semanas que se carga
 * hoy tiene que aparecer arriba, para que quien lo cargó lo vea y pueda mandar el recibo.
 */
export async function obtenerUltimosPagos(cantidad = 5): Promise<Pago[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("v_pagos")
    .select(COLUMNAS_PAGO)
    .order("creado_en", { ascending: false })
    .order("id")
    .limit(cantidad);
  if (error) fallo("los pagos", error);
  return conAplicaciones(data ?? []);
}

/** Cuántos pagos vigentes hay, para «Ver todos los pagos (N)» (la lista, por defecto, no muestra anulados). */
export async function contarPagos(): Promise<number> {
  const supabase = await crearClienteServidor();
  const { count, error } = await supabase.from("pagos").select("id", { count: "exact", head: true }).is("anulado_en", null);
  if (error) fallo("los pagos", error);
  return count ?? 0;
}

/** La consulta de pagos con los filtros de la pantalla «Todos los pagos». RLS separa empresas. */
function consultaPagos(supabase: Supabase, filtros: FiltrosPagos, columnas: string, conteo = false) {
  let q = supabase.from("v_pagos").select(columnas, conteo ? { count: "exact" } : undefined);
  if (filtros.cliente) q = q.eq("cliente_id", filtros.cliente);
  if (filtros.desde) q = q.gte("fecha", filtros.desde);
  if (filtros.hasta) q = q.lte("fecha", filtros.hasta);
  if (filtros.medio) q = q.eq("medio", filtros.medio);
  if (!filtros.anulados) q = q.is("anulado_en", null);
  return q.order("fecha", { ascending: false }).order("creado_en", { ascending: false }).order("id");
}

/** Todas las filas de una consulta, de a 1000 (el máximo que devuelve la API por pedido). */
async function todasLasFilas<T>(filtros: FiltrosPagos, columnas: string, maximo: number): Promise<T[]> {
  const supabase = await crearClienteServidor();
  const filas: T[] = [];
  for (let desde = 0; desde < maximo; desde += 1000) {
    const { data, error } = await consultaPagos(supabase, filtros, columnas).range(desde, Math.min(desde + 999, maximo - 1));
    if (error) fallo("los pagos", error);
    filas.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) break;
  }
  return filas;
}

export const MAXIMO_TOTAL = 10_000;

/** Una página de pagos con los filtros, cuántos hay y el total cobrado (sin anulados). */
export async function buscarPagos(filtros: FiltrosPagos, porPagina: number) {
  const supabase = await crearClienteServidor();
  const desde = (filtros.pagina - 1) * porPagina;
  const [pagina, montos] = await Promise.all([
    consultaPagos(supabase, filtros, COLUMNAS_PAGO, true).range(desde, desde + porPagina - 1),
    // Para el total alcanza con 3 columnas; el tope evita cientos de pedidos con empresas enormes.
    todasLasFilas<{ monto_centavos: unknown; moneda: Moneda; anulado_en: string | null }>(filtros, "monto_centavos, moneda, anulado_en", MAXIMO_TOTAL),
  ]);
  // PostgREST responde 416 (PGRST103) o una lista vacía sin total, según la versión.
  const paginaVacia = !pagina.error && filtros.pagina > 1 && (pagina.data ?? []).length === 0;
  if (pagina.error?.code === "PGRST103" || paginaVacia) {
    // Página más allá de la última (link viejo o escrito a mano): sin filas, con el total para volver.
    const { count, error } = await consultaPagos(supabase, filtros, "id", true).limit(1);
    if (error) fallo("los pagos", error);
    return { filas: [] as Pago[], total: count ?? 0, totales: totalPagos([]), totalRecortado: false, fueraDeRango: true };
  }
  if (pagina.error) fallo("los pagos", pagina.error);
  return {
    fueraDeRango: false,
    filas: await conAplicaciones((pagina.data ?? []) as unknown as FilaPago[]),
    total: pagina.count ?? 0,
    totales: totalPagos(montos.map((m) => ({ ...m, monto_centavos: aCentavos(m.monto_centavos) }))),
    /** El total suma solo los primeros MAXIMO_TOTAL pagos (la pantalla lo avisa). */
    totalRecortado: montos.length >= MAXIMO_TOTAL,
  };
}

/** Los pagos para exportar a Excel, con los mismos filtros (hasta `maximo`). */
export async function pagosParaExportar(filtros: FiltrosPagos, maximo: number): Promise<Pago[]> {
  const filas = await todasLasFilas<FilaPago>(filtros, COLUMNAS_PAGO, maximo);
  const conDetalle: Pago[] = [];
  // De a 50: la lista de ids va en la dirección del pedido, y las aplicaciones de cada lote tienen
  // que entrar en las 1000 filas que devuelve la API por pedido.
  for (let i = 0; i < filas.length; i += 50) conDetalle.push(...(await conAplicaciones(filas.slice(i, i + 50))));
  return conDetalle;
}

export async function obtenerPago(id: string): Promise<Pago | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("v_pagos")
    .select("id, cliente_id, cliente_nombre, fecha, monto_centavos, moneda, medio, titular, anulado_en, anulado_motivo, a_favor_centavos, comprobante_path")
    .eq("id", id)
    .maybeSingle();
  if (error) fallo("el pago", error);
  return data ? (await conAplicaciones([data]))[0] : null;
}

export async function existePago(id: string): Promise<boolean> {
  const supabase = await crearClienteServidor();
  const { count, error } = await supabase.from("pagos").select("id", { count: "exact", head: true }).eq("id", id);
  if (error) fallo("el pago", error);
  return (count ?? 0) > 0;
}

type FilaPago =Omit<Pago, "aplicaciones" | "monto_centavos" | "a_favor_centavos"> & {
  monto_centavos: unknown;
  a_favor_centavos: unknown;
};

async function conAplicaciones(filas: FilaPago[]): Promise<Pago[]> {
  if (filas.length === 0) return [];
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("v_aplicaciones")
    .select("pago_id, viaje_numero, cliente_nombre, monto_centavos, desaplicado_en")
    .in("pago_id", filas.map((f) => f.id))
    .order("viaje_numero");
  if (error) fallo("las aplicaciones de los pagos", error);

  const porPago = new Map<string, AplicacionDetalle[]>();
  for (const a of data ?? []) {
    const lista = porPago.get(a.pago_id) ?? [];
    lista.push({
      viaje_numero: Number(a.viaje_numero),
      cliente_nombre: a.cliente_nombre,
      monto_centavos: aCentavos(a.monto_centavos),
      desaplicado: a.desaplicado_en !== null,
    });
    porPago.set(a.pago_id, lista);
  }

  return filas.map((f) => ({
    ...f,
    monto_centavos: aCentavos(f.monto_centavos),
    a_favor_centavos: aCentavos(f.a_favor_centavos),
    aplicaciones: porPago.get(f.id) ?? [],
  }));
}

export type PagoConSaldo = { id: string; fecha: string; moneda: Moneda; a_favor_centavos: number; monto_centavos: number };

/** Pagos de un cliente que todavía tienen plata a favor (sin aplicar). */
export async function obtenerPagosConSaldo(clienteId: string): Promise<PagoConSaldo[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("v_pagos")
    .select("id, fecha, moneda, a_favor_centavos, monto_centavos")
    .eq("cliente_id", clienteId)
    .gt("a_favor_centavos", 0)
    .order("fecha");
  if (error) fallo("los saldos a favor", error);
  return (data ?? []).map((p) => ({
    ...p,
    a_favor_centavos: aCentavos(p.a_favor_centavos),
    monto_centavos: aCentavos(p.monto_centavos),
  }));
}
