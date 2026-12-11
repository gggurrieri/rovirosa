/**
 * Envío de notificaciones Web Push. Lo usan la función programada de Netlify (notificar.mts) y
 * la acción «Probar» de la pantalla. NO importa server-only porque las funciones de Netlify no lo
 * pueden cargar, pero nunca se importa desde un componente de cliente: lleva la clave privada VAPID.
 * La lógica es pura (el envío real se inyecta) para poder probarla sin red.
 */
import { contenidoPush, endpointPermitido, suscripcionVencida } from "./notificaciones";

export type SuscripcionPush = { id: string; endpoint: string; p256dh: string; auth: string };
export type NotificacionPendiente = { id: string; tipo: string; datos: unknown; url: string; suscripciones: SuscripcionPush[] | null };
export type ResultadoEnvio = { id: string; ok: boolean; error: string | null; bajas: string[] };

/** Lo que hace web-push: manda el texto cifrado al servicio de push del navegador. */
export type Enviar = (s: { endpoint: string; keys: { p256dh: string; auth: string } }, cuerpo: string) => Promise<unknown>;

/** Errores del servicio de push sin datos del usuario (status y poco más). */
function describir(e: unknown): { status?: number; texto: string } {
  const status = typeof e === "object" && e !== null && "statusCode" in e ? Number((e as { statusCode: unknown }).statusCode) : undefined;
  const texto = status ? `push ${status}` : e instanceof Error ? e.message.slice(0, 120) : "error desconocido";
  return { status, texto };
}

/**
 * Manda una notificación a todos los dispositivos de su usuario. Sale bien si llegó a uno.
 * Los dispositivos que el servicio de push da por borrados (404/410) vuelven como «bajas».
 */
export async function enviarNotificacion(n: NotificacionPendiente, enviar: Enviar): Promise<ResultadoEnvio> {
  const contenido = contenidoPush(n);
  if (!contenido) return { id: n.id, ok: false, error: "datos inválidos", bajas: [] };
  const cuerpo = JSON.stringify(contenido);
  const subs = (n.suscripciones ?? []).filter((s) => endpointPermitido(s.endpoint));
  if (subs.length === 0) return { id: n.id, ok: false, error: "sin dispositivos", bajas: [] };

  const resultados = await Promise.all(
    subs.map(async (s) => {
      try {
        await enviar({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, cuerpo);
        return { id: s.id, ok: true as const };
      } catch (e) {
        return { id: s.id, ok: false as const, ...describir(e) };
      }
    }),
  );
  const ok = resultados.some((r) => r.ok);
  const bajas = resultados.filter((r) => !r.ok && suscripcionVencida(r.status)).map((r) => r.id);
  const primerError = resultados.find((r): r is Extract<(typeof resultados)[number], { ok: false }> => !r.ok);
  return { id: n.id, ok, error: ok || !primerError ? null : primerError.texto, bajas };
}

/**
 * En tandas, para no abrir cientos de conexiones a la vez. Con `hasta` (ms de Date.now()), no
 * arranca otra tanda después de esa hora: la función programada tiene un tiempo máximo, y lo que
 * quede sin mandar sale en la próxima corrida (la base ya contó el intento).
 */
export async function enviarTodas(ns: NotificacionPendiente[], enviar: Enviar, tanda = 20, hasta = Infinity, ahora = Date.now): Promise<ResultadoEnvio[]> {
  const salida: ResultadoEnvio[] = [];
  for (let i = 0; i < ns.length && ahora() < hasta; i += tanda) salida.push(...(await Promise.all(ns.slice(i, i + tanda).map((n) => enviarNotificacion(n, enviar)))));
  return salida;
}

/** Claves VAPID de las variables de entorno (null si faltan: no se manda nada). */
export function clavesVapid(): { publica: string; privada: string; asunto: string } | null {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  if (!publica || !privada) return null;
  return { publica, privada, asunto: process.env.VAPID_SUBJECT || "https://trakroad.netlify.app" };
}

/** El envío real con web-push. Si faltan las claves, null. Los avisos viejos no sirven: viven 12 h. */
export async function enviadorWebPush(): Promise<Enviar | null> {
  const claves = clavesVapid();
  if (!claves) return null;
  const webpush = await import("web-push");
  const vapidDetails = { subject: claves.asunto, publicKey: claves.publica, privateKey: claves.privada };
  return (s, cuerpo) => webpush.sendNotification(s, cuerpo, { TTL: 12 * 3600, timeout: 5000, urgency: "normal", vapidDetails });
}
