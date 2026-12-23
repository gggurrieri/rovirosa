// Pedidos de lugar y lugares de cada viaje (próximas salidas, entrega 4). La base filtra por
// empresa y rol (dueño y administrativo); acá solo se piden y se tipan.
import "server-only";
import type { FiltroPedidos, LugaresViaje, PedidoOficina, SalidaVistaCliente } from "./salidas";
import { crearClienteServidor } from "./supabase/server";

/** Pedidos de la bandeja; null si la consulta falló (la pantalla muestra el error). */
export async function pedidosDeLugar(ver: FiltroPedidos | "todos", opciones: { viaje?: string; pedido?: string } = {}): Promise<PedidoOficina[] | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("pedidos_lugar_oficina", { p_ver: ver, p_viaje: opciones.viaje ?? null, p_pedido: opciones.pedido ?? null });
  if (error) {
    console.error("[pedidos de lugar]", error.message);
    return null;
  }
  return Array.isArray(data) ? (data as PedidoOficina[]) : [];
}

/** Un pedido por id (de la empresa de quien pide); null si no existe o no lo puede ver. */
export async function pedidoDeLugar(id: string): Promise<PedidoOficina | null | "error"> {
  const lista = await pedidosDeLugar("todos", { pedido: id });
  if (lista === null) return "error";
  return lista[0] ?? null;
}

/** Ocupados, reservados, libres y por qué no se publica una salida. */
export async function lugaresDeViaje(viaje: string): Promise<LugaresViaje | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("lugares_viaje", { p_viaje_id: viaje });
  if (error) {
    console.error("[lugares del viaje]", error.message);
    return null;
  }
  return (data as LugaresViaje | null) ?? null;
}

/** «Salidas que ven tus clientes»: las publicadas y las que quedaron afuera por el destino (null: función apagada o error). */
export async function salidasVistaCliente(): Promise<SalidaVistaCliente[] | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("salidas_vista_cliente");
  if (error) {
    console.error("[salidas que ven los clientes]", error.message);
    return null;
  }
  return (data as SalidaVistaCliente[] | null) ?? null;
}
