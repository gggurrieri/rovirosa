// Tablero de adopción de la plataforma: una sola llamada a la base (adopcion_plataforma).
// La base devuelve null si quien pide no es admin de plataforma.
import "server-only";
import { cache } from "react";
import { aCentavos, fallo } from "./datos";
import type { AdopcionCruda, Montos } from "./plataforma";
import type { ResumenAsistenteCrudo } from "./asistente-medicion";
import type { AvisoPlataforma, EventoAviso } from "./avisos";
import type { FuncionesPlataforma } from "./funciones";
import type { SaludCruda } from "./salud";
import { crearClienteServidor } from "./supabase/server";
import { iaConfigurada } from "./ia/cliente";

const montos = (m: Record<string, unknown> | null | undefined): Montos =>
  Object.fromEntries(Object.entries(m ?? {}).map(([moneda, v]) => [moneda, aCentavos(v)]));

// cache: una sola consulta por pedido aunque la usen el layout y la página.
export const soyAdminPlataforma = cache(async (): Promise<boolean> => {
  const { data } = await (await crearClienteServidor()).rpc("soy_admin_plataforma");
  return data === true;
});

/** ¿El dueño de una empresa con el asistente beta prendido? (lo decide la base) */
export const asistenteBetaActivo = cache(async (): Promise<boolean> => {
  const { data } = await (await crearClienteServidor()).rpc("asistente_beta_activo");
  return data === true;
});

export type MiAsistente = { modo: "no" | "beta" | "ia"; tope?: number; usadas?: number; quedan?: number; cupo_general?: boolean };

/** Modo y cupo del asistente de la empresa de quien pide (lo decide la base: dueño u oficina, nunca chofer). */
export const miAsistente = cache(async (): Promise<MiAsistente> => {
  const { data, error } = await (await crearClienteServidor()).rpc("mi_asistente");
  if (error || !data || typeof data !== "object") return { modo: "no" };
  return data as MiAsistente;
});

/**
 * Qué asistente ve quien pide: con IA (empresa en modo IA y la clave cargada en el servidor), la beta,
 * el prototipo (soporte, si su empresa no tiene el asistente) o ninguno.
 */
export async function modoAsistente(): Promise<"prototipo" | "beta" | "ia" | null> {
  const [soporte, mio] = await Promise.all([soyAdminPlataforma(), miAsistente()]);
  if (mio.modo === "ia") return iaConfigurada() ? "ia" : "beta";
  if (mio.modo === "beta") return soporte ? "prototipo" : "beta";
  return soporte ? "prototipo" : null;
}

export type PreguntasBeta = {
  activo: boolean;
  desde: string | null;
  total: number;
  /** Textos de más de 90 días sin vencer (en todas las empresas): la tarea diaria no corrió. */
  sin_vencer: number;
  /** Face ID de hace más de una hora: la base no manda el texto (sí el tema y la fecha). */
  textos_ocultos?: boolean;
  ultimas: { en: string; texto: string | null; clave: string; via: "escrito" | "dictado"; ruta: string }[];
};

/** La beta de una empresa y sus últimas preguntas (solo soporte que entró con Face ID; si no, null). */
export async function obtenerPreguntasBeta(empresa: string): Promise<PreguntasBeta | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("preguntas_plataforma", { p_empresa: empresa, p_limite: 50 });
  if (error) fallo("las preguntas del asistente", error);
  if (!data) return null;
  const d = data as PreguntasBeta;
  return { ...d, total: Number(d.total) || 0, sin_vencer: Number(d.sin_vencer) || 0 };
}

/**
 * null si quien pide no administra TrakRoad. "requiere_llave" si es admin pero entró con
 * contraseña: el tablero cruza empresas y solo se ve habiendo entrado con Face ID.
 */
export async function obtenerAdopcion(): Promise<AdopcionCruda | "requiere_llave" | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("adopcion_plataforma");
  if (error) fallo("el tablero de adopción", error);
  if (!data) return null;
  if ((data as { requiere_llave?: boolean }).requiere_llave) return "requiere_llave";
  const a = data as AdopcionCruda;
  return {
    ...a,
    empresas: a.empresas.map((e) => ({
      ...e,
      recuperado_mes: montos(e.recuperado_mes),
      recuperado_total: montos(e.recuperado_total),
      vencido: montos(e.vencido),
    })),
  };
}

/** Salud y rendimiento de la plataforma. Mismas reglas que la adopción (admin + Face ID). */
export async function obtenerSalud(): Promise<SaludCruda | "requiere_llave" | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("salud_plataforma");
  if (error) fallo("la salud de la plataforma", error);
  if (!data) return null;
  if ((data as { requiere_llave?: boolean }).requiere_llave) return "requiere_llave";
  return data as SaludCruda;
}

