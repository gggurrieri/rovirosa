// Costos fijos: lectura para las pantallas (RLS filtra por empresa; solo dueño y administración).
import type { CostoFijo } from "./costos-fijos";
import { aCentavos, fallo } from "./datos";
import { crearClienteServidor } from "./supabase/server";

/** Todos los tramos sin anular (los dados de baja también: cuentan en los meses que estuvieron). */
export async function leerCostosFijos(): Promise<CostoFijo[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("costos_fijos")
    .select("id, nombre, unidad_id, monto_centavos, moneda, frecuencia, desde, hasta, anterior_id, unidades(nombre)")
    .is("anulado_en", null)
    .order("nombre")
    .order("desde");
  if (error) fallo("los costos fijos", error);
  return (data ?? []).map((c) => {
    const unidad = c.unidades as { nombre: string } | { nombre: string }[] | null;
    return {
      id: c.id as string,
      nombre: c.nombre as string,
      unidad_id: (c.unidad_id as string | null) ?? null,
      unidad: (Array.isArray(unidad) ? unidad[0]?.nombre : unidad?.nombre) ?? null,
      monto_centavos: aCentavos(c.monto_centavos),
      moneda: c.moneda === "USD" ? "USD" : "ARS",
      frecuencia: c.frecuencia === "anual" ? "anual" : "mensual",
      desde: String(c.desde).slice(0, 7),
      hasta: c.hasta ? String(c.hasta).slice(0, 7) : null,
      anterior_id: (c.anterior_id as string | null) ?? null,
    };
  });
}

/** Unidades activas, para elegir de cuál es un costo. */
export async function unidadesParaCostos(): Promise<{ id: string; nombre: string }[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("unidades").select("id, nombre").eq("activa", true).order("nombre");
  if (error) fallo("las unidades", error);
  return (data ?? []).map((u) => ({ id: u.id as string, nombre: u.nombre as string }));
}
