// Lectura de gastos para la oficina (RLS: solo la propia empresa, solo dueño y administración).

import { fallo } from "./datos";
import type { FiltrosGastos, Revision, TipoGasto } from "./gastos";
import { crearClienteServidor } from "./supabase/server";

export type FilaGasto = {
  id: string;
  viaje_id: string;
  viaje_numero: number;
  origen: string;
  destino: string;
  unidad_id: string | null;
  unidad: string | null;
  chofer_id: string | null;
  chofer: string | null;
  tipo: TipoGasto;
  fecha: string;
  monto_centavos: number;
  litros: number | string | null;
  km_tablero: number | null;
  detalle: string | null;
  con_foto: boolean;
  cargado_por: string;
  revision: Revision;
  revision_nota: string | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
  /** "ARS", o la moneda del ticket (monto_centavos queda en pesos con `cotizacion`). */
  moneda: string;
  monto_moneda_centavos: number | null;
  cotizacion: number | null;
};

async function lista(args: Record<string, unknown>): Promise<FilaGasto[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("gastos_lista", args);
  if (error) fallo("los gastos", error);
  return ((data ?? []) as FilaGasto[]).map((g) => ({
    ...g,
    monto_centavos: Number(g.monto_centavos),
    moneda: g.moneda ?? "ARS",
    monto_moneda_centavos: g.monto_moneda_centavos == null ? null : Number(g.monto_moneda_centavos),
    cotizacion: g.cotizacion == null ? null : Number(g.cotizacion),
  }));
}

export function leerGastos(f: FiltrosGastos): Promise<FilaGasto[]> {
  return lista({
    p_desde: f.desde,
    p_hasta: f.hasta,
    p_unidad_id: f.unidad,
    p_chofer_id: f.chofer,
    p_tipo: f.tipo,
    p_revision: f.revision,
    p_anulados: f.anulados,
  });
}

/** Todos los gastos de un viaje (también los anulados, para la historia). */
export function gastosDelViaje(viajeId: string): Promise<FilaGasto[]> {
  return lista({ p_viaje_id: viajeId, p_anulados: true });
}

export async function opcionesFiltrosGastos() {
  const supabase = await crearClienteServidor();
  const [unidades, choferes] = await Promise.all([
    supabase.from("unidades").select("id, nombre").order("nombre"),
    supabase.from("choferes").select("id, nombre").order("nombre"),
  ]);
  if (unidades.error) fallo("las unidades", unidades.error);
  if (choferes.error) fallo("los choferes", choferes.error);
  return {
    unidades: (unidades.data ?? []) as { id: string; nombre: string }[],
    choferes: (choferes.data ?? []) as { id: string; nombre: string }[],
  };
}

/** La foto del ticket (data URL JPEG), o null si no tiene o no es de la empresa. */
export async function fotoDelGasto(id: string): Promise<string | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("gastos_fotos").select("foto").eq("gasto_id", id).maybeSingle();
  if (error) fallo("la foto del ticket", error);
  return (data?.foto as string | undefined) ?? null;
}
