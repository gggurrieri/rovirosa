import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
// Lo mismo que usa Next para decidir si cookies().set() está permitido (areCookiesMutableInCurrentPhase).
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { configSupabase } from "./config";
import { esCookieDeSesion, estadoSesionCookies } from "./sesion-cookies";

/**
 * ¿Este pedido puede guardar cookies? Sí en acciones y rutas; no al armar una pantalla.
 * Se pregunta SIN escribir nada: si una acción toca una cookie, Next vuelve a armar la pantalla
 * entera (más lento, y un formulario abierto pierde lo que mostraba).
 */
export function sePuedenGuardarCookies() {
  const store = workUnitAsyncStorage.getStore();
  return store?.type === "request" && store.phase === "action";
}

/** Estado de la sesión según las cookies de este pedido (sin red ni verificación). */
export async function estadoDeLaSesion() {
  return estadoSesionCookies((await cookies()).getAll(), Math.floor(Date.now() / 1000));
}

/**
 * Cliente de Supabase para server components, acciones y rutas.
 *
 * Renovar la sesión: con el pase vencido, Supabase lo renueva solo usando el "refresh token", que
 * sirve una sola vez. En acciones y rutas la cookie nueva se guarda; al armar una pantalla no se
 * puede, y el celular quedaría con un refresh token ya gastado (Supabase termina cerrando la
 * sesión). Por eso, en una pantalla con el pase vencido el cliente se arma SIN la sesión (como
 * anónimo: RLS no devuelve nada) y la guardia (lib/guardia.ts) muestra "Renovando…", que renueva
 * desde el celular y recarga.
 */
export async function crearClienteServidor() {
  // Leer las cookies primero marca la página como dinámica (depende del usuario),
  // así el build no intenta pre-generarla ni necesita las claves.
  const almacen = await cookies();
  const { url, anonKey } = configSupabase();
  const todas = almacen.getAll();
  const vencida = estadoSesionCookies(todas, Math.floor(Date.now() / 1000)) === "vencida";
  const visibles = vencida && !sePuedenGuardarCookies() ? todas.filter((c) => !esCookieDeSesion(c.name)) : todas;

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return visibles;
      },
      setAll(cookiesParaGuardar) {
        try {
          cookiesParaGuardar.forEach(({ name, value, options }) =>
            almacen.set(name, value, options),
          );
        } catch {
          // Un server component no puede escribir cookies. Con el pase vigente no hace falta:
          // Supabase solo escribe al renovar, y en pantallas nunca renueva (ver arriba).
        }
      },
    },
  });
}
