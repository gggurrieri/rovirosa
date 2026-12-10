"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { FUNCIONES } from "@/lib/funciones";
import { exigirAppAccion } from "@/lib/guardia";
import { crearClienteServidor } from "@/lib/supabase/server";

/**
 * Prende o apaga una funcionalidad: para una empresa o, sin empresa, para todas (interruptor general).
 * La base exige soporte que entró con Face ID y deja la auditoría.
 */
export async function cambiarFuncion(datos: FormData): Promise<void> {
  await exigirAppAccion();
  const v = z
    .object({ empresa: z.union([z.string().uuid(), z.literal("")]), funcion: z.enum(FUNCIONES), activo: z.enum(["si", "no"]) })
    .safeParse(Object.fromEntries(datos));
  if (!v.success) return;
  const supabase = await crearClienteServidor();
  await supabase.rpc("cambiar_funcion", { p_empresa: v.data.empresa || null, p_funcion: v.data.funcion, p_activa: v.data.activo === "si" });
  revalidatePath("/", "layout");
}
