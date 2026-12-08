"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { redirect } from "next/navigation";
import { z } from "zod";
import { parsearPlata, validarAplicaciones } from "@/lib/cobros";
import { comprobanteDelFormulario, subirComprobante } from "@/lib/comprobante-servidor";
import { obtenerSesion } from "@/lib/datos";
import { existePago, obtenerPendientes } from "@/lib/datos-cobros";
import { hoyEnArgentina, type Moneda } from "@/lib/formato";
import { mensajeRecibo } from "@/lib/recibos";
import { linkWhatsAppA, normalizarWhatsApp } from "@/lib/recordatorio";
import { urlBase } from "@/lib/url-base";
import { mensajeDeBase } from "@/lib/errores";
import { anotarFlujo, inicio } from "@/lib/flujos";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoFormulario = { error: string | null };


const datosPago = z.object({
  id: z.guid(),
  cliente_id: z.guid({ error: "Elegí el cliente que pagó." }),
  moneda: z.enum(["ARS", "USD"]),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Revisá la fecha del pago." }),
  medio: z.enum(["transferencia", "efectivo", "cheque", "otro"]),
  titular: z.string().trim().max(120),
  notas: z.string().trim().max(500),
  aplicaciones: z.array(z.object({ item_id: z.guid(), monto_centavos: z.number().int().positive() })),
});

export async function registrarPago(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  const monto = parsearPlata(String(formData.get("monto") ?? ""));
  if (!monto.ok) return { error: monto.error };

  let aplicaciones: unknown;
  try {
    aplicaciones = JSON.parse(String(formData.get("aplicaciones") ?? "[]"));
  } catch {
    return { error: "No pudimos leer a qué autos aplicar el pago. Probá de nuevo." };
  }

  const validacion = datosPago.safeParse({
    id: formData.get("id"),
    cliente_id: formData.get("cliente_id"),
    moneda: formData.get("moneda"),
    fecha: formData.get("fecha"),
    medio: formData.get("medio"),
    titular: formData.get("titular") ?? "",
    notas: formData.get("notas") ?? "",
    aplicaciones,
  });
  if (!validacion.success) return { error: validacion.error.issues[0].message };
  const pago = validacion.data;

  if (pago.fecha > hoyEnArgentina()) return { error: "La fecha del pago no puede ser posterior a hoy." };

  // Reintento de un pago que ya se guardó (doble toque, o la respuesta se perdió por
  // mala señal): es un éxito, no un error. Se chequea antes de validar saldos, que
  // ya cambiaron por el primer envío.
  if (await existePago(pago.id)) redirect(`/cobros?registrado=${pago.id}`);

  // Se mide desde acá: validar saldos, subir el comprobante y guardar (lo que espera la persona).
  const desde = inicio();
  // Se valida contra los saldos de este momento, no contra lo que vio el formulario.
  const pendientes = (await obtenerPendientes()).filter((i) => i.cliente_id === pago.cliente_id);
  const error = validarAplicaciones(pendientes, monto.centavos, pago.moneda, pago.aplicaciones);
  if (error) return { error };

  // El comprobante se sube antes, a la carpeta del pago (su id ya existe desde que se abrió el formulario).
  let rutaComprobante: string | null = null;
  const archivo = comprobanteDelFormulario(formData);
  if (archivo) {
    const { perfil } = await obtenerSesion();
    if (!perfil) return { error: "Tu usuario no tiene una empresa asignada." };
    const subida = await subirComprobante(perfil.empresa_id, pago.id, archivo);
    if (!subida.ok) return { error: subida.error };
    rutaComprobante = subida.ruta;
  }

  const supabase = await crearClienteServidor();
  const { error: errorBase } = await supabase.rpc("registrar_pago", {
    p_id: pago.id,
    p_cliente_id: pago.cliente_id,
    p_fecha: pago.fecha,
    p_monto_centavos: monto.centavos,
    p_moneda: pago.moneda,
    p_medio: pago.medio,
    p_titular: pago.titular,
    p_notas: pago.notas,
    p_aplicaciones: pago.aplicaciones,
    p_comprobante_path: rutaComprobante,
  });
  anotarFlujo(supabase, "registrar_cobro", desde, errorBase);
  if (errorBase) return { error: mensajeDeBase(errorBase) };

  redirect(`/cobros?registrado=${pago.id}`);
}

