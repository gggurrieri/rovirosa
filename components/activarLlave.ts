"use client";

import { avisarLlaveAlServidor } from "@/components/Bloqueo";
import { almacen } from "@/components/useLlaves";
import { CLAVE_EQUIPO_CON_LLAVE, claveLlave, mensajeErrorLlave, nombreEquipo, sistemaDe } from "@/lib/bloqueo";
import { crearClienteNavegador } from "@/lib/supabase/navegador";

/**
 * Registra una llave de acceso en este equipo para el usuario logueado y le pone nombre
 * ("iPhone", "Computadora con Windows"…). Devuelve el error en español, o null si salió bien
 * o si la persona canceló (cancelado = true).
 */
export async function activarLlave(userId: string): Promise<{ ok: boolean; error: string | null }> {
  const supabase = crearClienteNavegador();
  const { data, error } = await supabase.auth.registerPasskey();
  if (error || !data) {
    // Si el equipo ya tenía una llave de este usuario, vale igual: queda marcado.
    if (/InvalidStateError|PREVIOUSLY_REGISTERED/i.test(`${error?.name} ${(error as { code?: string })?.code} ${error?.message}`)) {
      almacen.guardar(CLAVE_EQUIPO_CON_LLAVE, "1");
      almacen.guardar(claveLlave(userId), "equipo");
      await avisarLlaveAlServidor(true);
      return { ok: true, error: null };
    }
    return { ok: false, error: mensajeErrorLlave(error) };
  }
  await supabase.auth.passkey.update({ passkeyId: data.id, friendlyName: nombreEquipo(sistemaDe(navigator.userAgent)) });
  almacen.guardar(CLAVE_EQUIPO_CON_LLAVE, "1");
  almacen.guardar(claveLlave(userId), data.id);
  await avisarLlaveAlServidor(true);
  return { ok: true, error: null };
}
