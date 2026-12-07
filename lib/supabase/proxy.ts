import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { COOKIE_BLOQUEO, estadoBloqueoServidor, leerCookieBloqueo } from "@/lib/bloqueo";
import { guardarCookieBloqueo } from "@/lib/bloqueo-cookie";
import { hoyEnArgentina } from "@/lib/formato";
import { configSupabase } from "./config";

// Adopción: la primera vez en el día que alguien usa la app se anota (registrar_acceso).
// La cookie evita repetirlo en cada pantalla; lleva el usuario, por si otro entra en el mismo navegador.
const COOKIE_USO = "tracker_uso";

const RUTAS_PUBLICAS = ["/login", "/registro", "/auth/confirmar"];

/**
 * Corre antes de cada página: refresca la sesión de Supabase (y guarda las
 * cookies nuevas) y redirige a /login si no hay usuario.
 */
export async function actualizarSesion(request: NextRequest) {
  // Sin login ni cookies: el link del calendario (lo piden Google, el iPhone u Outlook), la
  // página "Sin conexión" (la guarda el service worker y no puede ser una redirección), el link
  // de entrega del chofer, la constancia y el recibo para el cliente (abren con su token secreto).
  const ruta = request.nextUrl.pathname;
  // El link del chofer es público: se cortan de entrada los envíos de más de 400 KB (una firma
  // pesa unos 20 KB), así nadie gasta el plan gratis mandando archivos enormes sin sesión.
  if (ruta.startsWith("/entrega/") && request.method === "POST") {
    // Sin largo declarado (por ejemplo, envío "por partes") tampoco: los navegadores siempre lo mandan.
    const largo = request.headers.get("content-length");
    if (!largo || !/^\d+$/.test(largo)) return new NextResponse("Falta el largo del envío", { status: 411 });
    if (Number(largo) > 400_000) return new NextResponse("Demasiado grande", { status: 413 });
  }
  if (ruta.startsWith("/ics/") || ruta === "/sin-conexion" || ruta.startsWith("/entrega/") || ruta.startsWith("/constancia/") || ruta.startsWith("/recibo/"))
    return NextResponse.next();
  const { url, anonKey } = configSupabase();
  let respuesta = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesParaGuardar, headers) {
        cookiesParaGuardar.forEach(({ name, value }) => request.cookies.set(name, value));
        respuesta = NextResponse.next({ request });
        cookiesParaGuardar.forEach(({ name, value, options }) =>
          respuesta.cookies.set(name, value, options),
        );
        Object.entries(headers).forEach(([clave, valor]) => respuesta.headers.set(clave, valor));
      },
    },
  });

  // getClaims valida el token; no confiar en getSession() del lado del servidor.
  const { data } = await supabase.auth.getClaims();
  const hayUsuario = Boolean(data?.claims?.sub);
  const esPublica = RUTAS_PUBLICAS.some((r) => ruta === r || ruta.startsWith(`${r}/`));

  if (hayUsuario && !esPublica) {
    const marca = `${hoyEnArgentina()}:${data!.claims.sub}`;
    if (request.cookies.get(COOKIE_USO)?.value !== marca) {
      const { error } = await supabase.rpc("registrar_acceso");
      if (!error) {
        respuesta.cookies.set(COOKIE_USO, marca, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", maxAge: 60 * 60 * 36, path: "/" });
      }
    }
  }

  if (!hayUsuario && !esPublica) {
    return redirigir(request, "/login", respuesta);
  }

  // Bloqueo por inactividad aplicado también acá (no solo en la pantalla): con el tiempo vencido,
  // ninguna página ni descarga (por ejemplo, exportar viajes) se entrega hasta desbloquear.
  if (hayUsuario && !esPublica && !ruta.startsWith("/desbloquear")) {
    const cookie = leerCookieBloqueo(request.cookies.get(COOKIE_BLOQUEO)?.value);
    const estado = estadoBloqueoServidor(cookie, data!.claims.sub, Date.now());
    if (estado === "bloqueado") {
      if (request.method !== "GET") return new NextResponse("Bloqueada: desbloqueá con tu llave", { status: 423 });
      const volver = `${ruta}${request.nextUrl.search}`;
      return redirigir(request, `/desbloquear?volver=${encodeURIComponent(volver)}`, respuesta);
    }
    // Cualquier pedido real cuenta como uso (no los "prefetch" que el navegador hace solo)
    if (estado === "libre" && !request.headers.get("next-router-prefetch")) {
      guardarCookieBloqueo(respuesta, { ...cookie!, ts: Date.now() }, request.nextUrl.protocol === "https:");
    }
  }
  if (hayUsuario && esPublica) {
    return redirigir(request, "/", respuesta);
  }
  return respuesta;
}

// Al redirigir hay que copiar las cookies refrescadas para no cortar la sesión.
function redirigir(request: NextRequest, destino: string, respuesta: NextResponse) {
  const redireccion = NextResponse.redirect(new URL(destino, request.url));
  respuesta.cookies.getAll().forEach((cookie) => redireccion.cookies.set(cookie));
  return redireccion;
}
