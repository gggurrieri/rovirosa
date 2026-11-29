"use client";

import { createBrowserClient } from "@supabase/ssr";
import { configSupabase } from "./config";

/**
 * Cliente de Supabase en el navegador. Solo para las llaves de acceso (Face ID): el celular
 * tiene que hablar directo con Supabase Auth. Usa la clave pública (anon) y guarda la sesión
 * en las mismas cookies que lee el servidor.
 */
export function crearClienteNavegador() {
  const { url, anonKey } = configSupabase();
  return createBrowserClient(url, anonKey);
}
