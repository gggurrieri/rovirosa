// "Entrar con email y contraseña" desde la pantalla de bloqueo. Es una ruta (no una acción de la
// página bloqueada, que el servidor rechaza): cierra la sesión, borra el bloqueo y va al login.
import { NextResponse } from "next/server";
import { COOKIE_BLOQUEO, mismoOrigen } from "@/lib/bloqueo";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!mismoOrigen(request.headers.get("origin"), request.headers.get("host"))) return new NextResponse(null, { status: 403 });
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut();
  const respuesta = NextResponse.redirect(new URL("/login?salida=1", request.url), 303);
  respuesta.cookies.delete(COOKIE_BLOQUEO);
  return respuesta;
}