const datosAnulacion = z.object({
  id: z.guid(),
  motivo: z.string().trim().min(3, { error: "Escribí el motivo de la anulación." }).max(300),
});

export async function anularPago(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  const validacion = datosAnulacion.safeParse({ id: formData.get("id"), motivo: formData.get("motivo") ?? "" });
  if (!validacion.success) return { error: validacion.error.issues[0].message };

  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("anular_pago", {
    p_pago_id: validacion.data.id,
    p_motivo: validacion.data.motivo,
  });
  if (error) return { error: mensajeDeBase(error) };

  redirect(`/cobros?anulado=${validacion.data.id}`);
}

const datosAdjuntar = z.object({ id: z.guid() });

/** Agrega el comprobante a un pago que se cargó sin él. */
export async function adjuntarComprobante(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  const validacion = datosAdjuntar.safeParse({ id: formData.get("id") });
  if (!validacion.success) return { error: "No pudimos leer el pago. Recargá la página." };
  const archivo = comprobanteDelFormulario(formData);
  if (!archivo) return { error: "Adjuntá el comprobante (captura o PDF)." };

  const { perfil } = await obtenerSesion();
  if (!perfil) return { error: "Tu usuario no tiene una empresa asignada." };
  const subida = await subirComprobante(perfil.empresa_id, validacion.data.id, archivo);
  if (!subida.ok) return { error: subida.error };

  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("adjuntar_comprobante", {
    p_pago_id: validacion.data.id,
    p_path: subida.ruta,
  });
  if (error) return { error: mensajeDeBase(error) };

  redirect(`/cobros?comprobante=${validacion.data.id}`);
}

export type EstadoRecibo = { error: string | null; clienteId?: string };

/** "Mandar recibo por WhatsApp": emite el recibo (si no tenía) y abre WhatsApp con el link listo. */
export async function mandarRecibo(_anterior: EstadoRecibo, formData: FormData): Promise<EstadoRecibo> {
  await exigirAppAccion();
  const id = z.guid().safeParse(formData.get("pago_id"));
  if (!id.success) return { error: "No se encontró el pago." };
  const supabase = await crearClienteServidor();

  // El número se revisa ANTES de emitir: si no sirve, no se numera un recibo que nadie recibió.
  const { data: pago, error: errorPago } = await supabase.from("pagos").select("cliente_id, clientes(whatsapp)").eq("id", id.data).maybeSingle();
  if (errorPago || !pago) return { error: "No se encontró el pago." };
  const whatsapp = (pago.clientes as unknown as { whatsapp: string | null } | null)?.whatsapp ?? "";
  const numero = normalizarWhatsApp(whatsapp);
  if (!numero) return { error: "Falta el WhatsApp del cliente (o no es válido). Podés bajar el PDF y mandarlo por otro lado.", clienteId: pago.cliente_id };

  const emitido = await supabase.rpc("emitir_recibo", { p_pago_id: id.data });
  if (emitido.error) return { error: mensajeDeBase(emitido.error) };
  const token = (emitido.data as { token: string }).token;
  const { data: recibo, error } = await supabase.rpc("recibo_publico", { p_token: token });
  if (error || !recibo) return { error: "No se pudo armar el recibo. Probá de nuevo." };
  const r = recibo as { numero: number; empresa: string; cliente: string; monto_centavos: number; moneda: Moneda };
  const texto = mensajeRecibo({
    cliente: r.cliente,
    empresa: r.empresa,
    numero: Number(r.numero),
    montoCentavos: Number(r.monto_centavos),
    moneda: r.moneda,
    link: `${await urlBase()}/recibo/${token}`,
  });
  redirect(linkWhatsAppA(numero, texto));
}
