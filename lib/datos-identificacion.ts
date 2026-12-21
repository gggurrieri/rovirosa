// Autos sin patente ni N.º de chasis que todavía hay que entregar (Inicio y el filtro de Viajes).
// La regla la tiene la base (autos_sin_identificar, con RLS): la misma que pendienteDeIdentificar().

import { fallo } from "./datos";
import { crearClienteServidor } from "./supabase/server";

export type ViajeSinIdentificar = { viaje_id: string; numero: number; fecha_salida: string; estado: string; autos: number };
export type SinIdentificar = { total: number; viajes: ViajeSinIdentificar[] };

/** Total de autos pendientes y los viajes que los tienen (hasta `limite`, máximo 200), por fecha de salida. */
export async function autosSinIdentificar(limite = 50): Promise<SinIdentificar> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("autos_sin_identificar", { p_limite: limite });
  if (error) fallo("los autos sin patente ni chasis", error);
  const d = (data ?? { total: 0, viajes: [] }) as { total: number; viajes: ViajeSinIdentificar[] | null };
  return {
    total: Number(d.total ?? 0),
    viajes: (d.viajes ?? []).map((v) => ({ viaje_id: String(v.viaje_id), numero: Number(v.numero), fecha_salida: String(v.fecha_salida), estado: String(v.estado), autos: Number(v.autos) })),
  };
}
