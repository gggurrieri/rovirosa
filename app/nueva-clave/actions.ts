"use server";

import { redirect } from "next/navigation";
import { destinoSinPermiso, mensajeRecuperacion, nuevaClave, puedeElegirClave } from "@/lib/recuperar";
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
  if (!email || !puedeElegirClave(data?.claims)) redirect(destinoSinPermiso(data?.claims));

  const validacion = nuevaClave.safeParse({ password: formData.get("password") ?? "", repetir: formData.get("repetir") ?? "" });
  if (!validacion.success) return { error: validacion.error.issues[0].message };

  const { error } = await supabase.auth.updateUser({ password: validacion.data.password });
  if (error) return { error: mensajeRecuperacion(error.code) };

  // Si la contraseña vieja estaba en manos de otro, sus sesiones se cierran.
  await supabase.auth.signOut({ scope: "others" });
  // Entrar con la contraseña nueva: la sesión pasa a ser un ingreso normal. El bloqueo por
  // inactividad NO se levanta: con el celular de otro en la mano, el mail no reemplaza al Face ID.
  const { error: alEntrar } = await supabase.auth.signInWithPassword({ email, password: validacion.data.password });
  if (alEntrar) redirect("/login");
  // A otra pantalla: esta exige la sesión del link, que ya se reemplazó por la de la contraseña.
  redirect("/nueva-clave/lista");
}
