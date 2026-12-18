// «¿Te sirvió?» de la ayuda pública. Funciona sin JavaScript (formulario común). Solo llega
// tema, desde, sí/no y la clave que dio la base al abrir el tema; sin la clave no se anota nada.
// Pase lo que pase con la medición, la persona sigue: «sí» vuelve al tema, «no» a la lista.
import { NextResponse } from "next/server";
import { claveVoto, conDesde, desdeValido, temaPorClave } from "@/lib/ayuda";
import { destinoSeguro, mismoOrigen } from "@/lib/bloqueo";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const url = new URL(request.url);
  const datos = await request.formData().catch(() => null);
  const tema = temaPorClave(String(datos?.get("tema") ?? ""));
  const desde = desdeValido(datos?.get("desde"));
  const util = datos?.get("util") === "si" ? "si" : "no";
  const clave = claveVoto(datos?.get("clave"));
  if (clave && tema && mismoOrigen(request.headers.get("origin"), request.headers.get("host"))) {
    try {
      await (await crearClienteServidor()).rpc("votar_ayuda", { p_id: clave, p_voto: util });
    } catch {
      // La medición nunca frena a la persona.
    }
  }
  const volver = desde === "desbloquear" && typeof datos?.get("volver") === "string" ? destinoSeguro(String(datos.get("volver"))) : null;
  const destino = util === "si" && tema ? `/ayuda/${tema.clave}?sirvio=si` : "/ayuda?otro=1";
  return NextResponse.redirect(new URL(conDesde(destino, desde, volver), url), 303);
}
