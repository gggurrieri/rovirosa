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
