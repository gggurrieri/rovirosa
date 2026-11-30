// Destino del link del mail de confirmación. Supabase ya confirmó el email antes de
// mandar acá; si además viene un código y el registro se hizo en este mismo
// navegador, se abre la sesión directo. Si no (lo abrió en otro dispositivo), se
// pide entrar con email y contraseña: el email igual quedó confirmado.
import { NextResponse } from "next/server";
import { COOKIE_BLOQUEO } from "@/lib/bloqueo";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const codigo = url.searchParams.get("code");
  if (codigo) {
    const supabase = await crearClienteServidor();
    const { error } = await supabase.auth.exchangeCodeForSession(codigo);
    if (!error) {
      const respuesta = NextResponse.redirect(new URL("/", url));
      respuesta.cookies.delete(COOKIE_BLOQUEO); // recién identificado: el bloqueo arranca de cero
      return respuesta;
    }
  }
  return NextResponse.redirect(new URL("/login?confirmado=1", url));
}
