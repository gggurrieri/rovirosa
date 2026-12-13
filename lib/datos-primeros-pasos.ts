// La tarjeta «Empezá a usar TrakRoad» del Inicio: qué pasos le tocan a quien pide y cuáles hizo.
import "server-only";
import { leerPrimerosPasos, type PrimerosPasos } from "./primeros-pasos";
import { crearClienteServidor } from "./supabase/server";

/** Si la consulta falla, no hay tarjeta: es una ayuda, no puede romper el Inicio. */
export async function misPrimerosPasos(): Promise<PrimerosPasos | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("mis_primeros_pasos");
  if (error) return null;
  return leerPrimerosPasos(data);
}
