// Fotos y ubicación de retiro y entrega de los autos de un viaje (para la oficina).
// Lee con la sesión del usuario: RLS deja ver solo su empresa, y Storage firma solo esas rutas.

import type { Angulo, Momento } from "./fotos";
import { crearClienteServidor } from "./supabase/server";

export type RegistroAuto = {
  id: string;
  item_id: string;
  momento: Momento;
  registrado_en: string;
  lat: number | null;
  lng: number | null;
  precision_m: number | null;
  constancia_id: string | null;
};
export type FotoVista = { id: string; item_id: string; momento: Momento; angulo: Angulo; nota: string | null; url: string | null };

const MINUTOS_LINK = 30;

export async function fotosDelViaje(viajeId: string): Promise<{ registros: RegistroAuto[]; fotos: FotoVista[] }> {
  const supabase = await crearClienteServidor();
  const [regs, anuladas] = await Promise.all([
    supabase.from("registros_auto").select("id, item_id, momento, registrado_en, lat, lng, precision_m, constancia_id").eq("viaje_id", viajeId).order("registrado_en"),
    supabase.from("constancias").select("id, anulada_en").eq("viaje_id", viajeId),
  ]);
  if (regs.error) throw new Error(`No se pudieron leer los retiros y entregas: ${regs.error.message}`);
  const anulada = new Set((anuladas.data ?? []).filter((c) => c.anulada_en).map((c) => c.id as string));
  // Una entrega de una constancia anulada no cuenta (el auto se volvió a entregar o está pendiente)
  const registros = ((regs.data ?? []) as RegistroAuto[])
    .filter((r) => !(r.constancia_id && anulada.has(r.constancia_id)))
    .map((r) => ({ ...r, lat: r.lat == null ? null : Number(r.lat), lng: r.lng == null ? null : Number(r.lng) }));
  if (registros.length === 0) return { registros, fotos: [] };

  const { data, error } = await supabase
    .from("fotos_auto")
    .select("id, item_id, momento, angulo, nota, ruta, registro_id, creada_en")
    .in("registro_id", registros.map((r) => r.id))
    .order("creada_en");
  if (error) throw new Error(`No se pudieron leer las fotos: ${error.message}`);
  const filas = (data ?? []) as { id: string; item_id: string; momento: Momento; angulo: Angulo; nota: string | null; ruta: string }[];
  const urls = new Map<string, string>();
  if (filas.length > 0) {
    const firmadas = await supabase.storage.from("fotos-autos").createSignedUrls(filas.map((f) => f.ruta), MINUTOS_LINK * 60);
    for (const f of firmadas.data ?? []) if (f.path && f.signedUrl) urls.set(f.path, f.signedUrl);
  }
  return { registros, fotos: filas.map((f) => ({ id: f.id, item_id: f.item_id, momento: f.momento, angulo: f.angulo, nota: f.nota, url: urls.get(f.ruta) ?? null })) };
}
