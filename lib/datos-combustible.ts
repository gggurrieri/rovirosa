// Combustible esperado contra real: lectura para las pantallas (RLS filtra por empresa;
// los gastos, solo dueño y administración).

import type { Umbrales, ViajeCombustible } from "./combustible";
import { fallo } from "./datos";
import { crearClienteServidor } from "./supabase/server";

export async function combustibleDeViajes(f: { desde?: string; hasta?: string; viajeId?: string }): Promise<ViajeCombustible[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("combustible_viajes", {
    p_desde: f.desde ?? null,
    p_hasta: f.hasta ?? null,
    p_viaje_id: f.viajeId ?? null,
  });
  if (error) fallo("el combustible de los viajes", error);
  return ((data ?? []) as ViajeCombustible[]).map((v) => ({
    ...v,
    numero: Number(v.numero),
    pesos_combustible: Number(v.pesos_combustible),
    cargas: Number(v.cargas),
    cargas_sin_litros: Number(v.cargas_sin_litros),
  }));
}

export async function umbralesCombustible(): Promise<Umbrales> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("empresas").select("combustible_amarillo, combustible_rojo").maybeSingle();
  if (error) fallo("el semáforo de combustible", error);
  return { amarillo: data?.combustible_amarillo ?? 10, rojo: data?.combustible_rojo ?? 20 };
}

export type ConfigConsumo = {
  umbrales: Umbrales;
  unidades: { id: string; nombre: string; litros_cada_100km: number | null }[];
  rutas: { id: string; origen: string; destino: string; km: number }[];
  /** Litros esperados por ruta y unidad: clave `${tarifa_id}:${unidad_id}`. */
  litros: Record<string, number>;
};

/** Lo que necesita la pantalla Configuración → Combustible (solo rutas y unidades activas). */
export async function configConsumo(): Promise<ConfigConsumo> {
  const supabase = await crearClienteServidor();
  const [unidades, tarifas, consumo, umbrales] = await Promise.all([
    supabase.from("unidades").select("id, nombre, litros_cada_100km").eq("activa", true).order("nombre"),
    supabase.from("tarifas").select("id, origen, destino, km").eq("activa", true).order("origen").order("destino"),
    supabase.from("tarifas_consumo").select("tarifa_id, unidad_id, litros_esperados"),
    umbralesCombustible(),
  ]);
  if (unidades.error) fallo("las unidades", unidades.error);
  if (tarifas.error) fallo("las tarifas", tarifas.error);
  if (consumo.error) fallo("el consumo esperado", consumo.error);
  return {
    umbrales,
    unidades: (unidades.data ?? []).map((u) => ({ id: u.id, nombre: u.nombre, litros_cada_100km: u.litros_cada_100km === null ? null : Number(u.litros_cada_100km) })),
    rutas: (tarifas.data ?? []) as ConfigConsumo["rutas"],
    litros: Object.fromEntries((consumo.data ?? []).filter((c) => c.litros_esperados !== null).map((c) => [`${c.tarifa_id}:${c.unidad_id}`, Number(c.litros_esperados)])),
  };
}
