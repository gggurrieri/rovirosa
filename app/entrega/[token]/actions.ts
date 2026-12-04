"use server";

import type { DatosEntrega, ResultadoEntrega } from "@/components/entrega/FormularioEntrega";
import { registrarEntrega } from "@/lib/entregas-servidor";
import { mensajeDeBase } from "@/lib/errores";
import { type DatosGasto, type ResultadoGasto, registrarGasto } from "@/lib/gastos-servidor";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";

/** El chofer registra una entrega con su link (sin usuario): la base valida el token. */
export async function entregarConLink(token: string, d: DatosEntrega): Promise<ResultadoEntrega> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link de entrega no es válido." };
  const supabase = crearClienteAnonimo();
  return registrarEntrega((fn, args) => supabase.rpc(fn, args), "registrar_constancia_link", { p_token: token }, d);
}

/** El chofer carga un gasto del viaje con su link. */
export async function gastoConLink(token: string, d: DatosGasto): Promise<ResultadoGasto> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link del viaje no es válido." };
  const supabase = crearClienteAnonimo();
  return registrarGasto((fn, args) => supabase.rpc(fn, args), "registrar_gasto_link", { p_token: token }, d);
}

/** El chofer anula un gasto que cargó por error (si la oficina todavía no lo revisó). */
export async function anularGastoConLink(token: string, id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link del viaje no es válido." };
  const { error } = await crearClienteAnonimo().rpc("anular_gasto_link", { p_token: token, p_id: String(id) });
  return error ? { ok: false, error: mensajeDeBase(error) } : { ok: true };
}
