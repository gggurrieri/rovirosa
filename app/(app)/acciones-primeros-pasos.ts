"use server";
import { revalidatePath } from "next/cache";
import { exigirAppAccion } from "@/lib/guardia";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoOcultar = { error?: string };

/** «Ocultar» (o «Cerrar» al completarla): la tarjeta de primeros pasos no vuelve a aparecer. */
export async function ocultarPrimerosPasos(): Promise<EstadoOcultar> {
  await exigirAppAccion();
  const { error } = await (await crearClienteServidor()).rpc("ocultar_primeros_pasos");
  if (error) return { error: "No se pudo ocultar. Probá de nuevo en un rato." };
  revalidatePath("/");
  return {};
}
