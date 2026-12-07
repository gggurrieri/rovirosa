"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parsearPlata } from "@/lib/cobros";
import { esMes } from "@/lib/costos-fijos";
import { mensajeDeBase } from "@/lib/errores";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoCosto = { error: string | null };
type Resultado = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const primerDia = (mes: string) => `${mes}-01`;

function refrescar() {
  revalidatePath("/gastos/costos-fijos");
  revalidatePath("/metricas");
}

const esquemaNuevo = z.object({
  nombre: z.string().trim().min(2, "Escribí qué es (por ejemplo, Seguro).").max(60, "El nombre es muy largo."),
  moneda: z.enum(["ARS", "USD"], { error: "Elegí pesos o dólares." }),
  frecuencia: z.enum(["mensual", "anual"], { error: "Elegí si se paga por mes o por año." }),
  unidad_id: z.union([z.literal(""), z.guid()], { error: "Elegí la unidad." }),
  desde: z.string().refine(esMes, "Elegí desde qué mes."),
});

/** Cargar un costo fijo nuevo. */
export async function agregarCostoFijo(_anterior: EstadoCosto, formData: FormData): Promise<EstadoCosto> {
  await exigirAppAccion();
  const monto = parsearPlata(String(formData.get("monto") ?? ""));
  if (!monto.ok) return { error: monto.error };
  const v = esquemaNuevo.safeParse({
    nombre: formData.get("nombre") ?? "",
    moneda: formData.get("moneda"),
    frecuencia: formData.get("frecuencia"),
    unidad_id: formData.get("unidad_id") ?? "",
    desde: formData.get("desde") ?? "",
  });
  if (!v.success) return { error: v.error.issues[0].message };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_costo_fijo", {
    p_nombre: v.data.nombre,
    p_unidad_id: v.data.unidad_id || null,
    p_monto_centavos: monto.centavos,
    p_moneda: v.data.moneda,
    p_frecuencia: v.data.frecuencia,
    p_desde: primerDia(v.data.desde),
  });
  if (error) return { error: mensajeDeBase(error) };
  refrescar();
  redirect("/gastos/costos-fijos?guardado=1");
}

/** Nuevo monto desde un mes (los meses anteriores quedan como estaban). */
export async function cambiarMontoCostoFijo(id: string, montoTexto: string, desde: string): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(id))) return { ok: false, error: "No se encontró el costo." };
  const monto = parsearPlata(String(montoTexto));
  if (!monto.ok) return { ok: false, error: monto.error };
  if (!esMes(String(desde))) return { ok: false, error: "Elegí desde qué mes." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_monto_costo_fijo", { p_id: id, p_monto_centavos: monto.centavos, p_desde: primerDia(desde) });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  refrescar();
  return { ok: true };
}

/** Deja de contar después del mes elegido. */
export async function darDeBajaCostoFijo(id: string, ultimoMes: string): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(id))) return { ok: false, error: "No se encontró el costo." };
  if (!esMes(String(ultimoMes))) return { ok: false, error: "Elegí el último mes que se paga." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("dar_de_baja_costo_fijo", { p_id: id, p_ultimo_mes: primerDia(ultimoMes) });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  refrescar();
  return { ok: true };
}

/** Cargado por error: deja de contar en todos los meses. */
export async function anularCostoFijo(id: string, motivo: string): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(id))) return { ok: false, error: "No se encontró el costo." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("anular_costo_fijo", { p_id: id, p_motivo: String(motivo).slice(0, 300) });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  refrescar();
  return { ok: true };
}
