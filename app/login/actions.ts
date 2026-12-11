"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_BLOQUEO } from "@/lib/bloqueo";
import { z } from "zod";
import { anotarFlujo, inicio } from "@/lib/flujos";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoLogin = { error: string | null; email: string };

const datosLogin = z.object({
  email: z.email({ error: "Revisá el email: no parece válido." }),
  password: z.string().min(1, { error: "Escribí tu contraseña." }),
});

export async function iniciarSesion(_anterior: EstadoLogin, formData: FormData): Promise<EstadoLogin> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const validacion = datosLogin.safeParse({ email, password: formData.get("password") ?? "" });
  if (!validacion.success) {
    return { error: validacion.error.issues[0].message, email };
  }

  const desde = inicio();
  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword(validacion.data);
  if (error) {
    // Sin sesión no se puede anotar (la base no sabe de qué empresa es). Si Supabase está
    // caído, lo detecta el chequeo automático de cada 10 minutos.
    return { error: mensajeDeError(error.code), email };
  }
  anotarFlujo(supabase, "login", desde);
  // Recién identificado con la contraseña: el bloqueo del servidor arranca de cero.
  (await cookies()).delete(COOKIE_BLOQUEO);
  redirect("/");
}

export async function cerrarSesion(formData?: FormData) {
  const supabase = await crearClienteServidor();
  // Este celular deja de recibir notificaciones de esta cuenta (si las tenía activas).
  const endpoint = formData?.get("endpoint_push");
  if (typeof endpoint === "string" && endpoint && endpoint.length <= 1000) {
    await supabase.rpc("desuscribir_push", { p_endpoint: endpoint }).then(
      () => {},
      () => {},
    );
  }
  await supabase.auth.signOut();
  (await cookies()).delete(COOKIE_BLOQUEO);
  // "salida": quien cierra sesión no quiere que el login le pida Face ID solo.
  redirect("/login?salida=1");
}

function mensajeDeError(codigo: string | undefined): string {
  switch (codigo) {
    case "invalid_credentials":
      return "El email o la contraseña no son correctos.";
    case "email_not_confirmed":
      return "Tu email todavía no está confirmado.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Hubo demasiados intentos. Esperá unos minutos y probá de nuevo.";
    default:
      return "No pudimos iniciar sesión. Revisá la conexión y probá de nuevo.";
  }
}
