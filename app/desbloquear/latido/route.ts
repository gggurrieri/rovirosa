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
  if (uid) await anotarUsoDelDia(uid, new URL(request.url).protocol === "https:");
  const cookie = leerCookieBloqueo((await cookies()).get(COOKIE_BLOQUEO)?.value);
  if (!uid || !cookie) return NextResponse.json({ ok: true });
  const estado = estadoBloqueoServidor(cookie, uid, Date.now());
  if (estado === "bloqueado") return NextResponse.json({ bloqueado: true }, { status: 423 });
  const respuesta = NextResponse.json({ ok: true });
  if (estado === "libre") guardarCookieBloqueo(respuesta, { ...cookie, ts: Date.now() }, new URL(request.url).protocol === "https:");
  return respuesta;
}
