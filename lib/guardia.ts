// La guardia de la app: reemplaza al proxy que corría antes de cada pantalla en los servidores
// "edge" de Netlify (lentos al despertar). Corre dentro del servidor principal y decide:
// - sin sesión → al login,
// - pase de Supabase vencido en una pantalla → "Renovando…" (app/unauthorized.tsx),
// - app bloqueada por inactividad → a desbloquear con Face ID (app/forbidden.tsx),
// - todo bien → sigue y, en acciones y rutas, cuenta la actividad para el bloqueo.
//
// IMPORTANTE: Next.js no vuelve a armar el layout al pasar de una pantalla a otra, así que la
// guardia va en CADA pantalla, acción y ruta privada (test/guardia.test.ts lo controla).
import "server-only";
import { cookies, headers } from "next/headers";
import { forbidden, redirect, unauthorized } from "next/navigation";
import { NextResponse } from "next/server";
import { cache } from "react";
import { COOKIE_BLOQUEO, armarCookieBloqueo, estadoBloqueoServidor, leerCookieBloqueo } from "@/lib/bloqueo";
import { opcionesCookieBloqueo } from "@/lib/bloqueo-cookie";
import { crearClienteServidor, sePuedenGuardarCookies } from "@/lib/supabase/server";
import { estadoSesionCookies } from "@/lib/supabase/sesion-cookies";

type Revision =
  | { estado: "ok"; uid: string }
  | { estado: "sin_sesion" }
  | { estado: "vencida" }
  | { estado: "bloqueada"; uid: string };

async function revisar(): Promise<Revision> {
  const almacen = await cookies();
  const enCookies = estadoSesionCookies(almacen.getAll(), Math.floor(Date.now() / 1000));
  if (enCookies === "sin_sesion") return { estado: "sin_sesion" };
  const escribible = sePuedenGuardarCookies(almacen);
  if (enCookies === "vencida" && !escribible) return { estado: "vencida" };
  // getClaims verifica la firma del pase (con la clave pública de Supabase, sin ir a la red salvo
  // la primera vez). En acciones y rutas, con el pase vencido, lo renueva y guarda las cookies.
  const { data } = await (await crearClienteServidor()).auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return { estado: "sin_sesion" };
  const bloqueo = leerCookieBloqueo(almacen.get(COOKIE_BLOQUEO)?.value);
  const ahora = Date.now();
  const estado = estadoBloqueoServidor(bloqueo, uid, ahora);
  if (estado === "bloqueado") return { estado: "bloqueada", uid };
  // Usar la app (una acción, una descarga) cuenta como actividad para el bloqueo por inactividad.
  // Al armar pantallas no se puede guardar: ahí cuenta el "latido" que manda la pantalla.
  if (estado === "libre" && escribible) {
    almacen.set(COOKIE_BLOQUEO, armarCookieBloqueo({ ...bloqueo!, ts: ahora }), opcionesCookieBloqueo(await esHttps()));
  }
  return { estado: "ok", uid };
}

async function esHttps() {
  const h = await headers();
  return (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
}

/** Una vez por pedido al armar pantallas (layout y página comparten el resultado). */
const revisarPantalla = cache(revisar);

/**
 * Para pantallas privadas (y su layout): primera línea de cada page.tsx de la app.
 * Devuelve el id del usuario verificado.
 */
export async function exigirApp(): Promise<string> {
  const r = await revisarPantalla();
  if (r.estado === "sin_sesion") redirect("/login");
  if (r.estado === "vencida") unauthorized();
  if (r.estado === "bloqueada") forbidden();
  return r.uid;
}

/**
 * Para acciones del servidor ("use server") de la app: primera línea de cada acción.
 * Con la app bloqueada no hace nada (muestra la pantalla de desbloqueo).
 */
export async function exigirAppAccion(): Promise<string> {
  const r = await revisar();
  if (r.estado === "sin_sesion" || r.estado === "vencida") redirect("/login");
  if (r.estado === "bloqueada") forbidden();
  return r.uid;
}

/**
 * Para rutas privadas (descargas: exportar, comprobantes, PDFs). Devuelve el id del usuario, o la
 * respuesta a mandar: al login o a desbloquear si se abrió como página, y 401/423 si no.
 */
export async function exigirAppRuta(request: Request): Promise<{ uid: string } | { respuesta: Response }> {
  const r = await revisar();
  if (r.estado === "ok") return { uid: r.uid };
  const url = new URL(request.url);
  const esPagina = request.method === "GET";
  if (r.estado === "bloqueada") {
    if (!esPagina) return { respuesta: new NextResponse("Bloqueada: desbloqueá con tu llave", { status: 423 }) };
    const volver = `${url.pathname}${url.search}`;
    return { respuesta: NextResponse.redirect(new URL(`/desbloquear?volver=${encodeURIComponent(volver)}`, url), 307) };
  }
  if (!esPagina) return { respuesta: new NextResponse("Iniciá sesión de nuevo", { status: 401 }) };
  return { respuesta: NextResponse.redirect(new URL("/login", url), 307) };
}

/** Login y registro: con sesión válida no tienen sentido, se va a Inicio. */
export async function siHaySesionIrAInicio() {
  const almacen = await cookies();
  if (estadoSesionCookies(almacen.getAll(), Math.floor(Date.now() / 1000)) !== "vigente") return;
  const { data } = await (await crearClienteServidor()).auth.getClaims();
  if (data?.claims?.sub) redirect("/");
}
