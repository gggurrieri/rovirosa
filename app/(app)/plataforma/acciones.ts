"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirAppAccion } from "@/lib/guardia";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Prende o apaga el asistente beta de una empresa. La base exige soporte que entró con Face ID. */
export async function cambiarAsistenteBeta(datos: FormData): Promise<void> {
  await exigirAppAccion();
  const v = z.object({ empresa: z.string().uuid(), activo: z.enum(["si", "no"]) }).safeParse(Object.fromEntries(datos));
  if (!v.success) return;
  const supabase = await crearClienteServidor();
  await supabase.rpc("cambiar_asistente_beta", { p_empresa: v.data.empresa, p_activo: v.data.activo === "si" });
  revalidatePath("/plataforma");
}