/** Medición del asistente de los últimos 30 días (solo soporte; null para el resto). */
export async function obtenerAsistente(): Promise<ResumenAsistenteCrudo | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("asistente_plataforma", { p_dias: 30 });
  if (error) fallo("la medición del asistente", error);
  if (!data) return null;
  const d = data as ResumenAsistenteCrudo;
  // bigint/count puede llegar como texto: se pasa a número
  const n = (x: unknown) => Number(x) || 0;
  return {
    ...d,
    total: n(d.total),
    personas: n(d.personas),
    no_se: n(d.no_se),
    votos_si: n(d.votos_si),
    votos_no: n(d.votos_no),
    por_clave: d.por_clave.map((c) => ({ clave: c.clave, n: n(c.n), si: n(c.si), no: n(c.no) })),
    por_via: Object.fromEntries(Object.entries(d.por_via).map(([k, v]) => [k, n(v)])),
    por_ruta: d.por_ruta.map((r) => ({ ruta: r.ruta, n: n(r.n) })),
  };
}

export type ResumenAyuda = {
  dias: number;
  total: number;
  votos_si: number;
  votos_no: number;
  /** Más consultas en una sola hora: cerca de 120 (el tope) indica que alguien llenó el cupo. */
  max_por_hora: number;
  por_tema: { tema: string; n: number; si: number; no: number }[];
  por_desde: Record<string, number>;
};

/** Medición de la ayuda pública (/ayuda) de los últimos 30 días (solo soporte; null para el resto). */
export async function obtenerAyuda(): Promise<ResumenAyuda | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("ayuda_plataforma", { p_dias: 30 });
  if (error) fallo("la medición de la ayuda", error);
  if (!data) return null;
  const d = data as ResumenAyuda;
  const n = (x: unknown) => Number(x) || 0;
  return {
    dias: n(d.dias),
    total: n(d.total),
    votos_si: n(d.votos_si),
    votos_no: n(d.votos_no),
    max_por_hora: n(d.max_por_hora),
    por_tema: (d.por_tema ?? []).map((t) => ({ tema: t.tema, n: n(t.n), si: n(t.si), no: n(t.no) })),
    por_desde: Object.fromEntries(Object.entries(d.por_desde ?? {}).map(([k, v]) => [k, n(v)])),
  };
}

/** Catálogo de funcionalidades, estado por empresa y últimos cambios (solo soporte con Face ID; si no, null). */
export async function obtenerFunciones(): Promise<FuncionesPlataforma | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("funciones_plataforma");
  if (error) fallo("las funcionalidades", error);
  return (data as FuncionesPlataforma | null) ?? null;
}

/** Los últimos avisos publicados (solo soporte con Face ID; si no, null). */
export async function obtenerAvisos(): Promise<AvisoPlataforma[] | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("avisos_plataforma");
  if (error) fallo("los avisos", error);
  return (data as AvisoPlataforma[] | null) ?? null;
}

/** Registro de prendidos y apagados: los últimos 50 eventos, con los eliminados (solo soporte con Face ID; si no, null). */
export async function obtenerRegistroAvisos(): Promise<EventoAviso[] | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("registro_avisos");
  if (error) fallo("el registro de avisos", error);
  return (data as EventoAviso[] | null) ?? null;
}

export type EmpresaIA = {
  id: string;
  nombre: string;
  es_prueba: boolean;
  funcion_activa: boolean;
  modo: "beta" | "ia";
  tope: number;
  hoy: number;
  hoy_rechazos_tope: number;
  abandonadas: number;
  mes_consultas: number;
  mes_costo_micro_usd: number;
  pct_respondidas: number | null;
  /** Propuestas de cambio de estado del mes (sin soporte); confirmadas incluye las que después se deshicieron. */
  mes_propuestas: number;
  mes_confirmadas: number;
  mes_deshechas: number;
};
export type AsistenteIAPlataforma = {
  hoy: string;
  tope_global: number;
  usadas_hoy_global: number;
  empresas: EmpresaIA[];
  por_herramienta: { herramienta: string; n: number; pct_respondidas: number }[];
  por_resultado: Record<string, number>;
  /** propuesta (abierta), sin_respuesta (abierta hace más de 15 min), confirmada, descartada, deshecha, error. */
  propuestas_por_resultado: Record<string, number>;
  cambios: { en: string; empresa: string | null; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null }[];
  /** ¿Está cargada la clave de la API en el servidor? (sin ella, todas responden como la beta) */
  clave_cargada: boolean;
};

/** Asistente con IA en todas las empresas (solo soporte con Face ID; si no, null). */
export async function obtenerAsistenteIA(): Promise<AsistenteIAPlataforma | null> {
  const { data, error } = await (await crearClienteServidor()).rpc("asistente_ia_plataforma");
  if (error || !data) return null;
  return { ...(data as Omit<AsistenteIAPlataforma, "clave_cargada">), clave_cargada: iaConfigurada() };
}
