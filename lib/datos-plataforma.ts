// Tablero de adopción de la plataforma: una sola llamada a la base (adopcion_plataforma).
// La base devuelve null si quien pide no es admin de plataforma.
import "server-only";
import { aCentavos, fallo } from "./datos";
import type { AdopcionCruda, Montos } from "./plataforma";
import { crearClienteServidor } from "./supabase/server";

const montos = (m: Record<string, unknown> | null | undefined): Montos =>
  Object.fromEntries(Object.entries(m ?? {}).map(([moneda, v]) => [moneda, aCentavos(v)]));

export async function soyAdminPlataforma(): Promise<boolean> {
  const { data } = await (await crearClienteServidor()).rpc("soy_admin_plataforma");
  return data === true;
}

/** null si quien pide no administra TrakRoad. */
export async function obtenerAdopcion(): Promise<AdopcionCruda | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("adopcion_plataforma");
  if (error) fallo("el tablero de adopción", error);
  if (!data) return null;
  const a = data as AdopcionCruda;
  return {
    ...a,
    empresas: a.empresas.map((e) => ({
      ...e,
      recuperado_mes: montos(e.recuperado_mes),
      recuperado_total: montos(e.recuperado_total),
      vencido: montos(e.vencido),
    })),
  };
}
