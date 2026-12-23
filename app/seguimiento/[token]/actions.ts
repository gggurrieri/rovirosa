"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ciudadValida, type MotivoPedido } from "@/lib/salidas";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";

/** Lo que vuelve al formulario: el pedido quedó, o por qué no (los textos los arma el formulario). */
export type EstadoPedirLugar =
  | { estado: "inicio" }
  | { estado: "ok"; lugares: number; salida: string; destino: string }
  | { estado: "error"; motivo: MotivoPedido | null; lugares: number };

const texto = (max: number) =>
  z
    .string()
    .transform((t) => t.trim())
    .pipe(z.string().max(max));

const esquema = z.object({
  token: z.string().regex(TOKEN_SECRETO),
  clave: z.string().regex(/^[0-9a-f]{16}$/),
  envio: z.string().uuid(),
  lugares: z.coerce.number().int().min(1).max(4),
  // Solo el nombre de la ciudad (la base aplica la misma regla: ciudad_valida)
  retiro: texto(80).pipe(z.string().min(1).refine(ciudadValida)),
  entrega: texto(80).pipe(z.string().refine((t) => t === "" || ciudadValida(t))),
  detalle: texto(300),
});

const MOTIVOS: readonly MotivoPedido[] = ["no_disponible", "datos", "ya_pediste", "pendientes", "espera", "limite", "no_entran"];

/**
 * «Pedir lugar» desde el link de seguimiento, sin sesión (anon key). La base valida todo de nuevo
 * (token, salida publicada, lugares, límites y textos) y el mismo envío dos veces no duplica.
 */
export async function pedirLugar(_previo: EstadoPedirLugar, form: FormData): Promise<EstadoPedirLugar> {
  const lugaresPedidos = Number(form.get("lugares")) || 1;
  const v = esquema.safeParse({
    token: form.get("token"),
    clave: form.get("clave"),
    envio: form.get("envio"),
    lugares: form.get("lugares"),
    retiro: form.get("retiro") ?? "",
    entrega: form.get("entrega") ?? "",
    detalle: form.get("detalle") ?? "",
  });
  if (!v.success) return { estado: "error", motivo: "datos", lugares: lugaresPedidos };
  const d = v.data;
  const { data, error } = await crearClienteAnonimo().rpc("pedir_lugar", {
    p_token: d.token,
    p_clave: d.clave,
    p_lugares: d.lugares,
    p_retiro: d.retiro,
    p_entrega: d.entrega || null,
    p_detalle: d.detalle || null,
    p_envio: d.envio,
  });
  if (error) {
    console.error("[pedir lugar]", error.message);
    return { estado: "error", motivo: null, lugares: d.lugares };
  }
  // null: el link ya no anda (la página lo va a decir al recargar)
  const r = data as { ok?: boolean; motivo?: string; lugares?: number; salida?: string; destino?: string } | null;
  if (!r) return { estado: "error", motivo: "no_disponible", lugares: d.lugares };
  if (!r.ok) {
    const motivo = MOTIVOS.find((m) => m === r.motivo) ?? null;
    return { estado: "error", motivo, lugares: d.lugares };
  }
  revalidatePath(`/seguimiento/${d.token}`);
  return { estado: "ok", lugares: r.lugares ?? d.lugares, salida: r.salida ?? "", destino: r.destino ?? "" };
}
