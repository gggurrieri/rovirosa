"use server";
import { emailValido } from "@/lib/envio-constancia";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { validarPlazos } from "@/lib/cobranza";
import { mensajeDeBase } from "@/lib/errores";
import { anotarFlujo, inicio } from "@/lib/flujos";
import { celularNuevo, MENSAJE_CELULAR, mismoNombre, mismoWhatsApp } from "@/lib/cliente-nuevo";
import { type AutoAdeudado, armarMensaje, linkWhatsAppA, normalizarWhatsApp } from "@/lib/recordatorio";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoAccion = { error: string | null; clienteId?: string };

/**
 * Registra el recordatorio (con lo que el cliente debe AHORA, calculado en la base)
 * y abre WhatsApp con el mensaje armado. La persona solo tiene que tocar "Enviar".
 */
export async function recordar(_anterior: EstadoAccion, formData: FormData): Promise<EstadoAccion> {
  await exigirAppAccion();
  const id = z.guid().safeParse(formData.get("cliente_id"));
  if (!id.success) return { error: "No se encontró el cliente." };
  const desde = inicio();
  const supabase = await crearClienteServidor();

  // El número se revisa ANTES de registrar: si no sirve, no queda un recordatorio que nunca salió.
  const { data: cliente, error: errorCliente } = await supabase.from("clientes").select("whatsapp").eq("id", id.data).maybeSingle();
  if (errorCliente || !cliente) return { error: "No se encontró el cliente.", clienteId: id.data };
  const numero = normalizarWhatsApp(cliente.whatsapp ?? "");
  if (!numero) return { error: "Falta el WhatsApp del cliente (o no es válido).", clienteId: id.data };

  const { data, error } = await supabase.rpc("registrar_recordatorio", { p_cliente_id: id.data });
  anotarFlujo(supabase, "recordatorio", desde, error);
  if (error) return { error: mensajeDeBase(error), clienteId: id.data };
  const d = data as { cliente: string; empresa: string; etapa: number; datos_cobro: string | null; mensaje: string | null; autos: (AutoAdeudado & { saldo: unknown })[] };
  const texto = armarMensaje({
    cliente: d.cliente,
    empresa: d.empresa,
    datosCobro: d.datos_cobro,
    plantilla: d.mensaje,
    etapa: Number(d.etapa) === 2 ? 2 : 1,
    autos: d.autos.map((a) => ({ ...a, saldo: Number(a.saldo) })),
  });
  redirect(linkWhatsAppA(numero, texto));
}

/** "Ya lo llamé": el dueño deja constancia de la llamada y el cliente sale de "Para que llames vos". */
export async function yaLlame(_anterior: EstadoAccion, formData: FormData): Promise<EstadoAccion> {
  await exigirAppAccion();
  const id = z.guid().safeParse(formData.get("cliente_id"));
  if (!id.success) return { error: "No se encontró el cliente." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("registrar_llamada", { p_cliente_id: id.data });
  if (error) return { error: mensajeDeBase(error), clienteId: id.data };
  revalidatePath("/", "layout");
  return { error: null, clienteId: id.data };
}

const datosCliente = z.object({
  id: z.guid(),
  nombre: z.string().trim().min(1, { error: "Escribí el nombre." }).max(120),
  tipo: z.enum(["concesionaria", "particular", "coleccionista", "otro"]),
  whatsapp: z.string().max(30),
  // La misma regla que el CHECK de la base y la constancia (lib/envio-constancia.ts)
  email: z.union([z.literal(""), z.string().refine(emailValido, { error: "Revisá el mail: tiene que ser como nombre@empresa.com." })]),
  ciudad: z.string().max(80),
  notas: z.string().max(1000),
  activo: z.boolean(),
});

export async function guardarCliente(_anterior: EstadoAccion, formData: FormData): Promise<EstadoAccion> {
  await exigirAppAccion();
  const validacion = datosCliente.safeParse({
    id: formData.get("id"),
    nombre: String(formData.get("nombre") ?? ""),
    tipo: formData.get("tipo"),
    whatsapp: String(formData.get("whatsapp") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    ciudad: String(formData.get("ciudad") ?? "").trim(),
    notas: String(formData.get("notas") ?? "").trim(),
    activo: formData.get("activo") === "on",
  });
  if (!validacion.success) return { error: validacion.error.issues[0].message };
  const d = validacion.data;
  const whatsapp = d.whatsapp === "" ? null : normalizarWhatsApp(d.whatsapp);
  if (d.whatsapp !== "" && !whatsapp) return { error: "Revisá el WhatsApp: escribilo con característica, por ejemplo 11 5555-1234." };

  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_cliente", {
    p_id: d.id,
    p_nombre: d.nombre,
    p_tipo: d.tipo,
    p_whatsapp: whatsapp ?? "",
    p_email: d.email,
    p_ciudad: d.ciudad,
    p_notas: d.notas,
    p_activo: d.activo,
  });
  if (error) return { error: mensajeDeBase(error) };
  redirect(`/clientes/${d.id}?guardado=1`);
}

