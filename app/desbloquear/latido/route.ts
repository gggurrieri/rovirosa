// Mientras la persona usa la app (toca, escribe, se mueve) sin pedir páginas nuevas, la pantalla
// avisa cada tanto que sigue ahí: así el servidor no la da por inactiva en medio de un formulario.
// Solo renueva si todavía no venció (vencida, hay que desbloquear con la llave).
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE_BLOQUEO, estadoBloqueoServidor, leerCookieBloqueo, mismoOrigen } from "@/lib/bloqueo";
import { guardarCookieBloqueo } from "@/lib/bloqueo-cookie";
import { crearClienteServidor } from "@/lib/supabase/server";
import { anotarUsoDelDia } from "@/lib/uso";

export async function POST(request: Request) {
  if (!mismoOrigen(request.headers.get("origin"), request.headers.get("host"))) return new NextResponse(null, { status: 403 });
  const { data } = await (await crearClienteServidor()).auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return NextResponse.json({ ok: true });
  const https = new URL(request.url).protocol === "https:";
  const cookie = leerCookieBloqueo((await cookies()).get(COOKIE_BLOQUEO)?.value);
  const estado = cookie ? estadoBloqueoServidor(cookie, uid, Date.now()) : null;
  if (estado === "bloqueado") return NextResponse.json({ bloqueado: true }, { status: 423 });
  // El uso del día se anota solo con la app abierta de verdad (no bloqueada).
  await anotarUsoDelDia(uid, https);
  if (!cookie) return NextResponse.json({ ok: true });
  const respuesta = NextResponse.json({ ok: true });
  if (estado === "libre") guardarCookieBloqueo(respuesta, { ...cookie, ts: Date.now() }, https);
  return respuesta;
}
