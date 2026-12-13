"use server";
import { revalidatePath } from "next/cache";
import { esFuncion } from "@/lib/funciones";
import { exigirAppAccion } from "@/lib/guardia";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Entró a la sección de una novedad: la marca ✨ se va (la base valida que de verdad era nueva). */
export async function marcarNovedadVista(funcion: string): Promise<void> {
  if (!esFuncion(funcion)) return;
  await exigirAppAccion();
  const { error } = await (await crearClienteServidor()).rpc("marcar_novedad_vista", { p_funcion: funcion });
  // «Más» se arma en el servidor: que no vuelva a mostrar la marca al volver.
  if (!error) revalidatePath("/mas");
}