export type EstadoNuevoCliente = { error: string | null; duplicado?: { id: string; nombre: string; por: "nombre" | "whatsapp" } };

const datosNuevo = z.object({
  nombre: z.string().trim().min(1, { error: "Escribí el nombre." }).max(120, { error: "El nombre es muy largo (hasta 120 letras)." }),
  tipo: z.enum(["concesionaria", "particular", "coleccionista", "otro"], { error: "Elegí el tipo de cliente." }),
  whatsapp: z.string().trim().max(30, { error: "Revisá el WhatsApp: es muy largo." }),
  ciudad: z.string().trim().max(80, { error: "La ciudad es muy larga (hasta 80 letras)." }),
});

/**
 * Alta de un cliente. Si ya hay uno con el mismo nombre avisa y no lo crea, salvo que la persona
 * confirme que es otro. La empresa la completa la base (mi_empresa()) y RLS exige permiso de edición.
 * Solo nombre, WhatsApp, tipo y ciudad (Ley 25.326: lo mínimo para cobrar).
 */
export async function crearCliente(_anterior: EstadoNuevoCliente, formData: FormData): Promise<EstadoNuevoCliente> {
  await exigirAppAccion();
  const validacion = datosNuevo.safeParse({
    nombre: String(formData.get("nombre") ?? ""),
    tipo: formData.get("tipo") ?? "particular",
    whatsapp: String(formData.get("whatsapp") ?? ""),
    ciudad: String(formData.get("ciudad") ?? ""),
  });
  if (!validacion.success) return { error: validacion.error.issues[0].message };
  const d = validacion.data;
  const nombre = d.nombre.replace(/\s+/g, " ");
  let whatsapp: string | null = null;
  if (d.whatsapp !== "") {
    const celular = celularNuevo(d.whatsapp);
    if ("error" in celular) return { error: MENSAJE_CELULAR[celular.error] };
    whatsapp = celular.numero;
  }

  const supabase = await crearClienteServidor();
  if (formData.get("confirmar") !== "1") {
    const { data: existentes, error } = await supabase.from("clientes").select("id, nombre, whatsapp");
    if (error) return { error: mensajeDeBase(error) };
    const igual = mismoNombre(nombre, existentes ?? []);
    if (igual) return { error: null, duplicado: { id: igual.id, nombre: igual.nombre, por: "nombre" } };
    // El mismo WhatsApp con otro nombre ("Tiberio" y "Tiberio Rossi"): la deuda quedaría partida en dos fichas.
    const mismoNumero = mismoWhatsApp(whatsapp, existentes ?? []);
    if (mismoNumero) return { error: null, duplicado: { id: mismoNumero.id, nombre: mismoNumero.nombre, por: "whatsapp" } };
  }
  const { data, error } = await supabase
    .from("clientes")
    .insert({ nombre, tipo: d.tipo, whatsapp, ciudad: d.ciudad || null })
    .select("id")
    .single();
  if (error || !data) return { error: error ? mensajeDeBase(error) : "No se pudo crear el cliente. Probá de nuevo." };
  revalidatePath("/clientes");
  redirect(`/clientes/${data.id}?creado=1`);
}

const dias = z.coerce.number({ error: "Escribí los días de cada plazo." }).int({ error: "Los plazos van en días enteros." });
const datosCobro = z.object({
  datos_cobro: z.string().trim().max(500, { error: "Los datos para cobrar son muy largos (hasta 500 letras)." }),
  mensaje: z.string().trim().max(1000, { error: "El mensaje es muy largo (hasta 1000 letras)." }),
  mensaje_2: z.string().trim().max(1000, { error: "El mensaje del 2.º recordatorio es muy largo (hasta 1000 letras)." }),
  dias1: dias,
  dias2: dias,
  dias3: dias,
});

export async function guardarDatosCobro(_anterior: EstadoAccion, formData: FormData): Promise<EstadoAccion> {
  await exigirAppAccion();
  const validacion = datosCobro.safeParse({
    datos_cobro: String(formData.get("datos_cobro") ?? ""),
    mensaje: String(formData.get("mensaje") ?? ""),
    mensaje_2: String(formData.get("mensaje_2") ?? ""),
    dias1: formData.get("dias1"),
    dias2: formData.get("dias2"),
    dias3: formData.get("dias3"),
  });
  if (!validacion.success) return { error: validacion.error.issues[0].message };
  const v = validacion.data;
  const errorPlazos = validarPlazos({ dias1: v.dias1, dias2: v.dias2, dias3: v.dias3 });
  if (errorPlazos) return { error: errorPlazos };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_cobranza", {
    p_datos: v.datos_cobro,
    p_mensaje: v.mensaje,
    p_mensaje_2: v.mensaje_2,
    p_dias_1: v.dias1,
    p_dias_2: v.dias2,
    p_dias_3: v.dias3,
  });
  if (error) return { error: mensajeDeBase(error) };
  redirect("/mas/datos-cobro?guardado=1");
}
