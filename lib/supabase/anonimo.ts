import { createClient } from "@supabase/supabase-js";
import { configSupabase } from "./config";

/**
 * Cliente sin sesión (anon key) para las páginas que abren con un link secreto: el link del
 * chofer y la constancia para el cliente. La base solo devuelve lo que ese token permite.
 */
export function crearClienteAnonimo() {
  const { url, anonKey } = configSupabase();
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const TOKEN_SECRETO = /^[0-9a-f]{64}$/;
