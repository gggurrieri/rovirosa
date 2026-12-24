"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { z } from "zod";
import { MAX_PREGUNTA, responderBeta } from "@/lib/asistente-beta";
import { pantallaSinIds } from "@/lib/asistente-medicion";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { Respuesta } from "@/lib/asistente-prototipo";
import { obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { misFunciones } from "@/lib/datos-funciones";
import { veoGanancia } from "@/lib/datos-ganancia";
import { miAsistente } from "@/lib/datos-plataforma";
import { ZONA_HORARIA } from "@/lib/formato";
import { costoMicroUsd, responderConIA } from "@/lib/ia/asistente";
import { llamadaAPI } from "@/lib/ia/cliente";
import { type Contexto, correrHerramienta, herramientasPara } from "@/lib/ia/herramientas";
import { MODELO } from "@/lib/ia/instrucciones";

/**
 * Medición del asistente: tipo de respuesta, cómo se preguntó y la pantalla (sin ids).
 * Nunca el texto de la pregunta. Si falla, no se avisa: medir no puede trabar el asistente.
 */
const consulta = z.object({
  clave: z.string().regex(/^[A-Za-z0-9]{1,40}$/),
  via: z.enum(["escrito", "sugerencia", "dictado"]),
  ruta: z.string().max(500),
});

export async function registrarConsulta(datos: { clave: string; via: string; ruta: string }): Promise<number | null> {
  await exigirAppAccion();
  const v = consulta.safeParse(datos);
  if (!v.success) return null;
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("registrar_consulta_asistente", {
    p_clave: v.data.clave,
    p_via: v.data.via,
    p_ruta: pantallaSinIds(v.data.ruta),
  });
  return error || data === null ? null : Number(data);
}

export async function votarConsulta(id: number, voto: "si" | "no"): Promise<void> {
  await exigirAppAccion();
  if (!Number.isSafeInteger(id) || id <= 0 || (voto !== "si" && voto !== "no")) return;
  const supabase = await crearClienteServidor();
  await supabase.rpc("votar_consulta_asistente", { p_id: id, p_voto: voto });
}

/**
 * Asistente beta: guarda la pregunta con su texto (la persona lo sabe: lo dice la pantalla). La base
 * solo la guarda si quien pregunta es dueño y su empresa tiene la beta prendida. Si falla, no se avisa.
 */
const pregunta = z.object({
  texto: z.string().max(2000).trim().min(1).transform((t) => t.slice(0, MAX_PREGUNTA)),
  via: z.enum(["escrito", "dictado"]),
  ruta: z.string().max(500),
});

export async function guardarPregunta(datos: { texto: string; via: string; ruta: string }): Promise<void> {
  await exigirAppAccion();
  const v = pregunta.safeParse(datos);
  if (!v.success) return;
  const supabase = await crearClienteServidor();
  await supabase.rpc("guardar_pregunta_asistente", {
    p_texto: v.data.texto,
    // El tema lo calcula el servidor: el navegador no puede ensuciar las métricas.
    p_clave: responderBeta(v.data.texto).clave,
    p_via: v.data.via,
    p_ruta: pantallaSinIds(v.data.ruta),
  });
}

/**
 * Asistente con IA (etapa 1, solo consultas). El servidor decide todo: si la empresa tiene IA, si
 * queda cupo, qué herramientas puede usar quien pregunta (rol, interruptor de ganancia, funciones
 * prendidas) y qué links se muestran. Las herramientas corren con la sesión de quien pregunta (RLS).
 * Si algo falla, responde como la beta. Siempre guarda la pregunta como la beta (90 días) y la
 * consulta sin texto en consultas_ia.
 */
export async function preguntarAsistente(datos: { texto: string; via: string; ruta: string }): Promise<Respuesta> {
  await exigirAppAccion();
  // El plazo de Netlify (10 s) corre desde acá, no desde que empieza a hablar con la IA.
  const comienzo = Date.now();
  const v = pregunta.safeParse(datos);
  if (!v.success) return { clave: "noSe", resumen: ["No entendí la pregunta. Probá de nuevo."] };
  const texto = v.data.texto;
  const beta = responderBeta(texto);
  const supabase = await crearClienteServidor();
  const [{ perfil }, mio] = await Promise.all([
    obtenerSesion(),
    miAsistente(),
    // Como la beta: se guarda lo que escribió (la pantalla lo avisa). Si falla, no se avisa.
    supabase
      .rpc("guardar_pregunta_asistente", { p_texto: texto, p_clave: beta.clave, p_via: v.data.via, p_ruta: pantallaSinIds(v.data.ruta) })
      .then(undefined, () => {}),
  ]);
  const llamar = llamadaAPI();
  if (!puedeVerOperacion(perfil) || mio.modo !== "ia" || !llamar) return beta;

  const { data: reserva } = await supabase.rpc("reservar_consulta_ia");
  const r = (reserva ?? {}) as { ok?: boolean; id?: number; motivo?: string };
  if (!r.ok || typeof r.id !== "number") {
    const pie =
      r.motivo === "tope_empresa"
        ? "Hoy ya se usaron todas las consultas con datos de tu empresa. Mañana vuelven."
        : r.motivo === "tope_persona"
          ? "Hiciste muchas preguntas seguidas. Esperá un minuto y probá de nuevo."
          : r.motivo === "tope_global"
            ? "Hoy el asistente con datos está ocupado. Mañana vuelve."
            : undefined;
    // Con el tope, el motivo va primero (no «todavía estoy aprendiendo»), con el atajo a la pantalla.
    return pie ? { ...beta, resumen: [pie, ...(beta.enlace ? ["Mientras tanto lo ves acá:"] : [])] } : beta;
  }

  const inicio = Date.now();
  let resultado: string = "fallback_api";
  let herramientasUsadas: string[] = [];
  let uso = { entrada: 0, salida: 0 };
  try {
    const [veGanancia, funciones] = await Promise.all([veoGanancia(), misFunciones()]);
    const ctx: Contexto = { rol: perfil.rol as Contexto["rol"], veGanancia, funciones, ahora: new Date() };
    const ia = await responderConIA(texto, {
      llamar,
      herramientas: herramientasPara(ctx),
      correr: (nombre, entrada) => correrHerramienta(nombre, entrada, ctx),
      inicio: comienzo,
    });
    herramientasUsadas = ia.herramientas;
    uso = ia.uso;
    if (ia.tipo === "datos") {
      resultado = ia.verificada ? "respondida" : "fallback_verificador";
      const [primero, ...resto] = ia.enlaces;
      return { clave: beta.clave, resumen: ia.lineas, enlace: primero, enlaces: resto, pie: `Datos de hoy a las ${horaArgentina()}.` };
    }
    if (ia.tipo === "sin_herramienta") {
      resultado = "sin_herramienta";
      return { ...beta, resumen: ia.lineas.length ? [...ia.lineas, ...(beta.enlace ? ["Por ahora lo ves acá:"] : [])] : beta.resumen };
    }
    resultado = { lento: "fallback_lento", sin_credito: "fallback_sin_credito", rechazo: "rechazo" }[ia.motivo as string] ?? "fallback_api";
    return beta;
  } catch (e) {
    console.error("[asistente] preguntar:", e instanceof Error ? e.name : "error");
    return beta;
  } finally {
    await supabase
      .rpc("cerrar_consulta_ia", {
        p_id: r.id,
        p_resultado: resultado,
        p_herramientas: herramientasUsadas.slice(0, 20),
        p_tokens_entrada: Math.min(uso.entrada, 2000000),
        p_tokens_salida: Math.min(uso.salida, 200000),
        p_costo_micro_usd: Math.min(costoMicroUsd(uso), 10000000),
        p_ms: Math.min(Date.now() - inicio, 600000),
        p_modelo: MODELO,
      })
      .then(undefined, () => {});
  }
}

const FORMATO_HORA = new Intl.DateTimeFormat("es-AR", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function horaArgentina(): string {
  return FORMATO_HORA.format(new Date());
}
