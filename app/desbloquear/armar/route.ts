// El equipo avisa si tiene una llave de este usuario: con llave, el servidor también aplica el
// bloqueo por inactividad (cookie httpOnly que revisa el proxy); sin llave, no hay bloqueo.
// Una vez vencido el tiempo no se puede "desarmar": primero hay que desbloquear con la llave.
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE_BLOQUEO, estadoBloqueoServidor, leerCookieBloqueo, mismoOrigen } from "@/lib/bloqueo";
import { guardarCookieBloqueo } from "@/lib/bloqueo-cookie";
import { obtenerSesion } from "@/lib/datos";
import { anotarUsoDelDia } from "@/lib/uso";

export async function POST(request: Request) {
  if (!mismoOrigen(request.headers.get("origin"), request.headers.get("host"))) return new NextResponse(null, { status: 403 });
  const { userId, perfil } = await obtenerSesion();
  const { conLlave } = (await request.json().catch(() => ({}))) as { conLlave?: boolean };
  const actual = leerCookieBloqueo((await cookies()).get(COOKIE_BLOQUEO)?.value);
  const ahora = Date.now();
  if (estadoBloqueoServidor(actual, userId, ahora) === "bloqueado") {
    return NextResponse.json({ error: "Bloqueada: desbloqueá con tu llave" }, { status: 423 });
  }
  const respuesta = NextResponse.json({ ok: true });
  const https = new URL(request.url).protocol === "https:";
  await anotarUsoDelDia(userId, https);
  if (!conLlave || !perfil) {
    respuesta.cookies.delete(COOKIE_BLOQUEO);
    return respuesta;
  }
  const mismaPersona = actual?.uid === userId;
  guardarCookieBloqueo(respuesta, { uid: userId, minutos: perfil.bloqueo_minutos, ts: mismaPersona ? actual.ts : ahora }, https);
  return respuesta;
}
