// "Entrar con email y contraseña" desde la pantalla de bloqueo. Es una ruta (no una acción de la
// página bloqueada, que el servidor rechaza): cierra la sesión, borra el bloqueo y va al login.
import { NextResponse } from "next/server";
import { COOKIE_BLOQUEO, mismoOrigen } from "@/lib/bloqueo";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!mismoOrigen(request.headers.get("origin"), request.headers.get("host"))) return new NextResponse(null, { status: 403 });
  const supabase = await crearClienteServidor();
  // Este celular deja de recibir las notificaciones de esta cuenta (si las tenía activas).
  const datos = await request.formData().catch(() => null);
  const endpoint = datos?.get("endpoint_push");
  if (typeof endpoint === "string" && endpoint && endpoint.length <= 1000) {
    await supabase.rpc("desuscribir_push", { p_endpoint: endpoint }).then(
      () => {},
      () => {},
    );
  }
  await supabase.auth.signOut();
  const respuesta = NextResponse.redirect(new URL("/login?salida=1", request.url), 303);
  respuesta.cookies.delete(COOKIE_BLOQUEO);
  return respuesta;
}
