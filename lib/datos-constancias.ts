// Constancias firmadas que todavía no se le mandaron al cliente (aviso de Inicio y filtro de Viajes).
// La regla la tiene la base (constancias_sin_mandar, con RLS): no anuladas, sin ningún envío,
// entregadas en los últimos 15 días y desde que existe «Mandar al cliente» (entrega 2).

import { fallo } from "./datos";
import type { SinMandar, ViajeSinMandar } from "./envio-constancia";
import { crearClienteServidor } from "./supabase/server";

export type { SinMandar } from "./envio-constancia";

/** Total y viajes que las tienen (hasta 200, la última entrega primero). */
export async function constanciasSinMandar(): Promise<SinMandar> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("constancias_sin_mandar", { p_limite: 1, p_dias: 15 });
  if (error) fallo("las constancias sin mandar", error);
  const d = (data ?? { total: 0, viajes: [] }) as { total: number; viajes: ViajeSinMandar[] | null };
  return {
    total: Number(d.total ?? 0),
    viajes: (d.viajes ?? []).map((v) => ({ viaje_id: String(v.viaje_id), numero: Number(v.numero), constancias: Number(v.constancias) })),
  };
}
