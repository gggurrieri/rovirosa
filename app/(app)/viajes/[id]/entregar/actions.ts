"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { DatosEntrega, ResultadoEntrega } from "@/components/entrega/FormularioEntrega";
import { linkWhatsAppA, normalizarWhatsApp } from "@/lib/recordatorio";
import { mensajeChofer } from "@/lib/constancias";
import { registrarEntrega } from "@/lib/entregas-servidor";
import { mensajeDeBase } from "@/lib/errores";
import { crearClienteServidor } from "@/lib/supabase/server";
import { urlBase } from "@/lib/url-base";

/** El dueño o administración entregan desde la app (por ejemplo, Rodrigo con la Amarok). */
export async function entregarDesdeApp(viajeId: string, d: DatosEntrega): Promise<ResultadoEntrega> {
  await exigirAppAccion();
  if (!z.guid().safeParse(viajeId).success) return { ok: false, error: "No se encontró el viaje." };
  const supabase = await crearClienteServidor();
  const r = await registrarEntrega((fn, args) => supabase.rpc(fn, args), "registrar_constancia", { p_viaje_id: viajeId }, d);
  if (r.ok) revalidatePath(`/viajes/${viajeId}`);
  return r;
}

export type EstadoLink = { error: string | null; link?: string; whatsapp?: string };

/** Link de entrega para el chofer (el vigente, o uno nuevo si se pide). Devuelve también el WhatsApp listo. */
export async function linkChofer(_anterior: EstadoLink, formData: FormData): Promise<EstadoLink> {
  await exigirAppAccion();
  const id = z.guid().safeParse(formData.get("viaje_id"));
  if (!id.success) return { error: "No se encontró el viaje." };
  const nuevo = formData.get("nuevo") === "1";
  const supabase = await crearClienteServidor();
  const { data: token, error } = await supabase.rpc("link_entrega", { p_viaje_id: id.data, p_nuevo: nuevo });
  if (error) return { error: mensajeDeBase(error) };
  const { data: v } = await supabase.from("viajes").select("numero, origen, destino, choferes(nombre, telefono)").eq("id", id.data).maybeSingle();
  const chofer = v?.choferes as unknown as { nombre: string; telefono: string | null } | null;
  const link = `${await urlBase()}/entrega/${token}`;
  const numero = normalizarWhatsApp(chofer?.telefono ?? "");
  const texto = mensajeChofer({ chofer: chofer?.nombre ?? null, numero: Number(v?.numero), origen: v?.origen ?? "", destino: v?.destino ?? "", link });
  return { error: null, link, whatsapp: numero ? linkWhatsAppA(numero, texto) : `https://wa.me/?text=${encodeURIComponent(texto)}` };
}

export async function anularLinkChofer(_anterior: EstadoLink, formData: FormData): Promise<EstadoLink> {
  await exigirAppAccion();
  const id = z.guid().safeParse(formData.get("viaje_id"));
  if (!id.success) return { error: "No se encontró el viaje." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("anular_link_entrega", { p_viaje_id: id.data });
  if (error) return { error: mensajeDeBase(error) };
  return { error: null };
}

/** Anular una constancia mal cargada (con motivo): libera sus autos para volver a entregarlos. */
export async function anularConstancia(viajeId: string, id: string, motivo: string): Promise<{ error: string | null }> {
  await exigirAppAccion();
  if (!z.guid().safeParse(id).success || !z.guid().safeParse(viajeId).success) return { error: "No se encontró la constancia." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("anular_constancia", { p_id: id, p_motivo: String(motivo ?? "").slice(0, 500) });
  if (error) return { error: mensajeDeBase(error) };
  revalidatePath(`/viajes/${viajeId}`);
  return { error: null };
}

/** Link nuevo para la constancia (el anterior deja de andar; vale 90 días). */
export async function renovarLinkConstancia(viajeId: string, id: string): Promise<{ error: string | null }> {
  await exigirAppAccion();
  if (!z.guid().safeParse(id).success || !z.guid().safeParse(viajeId).success) return { error: "No se encontró la constancia." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("renovar_link_constancia", { p_id: id });
  if (error) return { error: mensajeDeBase(error) };
  revalidatePath(`/viajes/${viajeId}`);
  return { error: null };
}
