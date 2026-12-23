"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { z } from "zod";
import { mensajeDeBase } from "@/lib/errores";
import { endpointPermitido, esquemaPreferencias, type PreferenciasNotificacion } from "@/lib/notificaciones";
import { enviadorWebPush, enviarNotificacion } from "@/lib/push";
import { crearClienteServidor } from "@/lib/supabase/server";

export type Resultado = { ok: true } | { ok: false; error: string };

const clave = (min: number, max: number) => z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${min},${max}}$`));
const esquemaSuscripcion = z.object({
  endpoint: z.string().max(1000).refine(endpointPermitido),
  keys: z.object({ p256dh: clave(40, 200), auth: clave(10, 100) }),
});

/** Guarda este navegador como dispositivo del usuario (lo que devuelve pushManager.subscribe). */
export async function suscribir(suscripcion: unknown, userAgent: string): Promise<Resultado> {
  await exigirAppAccion();
  const v = esquemaSuscripcion.safeParse(suscripcion);
  if (!v.success) return { ok: false, error: "Este navegador no es compatible con las notificaciones." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("suscribir_push", {
    p_endpoint: v.data.endpoint,
    p_p256dh: v.data.keys.p256dh,
    p_auth: v.data.keys.auth,
    p_user_agent: String(userAgent ?? "").slice(0, 300),
  });
  return error ? { ok: false, error: mensajeDeBase(error) } : { ok: true };
}

/** Deja de mandarle a este navegador. */
export async function desuscribir(endpoint: string): Promise<Resultado> {
  await exigirAppAccion();
  if (typeof endpoint !== "string" || endpoint.length > 1000) return { ok: false, error: "No se pudo desactivar." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("desuscribir_push", { p_endpoint: endpoint });
  return error ? { ok: false, error: "No se pudo desactivar. Revisá la conexión y probá de nuevo." } : { ok: true };
}

export async function guardarPreferencias(p: PreferenciasNotificacion): Promise<Resultado> {
  await exigirAppAccion();
  const v = esquemaPreferencias.safeParse(p);
  if (!v.success) return { ok: false, error: "Revisá los datos de las notificaciones." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_preferencias_notificacion", {
    p_resumen_cobros: v.data.resumen_cobros,
    p_proximo_viaje: v.data.proximo_viaje,
    p_ocultar_montos: v.data.ocultar_montos,
    p_pagos: v.data.pagos,
    p_entregas: v.data.entregas,
    p_mantenimiento: v.data.mantenimiento,
    p_pedidos: v.data.pedidos,
    p_silencio_desde: v.data.silencio_desde,
    p_silencio_hasta: v.data.silencio_hasta,
  });
  return error ? { ok: false, error: "No se pudo guardar. Revisá la conexión y probá de nuevo." } : { ok: true };
}

/** «Probar»: una notificación a todos los dispositivos propios (la base limita a una por minuto). */
export async function probar(): Promise<Resultado> {
  await exigirAppAccion();
  const enviar = await enviadorWebPush();
  if (!enviar) return { ok: false, error: "Las notificaciones todavía no están configuradas en TrakRoad." };
  const supabase = await crearClienteServidor();
  const { data: id, error } = await supabase.rpc("probar_push");
  if (error || !id) return { ok: false, error: error ? mensajeDeBase(error) : "No se pudo probar." };
  // RLS: cada uno ve solo sus dispositivos.
  const { data: subs } = await supabase.from("suscripciones_push").select("id, endpoint, p256dh, auth").is("baja_en", null);
  const r = await enviarNotificacion({ id, tipo: "prueba", datos: null, url: "/mas/notificaciones", suscripciones: subs ?? [] }, enviar);
  await supabase.rpc("marcar_mi_prueba", { p_id: id, p_ok: r.ok, p_error: r.error, p_bajas: r.bajas });
  return r.ok ? { ok: true } : { ok: false, error: "No llegó. Desactivá y volvé a activar las notificaciones en este celular." };
}
