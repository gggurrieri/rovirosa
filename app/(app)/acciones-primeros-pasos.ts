"use server";
import { revalidatePath } from "next/cache";
import { exigirAppAccion } from "@/lib/guardia";
import { crearClienteServidor } from "@/lib/supabase/server";

/** «Ocultar» (o «Cerrar» al completarla): la tarjeta de primeros pasos no vuelve a aparecer. */
export async function ocultarPrimerosPasos(): Promise<void> {
  await exigirAppAccion();
  const { error } = await (await crearClienteServidor()).rpc("ocultar_primeros_pasos");
  // Si falla, la tarjeta sigue ahí y se puede volver a tocar: no hay nada que mostrar.
  if (!error) revalidatePath("/");
}
