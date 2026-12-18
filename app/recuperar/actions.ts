"use server";

import { anotarMail, inicio } from "@/lib/flujos";
import { emailRecuperar, mensajeRecuperacion } from "@/lib/recuperar";
import { crearClienteServidor } from "@/lib/supabase/server";
import { urlSitio } from "@/lib/url-base";

/** La respuesta tarda siempre al menos esto: si no, la demora diría si el email tiene usuario. */
const DEMORA_MINIMA_MS = 1500;

export type EstadoRecuperar = { error: string | null; email: string; enviado: boolean };

/**
 * Pide a Supabase el mail con el link para elegir una contraseña nueva. La respuesta es la misma
 * exista o no el email: así nadie puede averiguar quién usa TrakRoad probando emails.
 */
export async function pedirRecuperacion(_anterior: EstadoRecuperar, formData: FormData): Promise<EstadoRecuperar> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const validacion = emailRecuperar.safeParse(email);
  if (!validacion.success) return { error: validacion.error.issues[0].message, email, enviado: false };

  const desde = Date.now();
  const supabase = await crearClienteServidor();
  // Supabase solo acepta volver a direcciones de su lista permitida, y la dirección es fija.
  const redirectTo = `${await urlSitio()}/auth/recuperar`;
  const medido = inicio();
  const pedido = supabase.auth.resetPasswordForEmail(validacion.data, { redirectTo });
  // Si el mail no sale (SMTP caído), la pantalla igual dice «te mandamos el mail»: lo anotado
  // dispara el aviso por Telegram a soporte.
  anotarMail(supabase, medido, pedido);
  // Se espera como mucho la demora mínima: Supabase solo intenta mandar si el email tiene usuario,
  // así que con el SMTP lento o caído una espera más larga diría quién usa TrakRoad. Lo que tarde
  // más sigue en segundo plano y se anota igual.
  const respuesta = await Promise.race([
    pedido.catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), DEMORA_MINIMA_MS)),
  ]);
  const error = respuesta?.error;
  // «Muchos mails seguidos» solo pasa si el email tiene usuario (Supabase manda uno por minuto): se
  // responde igual que si hubiera salido. Solo se avisa el email mal escrito, que no revela nada.
  const espera = DEMORA_MINIMA_MS - (Date.now() - desde);
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  if (error?.code === "email_address_invalid") return { error: mensajeRecuperacion(error.code), email, enviado: false };
  return { error: null, email, enviado: true };
}
