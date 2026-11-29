"use server";

import type { DatosEntrega, ResultadoEntrega } from "@/components/entrega/FormularioEntrega";
import { registrarEntrega } from "@/lib/entregas-servidor";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";

/** El chofer registra una entrega con su link (sin usuario): la base valida el token. */
export async function entregarConLink(token: string, d: DatosEntrega): Promise<ResultadoEntrega> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link de entrega no es válido." };
  const supabase = crearClienteAnonimo();
  return registrarEntrega((fn, args) => supabase.rpc(fn, args), "registrar_constancia_link", { p_token: token }, d);
}
