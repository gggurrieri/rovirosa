// Mantenimiento y cotizaciones: lectura para las pantallas (RLS: solo la propia empresa, solo dueño
// y administración). Las escrituras van por funciones de la base (app/(app)/mantenimiento/actions.ts).

import { fallo } from "./datos";
import { type Control, type Lectura, type Mantenimiento, avisosMantenimiento, type Aviso } from "./mantenimiento";
import { crearClienteServidor } from "./supabase/server";

export type Cotizacion = { moneda: string; valor: number; actualizado_en: string };

export async function leerCotizaciones(): Promise<Cotizacion[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("cotizaciones").select("moneda, valor, actualizado_en").order("moneda");
  if (error) fallo("las cotizaciones", error);
  return (data ?? []).map((c) => ({ moneda: String(c.moneda), valor: Number(c.valor), actualizado_en: String(c.actualizado_en) }));
}

/** Las monedas que se pueden usar en un gasto (las que tienen cotización). */
export const monedasConCotizacion = async () => (await leerCotizaciones()).map((c) => c.moneda);

export type UnidadMantenimiento = { id: string; nombre: string; patente: string | null; intervalo_service_km: number | null; activa: boolean };

export type MantenimientoConFoto = Mantenimiento & { con_foto: boolean; anulado_motivo: string | null };

export type DatosMantenimiento = {
  unidades: UnidadMantenimiento[];
  controles: Control[];
  mantenimientos: MantenimientoConFoto[];
  lecturas: Lectura[];
};

/** Todo lo de mantenimiento (de una unidad, o de todas las activas). */
export async function datosMantenimiento(unidadId?: string): Promise<DatosMantenimiento> {
  const supabase = await crearClienteServidor();
  let unidades = supabase.from("unidades").select("id, nombre, patente, intervalo_service_km, activa").order("nombre");
  let controles = supabase.from("controles_mantenimiento").select("id, unidad_id, nombre, cada_km, cada_meses, ultimo_fecha, ultimo_km, aviso_km, aviso_dias, activo").order("creado_en");
  let mants = supabase
    .from("mantenimientos")
    .select("id, unidad_id, control_id, fecha, km, monto_centavos, proveedor, detalle, anulado_en, anulado_motivo")
    .order("fecha", { ascending: false });
  if (unidadId) {
    unidades = unidades.eq("id", unidadId);
    controles = controles.eq("unidad_id", unidadId);
    mants = mants.eq("unidad_id", unidadId);
  } else {
    unidades = unidades.eq("activa", true);
  }
  const [u, c, m, l, f] = await Promise.all([
    unidades,
    controles,
    mants,
    supabase.rpc("lecturas_km", { p_unidad_id: unidadId ?? null }),
    supabase.from("mantenimientos_fotos").select("mantenimiento_id"),
  ]);
  if (u.error) fallo("las unidades", u.error);
  if (c.error) fallo("el plan de mantenimiento", c.error);
  if (m.error) fallo("los mantenimientos", m.error);
  if (l.error) fallo("los km de las unidades", l.error);
  if (f.error) fallo("las facturas", f.error);
  const conFoto = new Set((f.data ?? []).map((x) => String(x.mantenimiento_id)));
  return {
    unidades: (u.data ?? []) as UnidadMantenimiento[],
    controles: (c.data ?? []) as Control[],
    mantenimientos: (m.data ?? []).map((x) => ({ ...(x as MantenimientoConFoto), monto_centavos: Number(x.monto_centavos), con_foto: conFoto.has(String(x.id)) })),
    lecturas: ((l.data ?? []) as Lectura[]).map((x) => ({ ...x, km: Number(x.km) })),
  };
}

/** Los vencidos y próximos de todas las unidades activas (para Inicio). */
export async function avisosDeMantenimiento(hoy: string): Promise<Aviso[]> {
  const d = await datosMantenimiento();
  return avisosMantenimiento({ ...d, hoy });
}

/** La foto de la factura (data URL JPEG), o null si no tiene o no es de la empresa. */
export async function fotoDelMantenimiento(id: string): Promise<string | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("mantenimientos_fotos").select("foto").eq("mantenimiento_id", id).maybeSingle();
  if (error) fallo("la foto de la factura", error);
  return (data?.foto as string | undefined) ?? null;
}
