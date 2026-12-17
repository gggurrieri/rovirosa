"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_BLOQUEO } from "@/lib/bloqueo";
import { mensajeRecuperacion, nuevaClave, puedeElegirClave } from "@/lib/recuperar";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoNuevaClave = { error: string | null };

/**
 * Guarda la contraseña nueva. Solo con la sesión que abrió el link del mail hace menos de 15
 * minutos (se vuelve a controlar acá: el formulario podría quedar abierto). Después entra con la
 * contraseña nueva, así la sesión queda como cualquier ingreso normal.
 */
export async function guardarNuevaClave(_anterior: EstadoNuevaClave, formData: FormData): Promise<EstadoNuevaClave> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  if (!email || !puedeElegirClave(data?.claims)) redirect("/recuperar?vencido=1");

  const validacion = nuevaClave.safeParse({ password: formData.get("password") ?? "", repetir: formData.get("repetir") ?? "" });
  if (!validacion.success) return { error: validacion.error.issues[0].message };

  const { error } = await supabase.auth.updateUser({ password: validacion.data.password });
  if (error) return { error: mensajeRecuperacion(error.code) };

  // Entrar con la contraseña nueva: la sesión pasa a ser un ingreso normal (cuenta para el bloqueo).
  await supabase.auth.signInWithPassword({ email, password: validacion.data.password });
  (await cookies()).delete(COOKIE_BLOQUEO);
  // A otra pantalla: esta exige la sesión del link, que ya se reemplazó por la de la contraseña.
  redirect("/nueva-clave/lista");
}
