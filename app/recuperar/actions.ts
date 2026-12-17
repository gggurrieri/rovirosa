"use server";

import { headers } from "next/headers";
import { emailRecuperar, mensajeRecuperacion } from "@/lib/recuperar";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoRecuperar = { error: string | null; email: string; enviado: boolean };

/**
 * Pide a Supabase el mail con el link para elegir una contraseña nueva. La respuesta es la misma
 * exista o no el email: así nadie puede averiguar quién usa TrakRoad probando emails.
 */
export async function pedirRecuperacion(_anterior: EstadoRecuperar, formData: FormData): Promise<EstadoRecuperar> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const validacion = emailRecuperar.safeParse(email);
  if (!validacion.success) return { error: validacion.error.issues[0].message, email, enviado: false };

  const encabezados = await headers();
  const host = encabezados.get("x-forwarded-host") ?? encabezados.get("host") ?? "";
  const protocolo = encabezados.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");

  const supabase = await crearClienteServidor();
  // Supabase solo acepta volver a direcciones de su lista permitida: un Host falso no sirve.
  const { error } = await supabase.auth.resetPasswordForEmail(validacion.data, { redirectTo: `${protocolo}://${host}/auth/recuperar` });
  if (error) {
    // Solo se avisa lo que no revela si el email existe (demasiados pedidos, email mal escrito).
    const visibles = ["over_email_send_rate_limit", "over_request_rate_limit", "email_address_invalid"];
    if (visibles.includes(error.code ?? "")) return { error: mensajeRecuperacion(error.code), email, enviado: false };
  }
  return { error: null, email, enviado: true };
}
