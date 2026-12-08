// Desbloquear del lado del servidor: solo si la persona se acaba de identificar (llave o
// contraseña en los últimos 2 minutos, según el token de Supabase). Llamarla sin eso no sirve.
import { NextResponse } from "next/server";
import { autenticacionReciente, mismoOrigen } from "@/lib/bloqueo";
import { guardarCookieBloqueo } from "@/lib/bloqueo-cookie";
import { obtenerSesion } from "@/lib/datos";
import { anotarFlujo, inicio } from "@/lib/flujos";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!mismoOrigen(request.headers.get("origin"), request.headers.get("host"))) return new NextResponse(null, { status: 403 });
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub || !autenticacionReciente(data.claims, Math.floor(Date.now() / 1000), 120)) {
    return NextResponse.json({ error: "Identificate de nuevo para desbloquear" }, { status: 401 });
  }
  const { userId, perfil } = await obtenerSesion();
  const respuesta = NextResponse.json({ ok: true });
  // Viene de "Entrar con Face ID": el celular manda cuánto tardó (Face ID incluido).
  const ms = Number(((await request.json().catch(() => null)) as { ms?: unknown } | null)?.ms);
  if (Number.isInteger(ms) && ms >= 0 && ms <= 600_000) anotarFlujo(supabase, "login_llave", inicio() - ms);
  if (perfil) guardarCookieBloqueo(respuesta, { uid: userId, minutos: perfil.bloqueo_minutos, ts: Date.now() }, new URL(request.url).protocol === "https:");
  return respuesta;
}
