"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { z } from "zod";
import { pantallaSinIds } from "@/lib/asistente-medicion";
import { crearClienteServidor } from "@/lib/supabase/server";

/**
 * Medición del asistente: tipo de respuesta, cómo se preguntó y la pantalla (sin ids).
 * Nunca el texto de la pregunta. Si falla, no se avisa: medir no puede trabar el asistente.
 */
const consulta = z.object({
  clave: z.string().regex(/^[A-Za-z0-9]{1,40}$/),
  via: z.enum(["escrito", "sugerencia", "dictado"]),
  ruta: z.string().max(500),
});

export async function registrarConsulta(datos: { clave: string; via: string; ruta: string }): Promise<number | null> {
  await exigirAppAccion();
  const v = consulta.safeParse(datos);
  if (!v.success) return null;
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("registrar_consulta_asistente", {
    p_clave: v.data.clave,
    p_via: v.data.via,
    p_ruta: pantallaSinIds(v.data.ruta),
  });
  return error || data === null ? null : Number(data);
}

export async function votarConsulta(id: number, voto: "si" | "no"): Promise<void> {
  await exigirAppAccion();
  if (!Number.isSafeInteger(id) || id <= 0 || (voto !== "si" && voto !== "no")) return;
  const supabase = await crearClienteServidor();
  await supabase.rpc("votar_consulta_asistente", { p_id: id, p_voto: voto });
}
