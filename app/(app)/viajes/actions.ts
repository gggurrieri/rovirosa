"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { existeViaje, obtenerOpcionesViaje, obtenerViaje, viajeOriginal } from "@/lib/datos-viajes";
import { armarCambios } from "@/lib/edicion";
import { TIPOS_CANCELACION } from "@/lib/entregas";
import { mensajeDeBase } from "@/lib/errores";
import { anotarFlujo, inicio } from "@/lib/flujos";
import { crearClienteServidor } from "@/lib/supabase/server";
import { type AutoBorrador, armarViaje } from "@/lib/viajes";
import type { Vehiculo } from "@/lib/datos-viajes";
import {
  type AutoCargado,
  type AutoRepetido,
  cambiosIdentificacion,
  estaIdentificado,
  validarIdentificacion,
  versionIdentificacion,
} from "@/lib/identificacion-auto";

export type EstadoFormulario = { error: string | null };

/** Si el auto ya cargado tiene patente o chasis lo dice la base, no el navegador. */
function conIdentificacion<T extends AutoBorrador>(autos: T[], vehiculos: readonly Vehiculo[]): T[] {
  return autos.map((a) => {
    const v = a.vehiculo_id ? vehiculos.find((x) => x.id === a.vehiculo_id) : undefined;
    return { ...a, ya_identificado: v ? estaIdentificado({ dominio: v.dominio, chasis: v.vin }) : false };
  });
}


const texto = z.string().max(200);
const datosViaje = z.object({
  id: z.guid(),
  confirmarCero: z.boolean(),
  origen: texto,
  destino: texto,
  tarifa_id: z.guid().nullable(),
  moneda: z.enum(["ARS", "USD"]),
  fecha_salida: z.string(),
  fecha_llegada: z.string().nullable(),
  unidad_id: z.guid().nullable(),
  chofer_id: z.guid().nullable(),
  notas: z.string().max(1000),
  autos: z
    .array(
      z.object({
        cliente_id: z.guid().nullable(),
        cliente_nuevo: z.object({ nombre: texto, whatsapp: z.string().max(40) }).nullable(),
        vehiculo_id: z.guid().nullable(),
        marca: z.string().max(60),
        modelo: z.string().max(80),
        precio: z.string().max(40),
        entrega: z.string().max(200).optional(),
        fecha_deseada: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(),
        flexibilidad: z.number().int().min(0).max(30).optional(),
        dominio: z.string().max(40).optional(),
        chasis: z.string().max(60).optional(),
        identificar_despues: z.boolean().optional(),
        ya_identificado: z.boolean().optional(),
      }),
    )
    .max(20),
});

export async function crearViaje(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  let crudo: unknown;
  try {
    crudo = JSON.parse(String(formData.get("viaje") ?? ""));
  } catch {
    return { error: "No pudimos leer el formulario. Probá de nuevo." };
  }
  const validacion = datosViaje.safeParse(crudo);
  if (!validacion.success) return { error: "Revisá los datos del viaje y probá de nuevo." };
  const datos = validacion.data;

  // Reintento de un viaje que ya se guardó (doble toque o mala señal): es un éxito.
  if (await existeViaje(datos.id)) redirect(`/viajes/${datos.id}?creado=1`);

  // La capacidad y el nombre de la unidad salen de la base, no del navegador.
  const { unidades, vehiculos } = await obtenerOpcionesViaje();
  const unidad = unidades.find((u) => u.id === datos.unidad_id);
  const armado = armarViaje({
    ...datos,
    autos: conIdentificacion(datos.autos, vehiculos),
    unidad_nombre: unidad?.nombre ?? "La unidad",
    capacidad: unidad?.capacidad_autos ?? null,
  });
  if (!armado.ok) return { error: armado.error };
  if (!unidad) return { error: "Elegí la unidad." };
  if (armado.autosEnCero > 0 && !datos.confirmarCero) {
    return { error: "Hay autos con precio $ 0. Confirmalo antes de guardar." };
  }

  const desde = inicio();
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("crear_viaje", {
    p_id: datos.id,
    p_fecha_salida: datos.fecha_salida,
    p_fecha_llegada: datos.fecha_llegada,
    p_origen: datos.origen,
    p_destino: datos.destino,
    p_tarifa_id: datos.tarifa_id,
    p_moneda: datos.moneda,
    p_unidad_id: datos.unidad_id,
    p_chofer_id: datos.chofer_id,
    p_notas: datos.notas,
    p_items: armado.items,
  });
  anotarFlujo(supabase, "cargar_viaje", desde, error);
  if (error) return { error: mensajeDeBase(error) };

  redirect(`/viajes/${datos.id}?creado=1`);
}

