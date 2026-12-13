// Las funciones nuevas que quien pide todavía no vio (marca ✨ en el menú).
import "server-only";
import type { Funcion } from "./funciones";
import { leerNovedades } from "./novedades";
import { crearClienteServidor } from "./supabase/server";

/** Si la consulta falla, no se marca nada: es una ayuda, no puede romper el menú. */
export async function misNovedades(): Promise<Funcion[]> {
  const { data, error } = await (await crearClienteServidor()).rpc("mis_novedades");
  if (error) return [];
  return leerNovedades(data);
}
