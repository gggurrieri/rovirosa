// Leer, sin red y sin verificar nada, si la cookie de sesión de Supabase ya venció.
// Sirve para una sola decisión: no dejar que una pantalla (que no puede guardar cookies) intente
// renovar la sesión. Renovar gasta el "refresh token" y, si la cookie nueva no se guarda, el
// celular queda con uno ya usado y Supabase termina cerrando la sesión.
// NUNCA usar esto para decidir permisos: eso lo hace getClaims() (firma verificada) y RLS.

export type CookieSimple = { name: string; value: string };
export type EstadoSesionCookies = "sin_sesion" | "vigente" | "vencida";

/**
 * Margen: a menos de 120 s de vencer ya se trata como vencida. Tiene que ser MAYOR que el margen
 * con que Supabase decide renovar (EXPIRY_MARGIN_MS = 90 s en @supabase/auth-js): si no, entre
 * los dos márgenes una pantalla creería el pase vigente y Supabase lo renovaría sin poder guardarlo.
 */
export const MARGEN_VENCIMIENTO_SEG = 120;

const NOMBRE = /^sb-[a-z0-9]+-auth-token(?:\.(\d+))?$/;

/** Las cookies de la sesión de Supabase (una sola o partida en .0, .1, …). */
export function esCookieDeSesion(nombre: string) {
  return NOMBRE.test(nombre);
}

/** Une las partes de la cookie de sesión y devuelve el texto guardado (o null si no hay). */
export function textoDeSesion(cookies: CookieSimple[]): string | null {
  const unica = cookies.find((c) => {
    const m = NOMBRE.exec(c.name);
    return m !== null && m[1] === undefined;
  });
  if (unica?.value) return unica.value;
  const partes = cookies
    .map((c) => ({ c, m: NOMBRE.exec(c.name) }))
    .filter((x) => x.m?.[1] !== undefined)
    .sort((a, b) => Number(a.m![1]) - Number(b.m![1]));
  if (partes.length === 0) return null;
  // Partes consecutivas desde 0 (como las arma @supabase/ssr); si falta una, no se puede leer.
  if (partes.some((p, i) => Number(p.m![1]) !== i)) return null;
  return partes.map((p) => p.c.value).join("") || null;
}

/** Cuándo vence (segundos desde 1970) la sesión guardada en las cookies, o null si no se puede leer. */
export function vencimientoDeSesion(cookies: CookieSimple[]): number | null {
  const texto = textoDeSesion(cookies);
  if (!texto) return null;
  try {
    const json = texto.startsWith("base64-") ? Buffer.from(texto.slice(7), "base64url").toString("utf8") : decodeURIComponent(texto);
    const sesion = JSON.parse(json) as { expires_at?: unknown; access_token?: unknown };
    if (typeof sesion.expires_at === "number") return sesion.expires_at;
    if (typeof sesion.access_token === "string") {
      const exp = JSON.parse(Buffer.from(sesion.access_token.split(".")[1] ?? "", "base64url").toString("utf8")).exp;
      return typeof exp === "number" ? exp : null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * sin_sesion: no hay cookie de sesión (o no se puede leer: se trata igual que sin sesión).
 * vencida: hay sesión pero el pase de acceso ya venció (o vence en menos de 30 s): hay que renovar.
 * vigente: el pase sigue valiendo (igual hay que verificar la firma con getClaims).
 */
export function estadoSesionCookies(cookies: CookieSimple[], ahoraSeg: number): EstadoSesionCookies {
  if (!textoDeSesion(cookies)) return "sin_sesion";
  const vence = vencimientoDeSesion(cookies);
  if (vence === null) return "sin_sesion";
  return vence - MARGEN_VENCIMIENTO_SEG <= ahoraSeg ? "vencida" : "vigente";
}
