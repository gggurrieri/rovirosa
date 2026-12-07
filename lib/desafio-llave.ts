// Face ID más rápido: el "desafío" de la llave de acceso se le pide a Supabase apenas se abre la
// app bloqueada (con un script chiquito, antes de que cargue el resto), en vez de esperar a que
// cargue todo y recién ahí pedirlo. El desafío es público (no da acceso a nada: hay que firmarlo
// con la llave del equipo), y para pedirlo alcanza la clave pública (anon).

/** Lo que devuelve Supabase en /auth/v1/passkeys/authentication/options. */
export type Desafio = { challenge_id: string; expires_at: number; options: { challenge: string; [k: string]: unknown } };

/**
 * Un desafío pedido por adelantado se usa solo si tiene menos de 2 minutos (Supabase les da 5).
 * Se mide con el reloj del celular contra sí mismo (cuándo se pidió), no contra la hora de
 * Supabase: si el celular tiene la hora corrida, igual funciona.
 */
export const EDAD_MAXIMA_DESAFIO_MS = 120_000;

const URL_OK = /^https?:\/\/[a-z0-9.:-]+$/i;
const CLAVE_OK = /^[\w.-]+$/;

/**
 * Script para el <head>: pide el desafío y deja la promesa en window.__trDesafio.
 * Con `soloSiBloqueado`, solo si el script del bloqueo ya marcó la página como bloqueada.
 * Devuelve "" si la URL o la clave tienen algo raro (van dentro de un <script>).
 */
export function scriptDesafio(url: string, anonKey: string, soloSiBloqueado: boolean): string {
  if (!URL_OK.test(url) || !CLAVE_OK.test(anonKey)) return "";
  const cond = soloSiBloqueado ? `if(document.documentElement.dataset.bloqueado!=="1")return;` : "";
  return `(function(){try{${cond}if(!window.PublicKeyCredential||!window.fetch)return;window.__trDesafio={t:Date.now(),p:fetch(${JSON.stringify(`${url}/auth/v1/passkeys/authentication/options`)},{method:"POST",headers:{apikey:${JSON.stringify(anonKey)},"content-type":"application/json","x-supabase-api-version":"2024-01-01"},body:"{}"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}}catch(e){}})()`;
}

/** ¿Sirve este desafío? Que tenga la forma esperada y se haya pedido hace poco. */
export function desafioUsable(d: unknown, edadMs: number): d is Desafio {
  if (!d || typeof d !== "object" || !(edadMs >= 0 && edadMs < EDAD_MAXIMA_DESAFIO_MS)) return false;
  const x = d as Partial<Desafio>;
  return typeof x.challenge_id === "string" && !!x.options && typeof x.options.challenge === "string";
}

/**
 * El desafío pedido por adelantado, si todavía sirve. Se usa una sola vez (Supabase lo borra al
 * verificar): después de tomarlo, queda vacío y el próximo intento pide uno nuevo.
 */
export async function tomarDesafioAnticipado(): Promise<Desafio | null> {
  const w = window as unknown as { __trDesafio?: { t: number; p: Promise<unknown> } };
  const previo = w.__trDesafio;
  delete w.__trDesafio;
  if (!previo) return null;
  try {
    const d = await previo.p;
    return desafioUsable(d, Date.now() - previo.t) ? d : null;
  } catch {
    return null;
  }
}