const datosEstado = z.object({
  viaje_id: z.guid(),
  desde: z.string().max(20),
  hacia: z.string().max(20),
  fecha_entrega: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

export async function cambiarEstado(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  const validacion = datosEstado.safeParse({
    viaje_id: formData.get("viaje_id"),
    desde: formData.get("desde"),
    hacia: formData.get("hacia"),
    fecha_entrega: formData.get("fecha_entrega") || null,
  });
  if (!validacion.success) return { error: "Revisá la fecha de entrega." };
  const d = validacion.data;

  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_estado_viaje", {
    p_viaje_id: d.viaje_id,
    p_desde: d.desde,
    p_hacia: d.hacia,
    p_fecha_entrega: d.fecha_entrega,
  });
  if (error) return { error: mensajeDeBase(error) };

  redirect(`/viajes/${d.viaje_id}?estado=${d.hacia}`);
}

const auto = z.object({
  cliente_id: z.guid().nullable(),
  cliente_nuevo: z.object({ nombre: texto, whatsapp: z.string().max(40) }).nullable(),
  vehiculo_id: z.guid().nullable(),
  marca: z.string().max(60),
  modelo: z.string().max(80),
  precio: z.string().max(40),
  entrega: z.string().max(200).optional(),
  fecha_deseada: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional(),
  flexibilidad: z.number().int().min(0).max(30).optional(),
  dominio: z.string().max(40).optional(),
  chasis: z.string().max(60).optional(),
  identificar_despues: z.boolean().optional(),
  ya_identificado: z.boolean().optional(),
});
const datosEdicion = z.object({
  viaje_id: z.guid(),
  version: z.string().max(64),
  confirmarCero: z.boolean(),
  fecha_salida: z.string().max(10),
  fecha_llegada: z.string().max(10),
  origen: texto,
  destino: texto,
  unidad_id: z.guid().nullable(),
  chofer_id: z.guid().nullable(),
  notas: z.string().max(1000),
  precios: z.record(z.guid(), z.string().max(40)),
  entregas: z.record(z.guid(), z.string().max(200)).optional(),
  pedidos: z
    .record(z.guid(), z.object({ fecha_deseada: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/), flexibilidad: z.number().int().min(0).max(30) }))
    .refine((r) => Object.keys(r).length <= 20)
    .optional(),
  quitar: z.array(z.guid()).max(20),
  anticipos: z.record(z.guid(), z.enum(["sena", "a_favor"])).optional(),
  agregar: z.array(auto).max(20),
  motivo: z.string().max(300),
});

export async function editarViaje(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  let crudo: unknown;
  try {
    crudo = JSON.parse(String(formData.get("edicion") ?? ""));
  } catch {
    return { error: "No pudimos leer el formulario. Probá de nuevo." };
  }
  const validacion = datosEdicion.safeParse(crudo);
  if (!validacion.success) return { error: "Revisá los datos del viaje y probá de nuevo." };
  const d = validacion.data;

  // Los cambios se arman contra el viaje como está AHORA en la base (lo cobrado,
  // el estado), no contra lo que tenía la pantalla. La unidad sale de la base.
  const armar = async () => {
    const [viaje, { unidades, vehiculos }] = await Promise.all([obtenerViaje(d.viaje_id), obtenerOpcionesViaje()]);
    if (!viaje) return null;
    const unidad = unidades.find((u) => u.id === d.unidad_id);
    return armarCambios(viajeOriginal(viaje), {
      ...d,
      agregar: conIdentificacion(d.agregar, vehiculos),
      capacidad: unidad?.capacidad_autos ?? null,
      unidad_nombre: unidad?.nombre ?? "La unidad",
    });
  };
  const armado = await armar();
  if (!armado) return { error: "No se encontró el viaje." };
  if (!armado.ok) return { error: armado.error };
  if (armado.cantidad === 0) redirect(`/viajes/${d.viaje_id}`);
  if (armado.autosEnCero > 0 && !d.confirmarCero) return { error: "Hay autos con precio $ 0. Confirmalo antes de guardar." };

  const { motivo, ...cambios } = armado.cambios;
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("editar_viaje", {
    p_viaje_id: d.viaje_id,
    p_version: d.version,
    p_cambios: cambios,
    p_motivo: motivo ?? null,
  });
  if (error) {
    // Reintento de un guardado que ya entró (doble toque o mala señal): el viaje ya
    // quedó como se quería y no hay nada para cambiar. Es un éxito.
    if (error.message.startsWith("El viaje cambió mientras lo editabas")) {
      const otraVez = await armar();
      if (otraVez?.ok && otraVez.cantidad === 0) redirect(`/viajes/${d.viaje_id}?editado=${armado.cantidad}`);
    }
    return { error: mensajeDeBase(error) };
  }
  redirect(`/viajes/${d.viaje_id}?editado=${armado.cantidad}`);
}

