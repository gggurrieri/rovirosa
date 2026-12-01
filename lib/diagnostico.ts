// Medición de velocidad (Más → Velocidad): en qué se va el tiempo de cada pantalla.
// Solo lee: no guarda nada ni muestra datos de nadie.

import type { crearClienteServidor } from "./supabase/server";

type ClienteSupabase = Awaited<ReturnType<typeof crearClienteServidor>>;
/** Momento en que arrancó esta copia del servidor: la primera visita después de un rato la "despierta". */
const ARRANQUE = Date.now();
let pedidos = 0;

export type Medicion = { nombre: string; ms: number; detalle?: string };

export async function medir<T>(nombre: string, fn: () => Promise<T>, detalle?: (r: T) => string): Promise<{ r: T; m: Medicion }> {
  const t0 = performance.now();
  const r = await fn();
  return { r, m: { nombre, ms: Math.round(performance.now() - t0), detalle: detalle?.(r) } };
}

/** Datos del servidor que atiende: región y si recién arrancó (arranque en frío). */
export function estadoServidor(ahora = Date.now()) {
  pedidos += 1;
  return {
    region: process.env.AWS_REGION ?? process.env.VERCEL_REGION ?? "local",
    enFrio: pedidos === 1,
    vivoHaceSeg: Math.round((ahora - ARRANQUE) / 1000),
  };
}

/** Los pasos de una pantalla típica, uno detrás del otro (como pasa hoy). */
export async function medirPantallaTipica(supabase: ClienteSupabase) {
  const t0 = performance.now();
  const sesion = await medir("Verificar la sesión", () => supabase.auth.getClaims(), (r) => (r.data?.claims ? "ok" : "sin sesión"));
  const perfil = await medir("Leer tu perfil", async () => supabase.from("perfiles").select("nombre").limit(1));
  const datos = await medir("Leer datos (como la pantalla Cobros)", async () => supabase.from("v_items_saldo").select("id", { count: "exact", head: true }));
  // Otra consulta distinta (Next.js reutiliza una idéntica dentro de la misma página): con la conexión ya abierta.
  const otraVez = await medir("Otra consulta (conexión ya abierta)", async () => supabase.from("v_items_saldo").select("id", { count: "exact", head: true }).eq("vencido", true));
  return { mediciones: [sesion.m, perfil.m, datos.m, otraVez.m], total: Math.round(performance.now() - t0) };
}
