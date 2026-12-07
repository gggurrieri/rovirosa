// Face ID y bloqueo por inactividad: lógica pura (sin navegador), para poder probarla.
// Las llaves de acceso (passkeys) las verifica Supabase Auth; el celular hace el
// reconocimiento y ningún dato de la cara llega al sistema.

/** Claves de localStorage. Llevan el id del usuario: un mismo equipo puede usarlo más de una persona. */
export const claveUltimoUso = (userId: string) => `trakroad_uso:${userId}`;
export const claveLlave = (userId: string) => `trakroad_llave:${userId}`;
/** Este equipo tiene al menos una llave de TrakRoad: el login muestra primero "Entrar con Face ID". */
export const CLAVE_EQUIPO_CON_LLAVE = "trakroad_equipo_con_llave";
export const claveOfertaLlave = (userId: string) => `trakroad_oferta_llave:${userId}`;

/** Minutos de bloqueo según el rol (cada empresa los configura). El chofer, como el dueño. */
export function minutosBloqueo(rol: string, empresa: { dueno: number; administrativo: number }): number {
  return rol === "administrativo" ? empresa.administrativo : empresa.dueno;
}

/** ¿Pasó más tiempo sin uso que el permitido? 0 minutos = no se bloquea nunca. */
export function debeBloquear(ultimoUso: number | null, ahora: number, minutos: number): boolean {
  if (minutos <= 0 || ultimoUso === null || !Number.isFinite(ultimoUso)) return false;
  return ahora - ultimoUso > minutos * 60_000;
}

/** Si dijo "Ahora no", se vuelve a ofrecer Face ID a los 30 días. */
export function debeOfrecerLlave(ahoraNo: number | null, ahora: number): boolean {
  return ahoraNo === null || !Number.isFinite(ahoraNo) || ahora - ahoraNo > 30 * 86_400_000;
}

export type Sistema = "ios" | "android" | "mac" | "windows" | "otro";

export function sistemaDe(userAgent: string): Sistema {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "mac";
  if (/Windows/i.test(userAgent)) return "windows";
  return "otro";
}

/** Cómo se llama el desbloqueo en cada equipo, para que el botón hable el idioma del usuario. */
export function nombreDesbloqueo(s: Sistema): string {
  return { ios: "Face ID", android: "huella", mac: "Touch ID", windows: "Windows Hello", otro: "llave de acceso" }[s];
}

/** Nombre de la llave en la lista de "Mis llaves de acceso". */
export function nombreEquipo(s: Sistema): string {
  return { ios: "iPhone", android: "Celular Android", mac: "Mac", windows: "Computadora con Windows", otro: "Otro equipo" }[s];
}

/** Errores de Face ID en español. null = el usuario canceló: no hace falta mostrar nada. */
export function mensajeErrorLlave(error: { name?: string; code?: string; message?: string } | null): string | null {
  if (!error) return null;
  const texto = `${error.name ?? ""} ${error.code ?? ""} ${error.message ?? ""}`;
  if (/NotAllowedError|ERROR_CEREMONY_ABORTED|AbortError|cancel/i.test(texto)) return null;
  if (/InvalidStateError|ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED/i.test(texto)) return "Este equipo ya tiene una llave tuya. Ya podés entrar con ella.";
  if (/not support|NotSupportedError/i.test(texto)) return "Este equipo no permite entrar con llave de acceso. Entrá con tu email y contraseña.";
  if (/webauthn_challenge_expired/i.test(texto)) return "Tardó demasiado. Probá de nuevo.";
  if (/sin_verificacion/i.test(texto)) return "Tu equipo no pidió Face ID, huella ni código. Activalo en el celular o entrá con tu email y contraseña.";
  if (/error_temporal|fetch|network|Failed to fetch|5\d\d/i.test(texto)) return "No se pudo conectar. Revisá la señal y probá de nuevo.";
  if (/webauthn_verification_failed|not_found|credential/i.test(texto))
    return "No reconocimos la llave de este equipo. Entrá con tu email y contraseña y volvé a activar Face ID.";
  return "No se pudo usar la llave de acceso. Probá de nuevo o entrá con tu email y contraseña.";
}

/**
 * Script que corre ANTES de mostrar la página: si toca bloquear, oculta el contenido para que
 * no se vean montos ni un instante. Misma regla que debeBloquear(), escrita en JS plano.
 * Solo bloquea en equipos con llave de acceso: sin llave, desbloquear exigiría la contraseña
 * cada pocos minutos y el dueño dejaría de usar la app.
 */