const datosCancelar = z.object({
  viaje_id: z.guid(),
  desde: z.string().max(20),
  anticipo: z.enum(["sena", "a_favor"]).nullable(),
  tipo: z.enum(TIPOS_CANCELACION, { error: "Elegí el motivo de la cancelación." }),
  motivo: z.string().max(300),
});

export async function cancelarViaje(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  const validacion = datosCancelar.safeParse({
    viaje_id: formData.get("viaje_id"),
    desde: formData.get("desde"),
    anticipo: formData.get("anticipo") || null,
    tipo: formData.get("tipo"),
    motivo: String(formData.get("motivo") ?? ""),
  });
  if (!validacion.success) return { error: validacion.error.issues.some((i) => i.path[0] === "tipo") ? "Elegí el motivo de la cancelación." : "Revisá los datos y probá de nuevo." };
  const d = validacion.data;
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cancelar_viaje", {
    p_viaje_id: d.viaje_id,
    p_desde: d.desde,
    p_anticipo: d.anticipo,
    p_motivo: d.motivo.trim() || null,
    p_tipo: d.tipo,
  });
  if (error) return { error: mensajeDeBase(error) };
  redirect(`/viajes/${d.viaje_id}?estado=cancelado`);
}

const datosEntrega = z.object({
  viaje_id: z.guid(),
  item_id: z.guid(),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

export async function entregarAuto(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  const validacion = datosEntrega.safeParse({
    viaje_id: formData.get("viaje_id"),
    item_id: formData.get("item_id"),
    fecha: formData.get("fecha") || null,
  });
  if (!validacion.success) return { error: "Revisá la fecha de entrega." };
  const d = validacion.data;
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("entregar_auto", { p_item_id: d.item_id, p_fecha: d.fecha });
  if (error) return { error: mensajeDeBase(error) };
  redirect(`/viajes/${d.viaje_id}?${data === "entregado" ? "estado=entregado" : "entregado=1"}`);
}

export async function deshacerEntrega(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAppAccion();
  const validacion = datosEntrega.safeParse({ viaje_id: formData.get("viaje_id"), item_id: formData.get("item_id"), fecha: null });
  if (!validacion.success) return { error: "No se encontró el auto." };
  const d = validacion.data;
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("deshacer_entrega", { p_item_id: d.item_id });
  if (error) return { error: mensajeDeBase(error) };
  redirect(`/viajes/${d.viaje_id}?entrega_deshecha=1`);
}

// -----------------------------------------------------------------------------
// Patente y N.º de chasis de un auto, desde el detalle del viaje (en cualquier estado)
// -----------------------------------------------------------------------------
export type EstadoIdentificar = { error: string | null; ok?: boolean; repetidos?: AutoRepetido[]; pideMotivo?: boolean };

const MENSAJE_MOTIVO = "Escribí el motivo: este auto ya tiene una constancia firmada";

const datosIdentificar = z.object({
  viaje_id: z.guid(),
  vehiculo_id: z.guid(),
  dominio: z.string().max(40),
  chasis: z.string().max(60),
  dominio_original: z.string().max(10),
  chasis_original: z.string().max(25),
  motivo: z.string().max(300),
});

export async function identificarAuto(_anterior: EstadoIdentificar, formData: FormData): Promise<EstadoIdentificar> {
  await exigirAppAccion();
  const validacion = datosIdentificar.safeParse({
    viaje_id: formData.get("viaje_id"),
    vehiculo_id: formData.get("vehiculo_id"),
    dominio: String(formData.get("dominio") ?? ""),
    chasis: String(formData.get("chasis") ?? ""),
    dominio_original: String(formData.get("dominio_original") ?? ""),
    chasis_original: String(formData.get("chasis_original") ?? ""),
    motivo: String(formData.get("motivo") ?? ""),
  });
  if (!validacion.success) return { error: "Revisá la patente, el N.º de chasis y el motivo." };
  const d = validacion.data;
  // Lo que vio la pantalla: con eso la base sabe si el auto cambió mientras se editaba.
  const original = { dominio: d.dominio_original || null, chasis: d.chasis_original || null };
  // Mismas reglas que la base. Solo se manda lo que se tocó: null = no se toca, "" = se borra.
  const cambios = cambiosIdentificacion(original, d);
  if (!cambios.ok) return { error: cambios.error };
  if (!cambios.cambia) return { error: null, ok: true, repetidos: [] };

  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("identificar_auto", {
    p_vehiculo_id: d.vehiculo_id,
    p_dominio: cambios.dominio,
    p_chasis: cambios.chasis,
    p_motivo: d.motivo.trim() || null,
    p_version: versionIdentificacion(original.dominio, original.chasis),
  });
  if (error) {
    const mensaje = mensajeDeBase(error);
    return { error: mensaje, pideMotivo: mensaje.startsWith(MENSAJE_MOTIVO) };
  }
  revalidatePath(`/viajes/${d.viaje_id}`);
  const repetidos = ((data as { repetidos?: AutoRepetido[] } | null)?.repetidos ?? []).slice(0, 5);
  return { error: null, ok: true, repetidos };
}

// -----------------------------------------------------------------------------
// Al cargar un auto nuevo en un viaje: ¿ya hay uno con esa patente o ese chasis?
// Liviana: dos consultas exactas sobre vehiculos (RLS deja ver solo los de la empresa).
// -----------------------------------------------------------------------------
const datosAutoCargado = z.object({ dominio: z.string().max(40).optional(), chasis: z.string().max(60).optional() });

export async function buscarAutosCargados(entrada: { dominio?: string; chasis?: string }): Promise<AutoCargado[]> {
  await exigirAppAccion();
  const validacion = datosAutoCargado.safeParse(entrada);
  if (!validacion.success) return [];
  const id = validarIdentificacion(validacion.data);
  if (!id.ok || (id.dominio === null && id.chasis === null)) return [];

  const supabase = await crearClienteServidor();
  const columnas = "id, marca, modelo, dominio, vin, cliente_id, clientes(nombre)";
  const consultas = [
    id.dominio ? supabase.from("vehiculos").select(columnas).eq("dominio", id.dominio).limit(5) : null,
    id.chasis ? supabase.from("vehiculos").select(columnas).eq("vin", id.chasis).limit(5) : null,
  ];
  const resultados = await Promise.all(consultas.map((c) => c ?? Promise.resolve({ data: [], error: null })));
  const autos = new Map<string, AutoCargado>();
  for (const r of resultados) {
    if (r.error) return []; // Es solo un aviso: si falla, se carga igual.
    for (const v of (r.data ?? []) as unknown as FilaAutoCargado[]) {
      const cliente = Array.isArray(v.clientes) ? v.clientes[0] : v.clientes;
      autos.set(v.id, { id: v.id, marca: v.marca, modelo: v.modelo, dominio: v.dominio, vin: v.vin, cliente_id: v.cliente_id, cliente: cliente?.nombre ?? "" });
    }
  }
  return [...autos.values()];
}

type FilaAutoCargado = {
  id: string;
  marca: string;
  modelo: string;
  dominio: string | null;
  vin: string | null;
  cliente_id: string;
  clientes: { nombre: string } | { nombre: string }[] | null;
};
