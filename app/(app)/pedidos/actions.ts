"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { pedidoDeLugar } from "@/lib/datos-pedidos";
import { linkWhatsAppCliente } from "@/lib/envio-constancia";
import { hoyEnArgentina } from "@/lib/formato";
import { mensajeDeBase } from "@/lib/errores";
import { mensajeAprobado, mensajeRechazo, motivoRechazo, type PedidoOficina, textoMotivoRechazo } from "@/lib/salidas";
import { linkSeguimiento } from "@/lib/seguimiento";
import { crearClienteServidor } from "@/lib/supabase/server";
import { urlSitio } from "@/lib/url-base";

export type EstadoResolver =
  | { estado: "inicio" }
  | { estado: "cambio_fecha"; fecha: string }
  | { estado: "error"; error: string };

const id = z.guid();

function revalidar(p?: Pick<PedidoOficina, "viaje_id"> | null) {
  revalidatePath("/pedidos", "layout");
  revalidatePath("/");
  if (p) revalidatePath(`/viajes/${p.viaje_id}`);
}

/** Datos del mensaje de WhatsApp, con el link de seguimiento del cliente (la base lo crea o lo estira). */
async function datosMensaje(p: PedidoOficina) {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.rpc("link_seguimiento", { p_cliente_id: p.cliente_id });
  const token = (data as { token?: string } | null)?.token;
  const link = token ? linkSeguimiento(await urlSitio(), token) : "";
  return { cliente: p.cliente, lugares: p.lugares, salida: p.salida, destino: p.destino, retiro: p.retiro, entrega: p.entrega, link };
}

/**
 * «Aprobar N lugares»: reserva los lugares en el viaje (sin autos ni precio). Si la salida cambió de
 * fecha, pide confirmación. Al aprobar, vuelve al pedido con «Avisarle».
 */
export async function aprobarPedido(_previo: EstadoResolver, form: FormData): Promise<EstadoResolver> {
  await exigirAppAccion();
  const v = id.safeParse(form.get("pedido_id"));
  if (!v.success) return { estado: "error", error: "No se encontró el pedido." };
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("aprobar_pedido_lugar", { p_pedido: v.data, p_confirmar_cambio: form.get("confirmar") === "1" });
  if (error) return { estado: "error", error: mensajeDeBase(error) };
  const r = data as { ok: boolean; cambio_fecha?: string };
  if (!r.ok && r.cambio_fecha) return { estado: "cambio_fecha", fecha: r.cambio_fecha };
  // Aprobó confirmando la fecha nueva (y el mensaje de «Avisarle» la dice): queda como avisado
  if (form.get("confirmar") === "1") await supabase.rpc("marcar_aviso_salida", { p_pedido: v.data });
  revalidar(null);
  redirect(`/pedidos/${v.data}`);
}

/** «Avisar por WhatsApp» del cambio de fecha: el viaje deja de pedir el aviso hasta otro cambio. */
export async function marcarAvisoSalida(pedidoId: string, viajeId: string): Promise<void> {
  await exigirAppAccion();
  const v = id.safeParse(pedidoId);
  const vj = id.safeParse(viajeId);
  if (!v.success || !vj.success) return;
  const supabase = await crearClienteServidor();
  await supabase.rpc("marcar_aviso_salida", { p_pedido: v.data });
  revalidar({ viaje_id: vj.data });
}

/** «Aprobar» desde una fila (Inicio, viaje, lista): si sale bien o hay algo que decidir, va al pedido. */
export async function aprobarDesdeFila(form: FormData): Promise<void> {
  await exigirAppAccion();
  const v = id.safeParse(form.get("pedido_id"));
  if (!v.success) redirect("/pedidos");
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("aprobar_pedido_lugar", { p_pedido: v.data, p_confirmar_cambio: false });
  revalidar(null);
  const r = data as { ok: boolean; cambio_fecha?: string } | null;
  // El pedido dice si otra persona ya lo resolvió («Ya lo resolvió … a las HH:MM») o por qué no se pudo
  if (error) redirect(`/pedidos/${v.data}?fallo=1`);
  redirect(r && !r.ok ? `/pedidos/${v.data}?confirmar=1` : `/pedidos/${v.data}`);
}

