"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { DatosEntrega, ResultadoEntrega } from "@/components/entrega/FormularioEntrega";
import type { CanalEnvio } from "@/lib/envio-constancia";
import { cambiosContacto, MAIL_VIEJO_INVALIDO } from "@/lib/envio-constancia";
import { linkWhatsAppA, normalizarWhatsApp } from "@/lib/recordatorio";
import { mensajeChofer } from "@/lib/constancias";
import { type Identificar, registrarEntrega } from "@/lib/entregas-servidor";
import { mensajeDeBase } from "@/lib/errores";
import { type AutoRepetido, estaIdentificado, mensajeRepetido, mensajeYaEstaba, versionIdentificacion } from "@/lib/identificacion-auto";
import { crearClienteServidor } from "@/lib/supabase/server";
import { urlBase } from "@/lib/url-base";

/** El dueño o administración entregan desde la app (por ejemplo, Rodrigo con la Amarok). */
export async function entregarDesdeApp(viajeId: string, d: DatosEntrega): Promise<ResultadoEntrega> {
  await exigirAppAccion();
  if (!z.guid().safeParse(viajeId).success) return { ok: false, error: "No se encontró el viaje." };
  const supabase = await crearClienteServidor();
  // Patente o chasis de los autos que no tenían, con identificar_auto (la misma de la ficha). Se
  // lee lo que tiene ahora: si ya está identificado (lo cargaron mientras tanto, o es un reintento
  // después de un corte) no se escribe nada y se sigue con la constancia; si no, se manda la
  // versión real, así la base no pisa algo cargado en el medio.
  const identificar: Identificar = async (id) => {
    const { data: item } = await supabase
      .from("items_viaje")
      .select("vehiculo_id, vehiculos(dominio, vin)")
      .eq("id", id.item)
      .eq("viaje_id", viajeId)
      .maybeSingle();
    if (!item?.vehiculo_id) return { error: "Este auto no tiene ficha: no se le puede cargar la patente." };
    const v = (Array.isArray(item.vehiculos) ? item.vehiculos[0] : item.vehiculos) as { dominio: string | null; vin: string | null } | null;
    const actual = { dominio: v?.dominio ?? null, chasis: v?.vin ?? null };
    if (estaIdentificado(actual)) return { aviso: mensajeYaEstaba(actual, id) };
    const { data, error } = await supabase.rpc("identificar_auto", {
      p_vehiculo_id: item.vehiculo_id,
      p_dominio: id.dominio,
      p_chasis: id.chasis,
      p_motivo: null,
      p_version: versionIdentificacion(actual.dominio, actual.chasis),
    });
    if (error) return { error: mensajeDeBase(error) };
    const repetido = (data as { repetidos?: AutoRepetido[] } | null)?.repetidos?.[0];
    return { aviso: repetido ? mensajeRepetido(repetido) : null };
  };
  const r = await registrarEntrega((fn, args) => supabase.rpc(fn, args), "registrar_constancia", { p_viaje_id: viajeId }, d, identificar);
  if (!r.ok) return r;
  revalidatePath(`/viajes/${viajeId}`);
  // Para mandársela al cliente desde el ✅ sin esperar nada más: la constancia y el contacto del
  // cliente (solo acá, en la app; el link del chofer nunca recibe esto). Si falla, el ✅ sale igual.
  const { data: co } = await supabase
    .from("constancias")
    .select("id, fecha, token_vence, cliente_id, clientes(nombre, whatsapp, email)")
    .eq("token", r.token)
    .maybeSingle();
  const cliente = (Array.isArray(co?.clientes) ? co.clientes[0] : co?.clientes) as { nombre: string; whatsapp: string | null; email: string | null } | null | undefined;
  if (!co || !cliente) return r;
  return {
    ...r,
    envio: {
      constanciaId: String(co.id),
      token: r.token,
      link: `${await urlBase()}/constancia/${r.token}`,
      vence: String(co.token_vence),
      fecha: String(co.fecha),
      cliente: { id: String(co.cliente_id), nombre: cliente.nombre, whatsapp: cliente.whatsapp, email: cliente.email },
    },
  };
}

/**
 * Anota que se mandó la constancia (se llama en paralelo con abrir WhatsApp o el mail, sin
 * esperar). Solo con el link vigente: si venció, la base no anota y pide generar uno nuevo.
 */
export async function anotarEnvioConstancia(viajeId: string, id: string, canal: CanalEnvio, conDestinatario: boolean, token: string): Promise<{ error: string | null }> {
  await exigirAppAccion();
  if (!z.guid().safeParse(id).success || !z.guid().safeParse(viajeId).success) return { error: "No se encontró la constancia." };
  if (canal !== "whatsapp" && canal !== "mail") return { error: "Elegí cómo mandarla: WhatsApp o mail." };
  // El link que se abrió: si ya no es el vigente (se generó otro), la base no anota.
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return { error: "Ese link ya no sirve: recargá la página." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("registrar_envio_constancia", { p_id: id, p_canal: canal, p_con_destinatario: conDestinatario === true, p_token: token });
  if (error) return { error: mensajeDeBase(error) };
  revalidatePath(`/viajes/${viajeId}`);
  revalidatePath("/");
  return { error: null };
}

export type ResultadoContacto = { error: string } | { error: null; whatsapp: string | null; email: string | null };

/**
 * «Cargar WhatsApp o mail del cliente» desde la constancia: guarda solo lo que el usuario cambió
 * (comparado con lo que tenía cargado, tal cual); vaciar un campo lo borra. guardar_contacto_cliente
 * no pisa el resto de la ficha. Devuelve cómo quedaron.
 */
export async function guardarContactoCliente(
  viajeId: string,
  clienteId: string,
  datos: { whatsapp: string; email: string; whatsappAntes: string | null; emailAntes: string | null },
): Promise<ResultadoContacto> {
  await exigirAppAccion();
  if (!z.guid().safeParse(clienteId).success || !z.guid().safeParse(viajeId).success) return { error: "No se encontró el cliente." };
  const texto = (v: unknown, max: number) => String(v ?? "").slice(0, max);
  const antes = (v: unknown) => (typeof v === "string" ? v.slice(0, 254) : null);
  const d = cambiosContacto({ whatsapp: texto(datos?.whatsapp, 40), email: texto(datos?.email, 254), whatsappAntes: antes(datos?.whatsappAntes), emailAntes: antes(datos?.emailAntes) });
  if ("error" in d) return d;
  if (d.cambios.whatsapp !== undefined || d.cambios.email !== undefined) {
    const supabase = await crearClienteServidor();
    // null = no tocar; "" = borrar
    const { error } = await supabase.rpc("guardar_contacto_cliente", { p_cliente_id: clienteId, p_whatsapp: d.cambios.whatsapp ?? null, p_email: d.cambios.email ?? null });
    // Un mail viejo mal cargado (de antes de la regla) frena el CHECK aunque solo cambie el WhatsApp.
    if (error) return { error: error.code === "23514" ? MAIL_VIEJO_INVALIDO : mensajeDeBase(error) };
    revalidatePath(`/viajes/${viajeId}`);
    revalidatePath(`/clientes/${clienteId}`);
  }
  return { error: null, whatsapp: d.whatsapp, email: d.email };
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
