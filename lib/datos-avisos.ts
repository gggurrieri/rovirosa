// Avisos de soporte vigentes para la empresa de quien pide (los decide soporte en el backoffice).
import "server-only";
import { cache } from "react";
import type { AvisoVigente } from "./avisos";
import { crearClienteServidor } from "./supabase/server";

// Si la consulta falla, no se muestra ningún aviso (no es motivo para romper la pantalla).
export const misAvisos = cache(async (): Promise<AvisoVigente[]> => {
  const { data, error } = await (await crearClienteServidor()).rpc("mis_avisos");
  if (error || !Array.isArray(data)) return [];
  return data as AvisoVigente[];
});
