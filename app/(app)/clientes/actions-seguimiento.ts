"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { obtenerSesion } from "@/lib/datos";
import { tieneFuncion } from "@/lib/datos-funciones";
import { linkWhatsAppCliente } from "@/lib/envio-constancia";
import { mensajeDeBase } from "@/lib/errores";
import { linkSeguimiento, mensajeSeguimientoFicha, mensajeSeguimientoViaje } from "@/lib/seguimiento";
import { crearClienteServidor } from "@/lib/supabase/server";
import { urlSitio } from "@/lib/url-base";

export type EstadoSeguimientoAccion = { error: string | null; listo?: boolean };

const datosMandar = z.object({
  cliente_id: z.guid(),
  viaje_id: z.union([z.literal(""), z.guid()]),
});

/**
 * «📍 Mandar seguimiento» (ficha del cliente y viaje): pide el link del cliente (uno solo para
 * todos sus viajes; la base lo crea si no tiene, o lo estira si ya tenía) y abre WhatsApp con el
 * mensaje listo. Sin número cargado, WhatsApp se abre para elegir el contacto.
 */
export async function mandarSeguimiento(_anterior: EstadoSeguimientoAccion, formData: FormData): Promise<EstadoSeguimientoAccion> {
  await exigirAppAccion();
  const v = datosMandar.safeParse({ cliente_id: formData.get("cliente_id"), viaje_id: formData.get("viaje_id") ?? "" });
  if (!v.success) return { error: "No se encontró el cliente." };
  const { cliente_id, viaje_id } = v.data;
  const supabase = await crearClienteServidor();

  const { data: cliente, error: errorCliente } = await supabase.from("clientes").select("nombre, whatsapp").eq("id", cliente_id).maybeSingle();
  if (errorCliente || !cliente) return { error: "No se encontró el cliente." };

  const { data, error } = await supabase.rpc("link_seguimiento", { p_cliente_id: cliente_id });
  if (error) return { error: mensajeDeBase(error) };
  const token = (data as { token: string }).token;
  const link = linkSeguimiento(await urlSitio(), token);
  const { perfil } = await obtenerSesion();
  const empresa = perfil?.empresa ?? "";

  let texto: string;
  if (viaje_id) {
    const { data: items } = await supabase.from("items_viaje").select("cancelado, vehiculos(marca, modelo)").eq("viaje_id", viaje_id).eq("cliente_id", cliente_id);
    const autos = (items ?? [])
      .filter((i) => !i.cancelado)
      .map((i) => {
        const ve = i.vehiculos as unknown as { marca: string | null; modelo: string | null } | null;
        return [ve?.marca, ve?.modelo].filter(Boolean).join(" ").trim() || null;
      });
    texto = mensajeSeguimientoViaje({ cliente: cliente.nombre, empresa, autos, link });
  } else {
    texto = mensajeSeguimientoFicha({ cliente: cliente.nombre, empresa, link, conSalidas: await tieneFuncion("proximas_salidas") });
  }
  redirect(linkWhatsAppCliente(cliente.whatsapp, texto).href);
}

/** «🔄 Link nuevo»: el link que se mandó antes deja de andar; el próximo envío lleva el nuevo. */
export async function linkNuevoSeguimiento(_anterior: EstadoSeguimientoAccion, formData: FormData): Promise<EstadoSeguimientoAccion> {
  await exigirAppAccion();
  const id = z.guid().safeParse(formData.get("cliente_id"));
  if (!id.success) return { error: "No se encontró el cliente." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("link_seguimiento", { p_cliente_id: id.data, p_nuevo: true });
  if (error) return { error: mensajeDeBase(error) };
  revalidatePath(`/clientes/${id.data}`);
  return { error: null, listo: true };
}
