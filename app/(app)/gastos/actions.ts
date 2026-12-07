"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { mensajeDeBase } from "@/lib/errores";
import { type DatosGasto, type ResultadoGasto, registrarGasto } from "@/lib/gastos-servidor";
import { parsearCotizacion } from "@/lib/monedas";
import { crearClienteServidor } from "@/lib/supabase/server";

type Resultado = { ok: true } | { ok: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** La oficina carga un gasto de un viaje (RLS y la función validan empresa y permisos). */
export async function cargarGasto(viajeId: string, d: DatosGasto): Promise<ResultadoGasto> {
  await exigirAppAccion();
  if (!UUID.test(String(viajeId))) return { ok: false, error: "No se encontró el viaje." };
  const supabase = await crearClienteServidor();
  const r = await registrarGasto((fn, args) => supabase.rpc(fn, args), "registrar_gasto", { p_viaje_id: viajeId }, d);
  if (r.ok) {
    revalidatePath(`/viajes/${viajeId}`);
    revalidatePath("/gastos");
  }
  return r;
}

export async function revisarGasto(id: string, revision: "pendiente" | "aprobado" | "observado", nota = ""): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(id))) return { ok: false, error: "No se encontró el gasto." };
  if (!["pendiente", "aprobado", "observado"].includes(revision)) return { ok: false, error: "Revisión inválida." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("revisar_gasto", { p_id: id, p_revision: revision, p_nota: String(nota).slice(0, 300) });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  revalidatePath("/gastos");
  revalidatePath("/viajes/[id]", "page");
  return { ok: true };
}

/** Corrige la cotización de un gasto en otra moneda: la base recalcula los pesos. */
export async function corregirCotizacionGasto(id: string, texto: string): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(id))) return { ok: false, error: "No se encontró el gasto." };
  const c = parsearCotizacion(String(texto));
  if (!c.ok) return c;
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("corregir_cotizacion_gasto", { p_id: id, p_cotizacion: c.valor });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  revalidatePath("/gastos");
  revalidatePath("/viajes/[id]", "page");
  return { ok: true };
}

/** Guarda cuántos pesos vale una moneda (para los gastos de viajes al exterior). */
export async function guardarCotizacion(moneda: string, texto: string): Promise<Resultado> {
  await exigirAppAccion();
  const c = parsearCotizacion(String(texto));
  if (!c.ok) return c;
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_cotizacion", { p_moneda: String(moneda), p_valor: c.valor });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  revalidatePath("/gastos/cotizaciones");
  return { ok: true };
}

export async function anularGasto(id: string, motivo: string): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(id))) return { ok: false, error: "No se encontró el gasto." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("anular_gasto", { p_id: id, p_motivo: String(motivo).slice(0, 300) });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  revalidatePath("/gastos");
  revalidatePath("/viajes/[id]", "page");
  return { ok: true };
}
