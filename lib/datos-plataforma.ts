// Tablero de adopción de la plataforma: una sola llamada a la base (adopcion_plataforma).
// La base devuelve null si quien pide no es admin de plataforma.
import "server-only";
import { cache } from "react";
import { aCentavos, fallo } from "./datos";
import type { AdopcionCruda, Montos } from "./plataforma";
import type { SaludCruda } from "./salud";
import { crearClienteServidor } from "./supabase/server";

const montos = (m: Record<string, unknown> | null | undefined): Montos =>
  Object.fromEntries(Object.entries(m ?? {}).map(([moneda, v]) => [moneda, aCentavos(v)]));

// cache: una sola consulta por pedido aunque la usen el layout y la página.
export const soyAdminPlataforma = cache(async (): Promise<boolean> => {
  const { data } = await (await crearClienteServidor()).rpc("soy_admin_plataforma");
  return data === true;
});

/**
 * null si quien pide no administra TrakRoad. "requiere_llave" si es admin pero entró con
 * contraseña: el tablero cruza empresas y solo se ve habiendo entrado con Face ID.
 */
export async function obtenerAdopcion(): Promise<AdopcionCruda | "requiere_llave" | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("adopcion_plataforma");
  if (error) fallo("el tablero de adopción", error);
  if (!data) return null;
  if ((data as { requiere_llave?: boolean }).requiere_llave) return "requiere_llave";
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

/** Salud y rendimiento de la plataforma. Mismas reglas que la adopción (admin + Face ID). */
export async function obtenerSalud(): Promise<SaludCruda | "requiere_llave" | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("salud_plataforma");
  if (error) fallo("la salud de la plataforma", error);
  if (!data) return null;
  if ((data as { requiere_llave?: boolean }).requiere_llave) return "requiere_llave";
  return data as SaludCruda;
}
