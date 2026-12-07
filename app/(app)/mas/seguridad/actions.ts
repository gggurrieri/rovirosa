"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { redirect } from "next/navigation";
import { z } from "zod";
import { mensajeDeBase } from "@/lib/errores";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoBloqueo = { error: string | null };

const minutos = z.coerce.number().int().min(0).max(240, { error: "Los minutos de bloqueo van de 0 (nunca) a 240." });

export async function guardarBloqueo(_anterior: EstadoBloqueo, formData: FormData): Promise<EstadoBloqueo> {
  await exigirAppAccion();
  const v = z.object({ dueno: minutos, administrativo: minutos }).safeParse({ dueno: formData.get("dueno"), administrativo: formData.get("administrativo") });
  if (!v.success) return { error: v.error.issues[0].message };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_bloqueo", { p_dueno: v.data.dueno, p_administrativo: v.data.administrativo });
  if (error) return { error: mensajeDeBase(error) };
  redirect("/mas/seguridad?guardado=1");
}
