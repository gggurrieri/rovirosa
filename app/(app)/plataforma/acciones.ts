"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { aIsoArgentina } from "@/lib/avisos";
import { FUNCIONES } from "@/lib/funciones";
import { exigirAppAccion } from "@/lib/guardia";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Resultado de una acción del backoffice: el error en palabras y si hay que volver a identificarse. */
export type ResultadoAccion = { error: string | null; reautenticar?: boolean; ok?: boolean; aviso?: string };

/** Mensajes 22023 que escribe nuestra base (Postgres usa el mismo código para errores propios en inglés). */
const MENSAJES_BASE = [
  "Modo o tope del asistente inválido",
  "Primero prendé el «Asistente beta»",
  "Contá el motivo (5 letras o más)",
  "Funcionalidad inválida",
  "El motivo es muy largo",
  "Contá el motivo",
  "Empresa inválida",
  "El mensaje va de 3 a 200 letras",
  "Tono inválido",
  "El fin tiene que ser después del inicio",
  "El aviso ya terminó",
  "Un aviso dura hasta 60 días",
  "Ya hay 5 avisos",
  "Ese aviso no existe o ya terminó",
  "Ese aviso no existe o ya estaba eliminado",
  "Esperá un minuto",
];

/** Traduce el error de la base: solo muestra textos conocidos, nunca un error interno. */
function traducir(error: { code?: string; message?: string } | null): ResultadoAccion {
  if (!error) return { error: null, ok: true };
  if (error.code === "28000") return { error: "Por seguridad, volvé a identificarte con Face ID (pasaron más de 15 minutos).", reautenticar: true };
  if (error.code === "42501") return { error: "Solo soporte de TrakRoad, entrando con Face ID." };
  if (error.code === "22023" && error.message && MENSAJES_BASE.some((m) => error.message!.startsWith(m))) return { error: error.message };
  return { error: "No se pudo guardar. Probá de nuevo." };
}

/**
 * Prende o apaga una funcionalidad: para una empresa o, sin empresa, para todas (interruptor general,
 * con motivo). La base exige soporte con Face ID reciente y deja la auditoría.
 */
export async function cambiarFuncion(_: ResultadoAccion, datos: FormData): Promise<ResultadoAccion> {
  await exigirAppAccion();
  const v = z
    .object({
      empresa: z.union([z.string().uuid(), z.literal("")]),
      funcion: z.enum(FUNCIONES),
      activo: z.enum(["si", "no"]),
      motivo: z.string().max(200).optional(),
    })
    .safeParse(Object.fromEntries(datos));
  if (!v.success) return { error: "Faltan datos." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_funcion", {
    p_empresa: v.data.empresa || null,
    p_funcion: v.data.funcion,
    p_activa: v.data.activo === "si",
    p_motivo: v.data.motivo?.trim() || null,
  });
  if (!error) revalidatePath("/", "layout");
  return traducir(error);
}

/** Publica un aviso para todas las empresas o para una, con inicio y fin en hora argentina. */
export async function crearAviso(_: ResultadoAccion, datos: FormData): Promise<ResultadoAccion> {
  await exigirAppAccion();
  const v = z
    .object({
      empresa: z.union([z.string().uuid(), z.literal("")]),
      texto: z.string().trim().min(3, "Escribí el mensaje (3 letras o más).").max(200, "El mensaje va hasta 200 letras."),
      tono: z.enum(["info", "advertencia", "urgente"]),
      desde: z.string(),
      hasta: z.string(),
    })
    .safeParse(Object.fromEntries(datos));
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Faltan datos." };
  const desde = aIsoArgentina(v.data.desde);
  const hasta = aIsoArgentina(v.data.hasta);
  if (!desde || !hasta) return { error: "Revisá la fecha y hora de inicio y de fin." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("crear_aviso", {
    p_empresa: v.data.empresa || null,
    p_texto: v.data.texto,
    p_tono: v.data.tono,
    p_desde: desde,
    p_hasta: hasta,
  });
  if (!error) revalidatePath("/", "layout");
  return traducir(error);
}

/** Termina un aviso antes de tiempo (no se borra). */
export async function terminarAviso(_: ResultadoAccion, datos: FormData): Promise<ResultadoAccion> {
  await exigirAppAccion();
  const v = z.object({ id: z.string().uuid() }).safeParse(Object.fromEntries(datos));
  if (!v.success) return { error: "Faltan datos." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("terminar_aviso", { p_id: v.data.id });
  if (!error) revalidatePath("/", "layout");
  return traducir(error);
}

/** Elimina un aviso: sale de la lista y, si se mostraba, se apaga. No se borra: queda en el registro. */
export async function eliminarAviso(_: ResultadoAccion, datos: FormData): Promise<ResultadoAccion> {
  await exigirAppAccion();
  const v = z.object({ id: z.string().uuid() }).safeParse(Object.fromEntries(datos));
  if (!v.success) return { error: "Faltan datos." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("eliminar_aviso", { p_id: v.data.id });
  if (!error) revalidatePath("/", "layout");
  return traducir(error);
}

/** Manda un mensaje de prueba por Telegram (como mucho uno por minuto). */
export async function probarTelegram(): Promise<ResultadoAccion> {
  await exigirAppAccion();
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("probar_telegram");
  if (error) return traducir(error);
  revalidatePath("/plataforma");
  return data
    ? { error: null, ok: true, aviso: "Mensaje enviado: fijate en Telegram. En unos minutos se confirma abajo si llegó." }
    : { error: "No salió: falta configurar el bot de Telegram (token y chat en el Vault de Supabase)." };
}

/** Modo del asistente (beta o con IA) y tope diario de consultas con IA de una empresa. Face ID reciente y auditado. */
export async function cambiarAsistenteIA(_: ResultadoAccion, datos: FormData): Promise<ResultadoAccion> {
  await exigirAppAccion();
  const v = z
    .object({ empresa: z.string().uuid(), modo: z.enum(["beta", "ia"]), tope: z.string().trim().min(1).transform(Number).pipe(z.number().int().min(0).max(1000)) })
    .safeParse(Object.fromEntries(datos));
  if (!v.success) return { error: "El tope va de 0 a 1.000 consultas por día." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_asistente_empresa", { p_empresa: v.data.empresa, p_modo: v.data.modo, p_tope: v.data.tope });
  if (!error) revalidatePath("/", "layout");
  return traducir(error);
}

/** Tope diario de consultas con IA de toda la plataforma (0 = IA apagada para todas). Con motivo. */
export async function cambiarTopeIAGlobal(_: ResultadoAccion, datos: FormData): Promise<ResultadoAccion> {
  await exigirAppAccion();
  const v = z
    .object({ tope: z.string().trim().min(1, "Cargá un número de 0 a 100.000.").transform(Number).pipe(z.number().int().min(0).max(100000)), motivo: z.string().trim().min(5, "Contá el motivo (5 letras o más).").max(300) })
    .safeParse(Object.fromEntries(datos));
  if (!v.success) return { error: v.error.issues[0]?.message ?? "El tope va de 0 a 100.000." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_tope_ia_global", { p_tope: v.data.tope, p_motivo: v.data.motivo });
  if (!error) revalidatePath("/", "layout");
  return traducir(error);
}
