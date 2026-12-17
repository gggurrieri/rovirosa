// «Olvidé mi contraseña»: reglas puras (sin red). Lo usan /recuperar, /auth/recuperar y /nueva-clave.
import { z } from "zod";

/** Cuánto vale el permiso para elegir la contraseña nueva después de abrir el link del mail. */
export const MINUTOS_PARA_ELEGIR = 15;

type Amr = { method?: unknown; timestamp?: unknown }[];

/**
 * ¿Entró hace poco con el link del mail de recuperación? Solo así se puede elegir una contraseña
 * nueva sin saber la anterior: con una sesión abierta cualquiera (un celular prestado) no alcanza.
 */
export function vieneDelLinkDeRecuperacion(claims: { amr?: unknown } | null | undefined, ahoraSeg: number): boolean {
  const amr = Array.isArray(claims?.amr) ? (claims.amr as Amr) : [];
  const ultimo = Math.max(
    0,
    ...amr.filter((a) => /^(recovery|otp)$/.test(String(a?.method))).map((a) => (typeof a?.timestamp === "number" ? a.timestamp : 0)),
  );
  return ultimo > 0 && ahoraSeg - ultimo <= MINUTOS_PARA_ELEGIR * 60;
}

/** Lo mismo, con la hora actual (para pantallas y acciones del servidor). */
export const puedeElegirClave = (claims: { amr?: unknown } | null | undefined) => vieneDelLinkDeRecuperacion(claims, Math.floor(Date.now() / 1000));

export const emailRecuperar = z.email({ error: "Revisá el email: no parece válido." });

export const nuevaClave = z
  .object({
    password: z.string().min(8, { error: "La contraseña tiene que tener al menos 8 caracteres." }).max(72, { error: "Es muy larga: hasta 72 caracteres." }),
    repetir: z.string(),
  })
  .refine((d) => d.password === d.repetir, { error: "Las dos contraseñas no coinciden. Escribilas de nuevo.", path: ["repetir"] });

/** Errores de Supabase al pedir el mail o al guardar la contraseña, en criollo. */
export function mensajeRecuperacion(codigo: string | undefined): string {
  switch (codigo) {
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Se pidieron muchos mails en poco tiempo. Esperá unos minutos y probá de nuevo.";
    case "same_password":
      return "Esa es tu contraseña actual. Elegí una distinta.";
    case "weak_password":
      return "La contraseña es muy fácil de adivinar. Probá con una más larga.";
    case "email_address_invalid":
      return "Revisá el email: no parece válido.";
    default:
      return "No pudimos completar el pedido. Revisá la conexión y probá de nuevo.";
  }
}
