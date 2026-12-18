import { headers } from "next/headers";

/** "https://dominio" de la app, tal como lo ve quien hizo el pedido (Netlify pasa x-forwarded-*). */
export async function urlBase(): Promise<string> {
  const encabezados = await headers();
  const host = encabezados.get("x-forwarded-host") ?? encabezados.get("host") ?? "";
  const protocolo = encabezados.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocolo}://${host}`;
}

/**
 * La dirección fija del sitio para los links que van por mail (recuperar contraseña, confirmar el
 * registro): no se arma con los encabezados del pedido, que manda quien visita. En Netlify sale de
 * su variable URL (la dirección principal, https://trakroad.com.ar); en las pruebas, del pedido.
 */
export async function urlSitio(): Promise<string> {
  if (process.env.NETLIFY === "true" && process.env.URL) return process.env.URL.replace(/\/$/, "");
  return urlBase();
}