export function scriptBloqueo(userId: string, minutos: number): string {
  // El id va dentro de un <script>: solo se acepta un UUID (si no, no hay script).
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return "";
  const u = JSON.stringify(userId);
  return `(function(){try{var m=${Number(minutos) || 0};if(!m||!localStorage.getItem("trakroad_llave:"+${u}))return;var t=Number(localStorage.getItem("trakroad_uso:"+${u}));if(t&&Date.now()-t>m*60000)document.documentElement.dataset.bloqueado="1"}catch(e){}})()`;
}

// ---------------------------------------------------------------------------
// Bloqueo también en el servidor: una cookie httpOnly (el JavaScript de la página no la ve)
// con quién, cuántos minutos y la última actividad. El proxy la revisa en cada pedido: si
// pasó el tiempo, manda a /desbloquear (así no alcanza con escribir una dirección, ver el
// código de la página o apagar JavaScript). Solo existe en equipos con llave de acceso.
// ---------------------------------------------------------------------------
export const COOKIE_BLOQUEO = "tr_bloqueo";

export type CookieBloqueo = { uid: string; minutos: number; ts: number };

export const armarCookieBloqueo = (c: CookieBloqueo) => `${c.uid}.${c.minutos}.${c.ts}`;

export function leerCookieBloqueo(valor: string | undefined): CookieBloqueo | null {
  const m = /^([0-9a-f-]{36})\.(\d{1,3})\.(\d{10,14})$/i.exec(valor ?? "");
  return m ? { uid: m[1], minutos: Number(m[2]), ts: Number(m[3]) } : null;
}

/** "libre": seguir (y renovar la actividad); "bloqueado": pedir Face ID antes de mostrar nada. */
export function estadoBloqueoServidor(c: CookieBloqueo | null, uid: string, ahora: number): "sin_bloqueo" | "libre" | "bloqueado" {
  if (!c || c.uid !== uid || c.minutos <= 0) return "sin_bloqueo";
  return debeBloquear(c.ts, ahora, c.minutos) ? "bloqueado" : "libre";
}

type Amr = { method?: string; timestamp?: number }[];

/** Segundos desde que la persona se identificó (contraseña o llave), según el token. null si no se sabe. */
export function segundosDesdeAutenticacion(claims: { amr?: unknown } | null | undefined, ahoraSeg: number): number | null {
  const amr = Array.isArray(claims?.amr) ? (claims.amr as Amr) : [];
  // Solo cuentan la contraseña y la llave (no un link de invitación o de recuperación)
  const validos = amr.filter((a) => /^(password|passkey|webauthn|mfa\/webauthn)$/.test(String(a?.method)));
  const ultimo = Math.max(0, ...validos.map((a) => (typeof a?.timestamp === "number" ? a.timestamp : 0)));
  return ultimo > 0 ? Math.max(0, ahoraSeg - ultimo) : null;
}

/** ¿Se identificó hace poco? (para agregar una llave o desbloquear sin volver a preguntar) */
export const autenticacionReciente = (claims: { amr?: unknown } | null | undefined, ahoraSeg: number, limiteSeg: number) => {
  const s = segundosDesdeAutenticacion(claims, ahoraSeg);
  return s !== null && s <= limiteSeg;
};

/**
 * A dónde volver después de desbloquear: solo rutas propias (nunca otro sitio). Se normaliza como
 * lo haría el navegador (que borra tabulaciones y saltos de línea: "/\t/malo.com" → "//malo.com").
 */
export function destinoSeguro(volver: string | null | undefined): string {
  if (!volver || !volver.startsWith("/") || /[\u0000-\u001f\\]/.test(volver)) return "/";
  try {
    const base = "https://trakroad.invalid";
    const u = new URL(volver, base);
    if (u.origin !== base || u.pathname.startsWith("/desbloquear")) return "/";
    return `${u.pathname}${u.search}`;
  } catch {
    return "/";
  }
}

/** Defensa extra en las rutas del bloqueo: el pedido tiene que venir de la propia app. */
export function mismoOrigen(origin: string | null, host: string | null): boolean {
  if (!origin) return true; // los navegadores lo mandan siempre en POST; sin Origin, lo cubre SameSite
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