/** «No puedo»: rechaza con el motivo y, si se pidió, abre WhatsApp con la respuesta armada. */
export async function rechazarPedido(_previo: EstadoResolver, form: FormData): Promise<EstadoResolver> {
  await exigirAppAccion();
  const v = id.safeParse(form.get("pedido_id"));
  if (!v.success) return { estado: "error", error: "No se encontró el pedido." };
  const motivo = motivoRechazo(form.get("motivo"));
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("rechazar_pedido_lugar", { p_pedido: v.data, p_motivo: textoMotivoRechazo(motivo) });
  if (error) return { estado: "error", error: mensajeDeBase(error) };
  const p = await pedidoDeLugar(v.data);
  revalidar(p && p !== "error" ? p : null);
  if (form.get("avisar") === "1" && p && p !== "error") {
    redirect(linkWhatsAppCliente(p.whatsapp, mensajeRechazo(motivo, await datosMensaje(p), hoyEnArgentina())).href);
  }
  redirect(`/pedidos/${v.data}`);
}

/** «📲 Avisarle a …»: el mensaje de confirmación por WhatsApp (no cambia nada en la base). */
export async function avisarAprobado(form: FormData): Promise<void> {
  await exigirAppAccion();
  const v = id.safeParse(form.get("pedido_id"));
  if (!v.success) redirect("/pedidos");
  const p = await pedidoDeLugar(v.data);
  if (!p || p === "error") redirect(`/pedidos/${v.data}`);
  redirect(linkWhatsAppCliente(p.whatsapp, mensajeAprobado(await datosMensaje(p), hoyEnArgentina())).href);
}

/** «Deshacer»: la aprobación se vuelve atrás y el pedido queda esperando respuesta (la base lo audita). */
export async function deshacerAprobacion(_previo: EstadoResolver, form: FormData): Promise<EstadoResolver> {
  await exigirAppAccion();
  const v = id.safeParse(form.get("pedido_id"));
  if (!v.success) return { estado: "error", error: "No se encontró el pedido." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("deshacer_aprobacion", { p_pedido: v.data });
  if (error) return { estado: "error", error: mensajeDeBase(error) };
  const p = await pedidoDeLugar(v.data);
  revalidar(p && p !== "error" ? p : null);
  redirect(`/pedidos/${v.data}`);
}

/** «Liberar reserva»: queda cancelada con motivo (nada se borra). */
export async function liberarReserva(_previo: EstadoResolver, form: FormData): Promise<EstadoResolver> {
  await exigirAppAccion();
  const v = id.safeParse(form.get("pedido_id"));
  if (!v.success) return { estado: "error", error: "No se encontró el pedido." };
  const motivo = String(form.get("motivo") ?? "").trim().slice(0, 300);
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cancelar_pedido_lugar", { p_pedido: v.data, p_motivo: motivo || null });
  if (error) return { estado: "error", error: mensajeDeBase(error) };
  const p = await pedidoDeLugar(v.data);
  revalidar(p && p !== "error" ? p : null);
  const volver = String(form.get("volver") ?? "");
  redirect(/^\/viajes\/[0-9a-f-]{36}$/i.test(volver) ? volver : `/pedidos/${v.data}`);
}

/** «Ya lo cargué»: los autos del pedido ya están en el viaje; la reserva deja de ocupar lugar. */
export async function marcarCargado(_previo: EstadoResolver, form: FormData): Promise<EstadoResolver> {
  await exigirAppAccion();
  const v = id.safeParse(form.get("pedido_id"));
  if (!v.success) return { estado: "error", error: "No se encontró el pedido." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("marcar_pedido_cargado", { p_pedido: v.data });
  if (error) return { estado: "error", error: mensajeDeBase(error) };
  const p = await pedidoDeLugar(v.data);
  revalidar(p && p !== "error" ? p : null);
  return { estado: "inicio" };
}

/** Interruptor «Mostrar en próximas salidas» del viaje. */
export async function publicarSalida(viaje: string, publicar: boolean): Promise<{ ok: boolean; error?: string }> {
  await exigirAppAccion();
  const v = id.safeParse(viaje);
  if (!v.success) return { ok: false, error: "No se encontró el viaje." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("publicar_salida", { p_viaje_id: v.data, p_publicar: publicar === true });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  revalidatePath(`/viajes/${v.data}`);
  return { ok: true };
}
