// Estado del link de seguimiento de un cliente para la ficha (sin el token: ese sale solo al mandar).

import { crearClienteServidor } from "./supabase/server";

export type EstadoLinkSeguimiento = { vigente: boolean; vence: string | null; ultimo_envio_en: string | null };

/** null si no se pudo leer (la ficha sigue sin «Link nuevo»). */
export async function obtenerEstadoSeguimiento(clienteId: string): Promise<EstadoLinkSeguimiento | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("estado_seguimiento", { p_cliente_id: clienteId });
  if (error || !data) return null;
  return data as EstadoLinkSeguimiento;
}

/**
 * Para la sección «Seguimiento para los clientes» del viaje: qué clientes están activos y cuántos
 * días se ven los entregados. Si no se puede leer, sin clientes (no hay botones que fallarían).
 */
export async function obtenerDatosSeguimientoViaje(clienteIds: string[]): Promise<{ activos: Set<string>; dias: number }> {
  if (clienteIds.length === 0) return { activos: new Set(), dias: 30 };
  const supabase = await crearClienteServidor();
  const [clientes, empresa] = await Promise.all([
    supabase.from("clientes").select("id, activo").in("id", clienteIds),
    supabase.from("empresas").select("seguimiento_entregados_dias").maybeSingle(),
  ]);
  if (clientes.error || empresa.error) return { activos: new Set(), dias: 30 };
  return {
    activos: new Set((clientes.data ?? []).filter((c) => c.activo).map((c) => c.id as string)),
    dias: Number(empresa.data?.seguimiento_entregados_dias ?? 30),
  };
}
