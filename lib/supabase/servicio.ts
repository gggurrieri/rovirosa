import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Clave de servicio de Supabase: SOLO en el servidor ("server-only" hace fallar la compilación si
// algún archivo del navegador lo importa). Se usa para una sola cosa: Storage de las fotos de los
// autos, porque el chofer no tiene usuario. Antes de usarla, la base siempre valida el link del
// chofer (preparar_foto_link) y decide la ruta; este archivo no expone el cliente, solo dos funciones.

const BUCKET = "fotos-autos";

function cliente(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return null;
  return createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** ¿Está cargada la clave en el servidor? Sin ella no se pueden subir fotos con el link. */
export const fotosHabilitadas = () => Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL);

/** Sube una foto a la ruta que reservó la base. Reintentar pisa el mismo archivo (mismo id). */
export async function subirFotoAuto(ruta: string, bytes: Uint8Array): Promise<string | null> {
  const s = cliente();
  if (!s) return "Las fotos todavía no están habilitadas. Avisale a la oficina.";
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(ruta)) return "Ruta de foto inválida.";
  const { error } = await s.storage.from(BUCKET).upload(ruta, bytes, { contentType: "image/jpeg", upsert: true });
  if (error) {
    console.error("[fotos] no se pudo subir", ruta, error.message);
    return "La foto no se pudo guardar. Probá de nuevo.";
  }
  return null;
}

/** Baja una foto (para meterla en el PDF de la constancia). */
export async function bajarFotoPublica(ruta: string): Promise<Uint8Array | null> {
  const s = cliente();
  if (!s) return null;
  const { data, error } = await s.storage.from(BUCKET).download(ruta);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}
