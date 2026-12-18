// Salud y rendimiento de la plataforma (para quien administra TrakRoad). La base mide y avisa
// por Telegram (salud_problemas, cada 10 minutos); acá se arma lo que muestra /plataforma.
// Los umbrales de lentitud son los mismos que usa la base (umbral_flujo_ms) y vienen con los datos.

export type Flujo =
  | "login"
  | "desbloqueo_llave"
  | "cargar_viaje"
  | "registrar_cobro"
  | "recordatorio"
  | "entrega_link"
  | "foto_link"
  | "mail_acceso";

export type Resultado = "ok" | "error_servidor" | "rechazado";

export const NOMBRE_FLUJO: Record<Flujo, string> = {
  login: "Iniciar sesión",
  desbloqueo_llave: "Desbloquear con Face ID",
  cargar_viaje: "Cargar viaje",
  registrar_cobro: "Registrar cobro",
  recordatorio: "Recordatorio de cobro",
  entrega_link: "Entrega con el link del chofer",
  foto_link: "Fotos con el link del chofer",
  mail_acceso: "Mails de acceso (contraseña y alta)",
};

/** Sin chequeo hace más de esto: el chequeo automático (pg_cron) dejó de andar. */
export const MINUTOS_CHEQUEO_ATRASADO = 25;

/**
 * Un error de la base es "rechazado" si es una regla de negocio que la base explica en español
 * (cobrar de más, fecha inválida): eso no es una falla de la plataforma. "Sin permiso" (42501)
 * NO cuenta como rechazo: si una regla de seguridad se rompe y bloquea a todos, tiene que avisar.
 * Cualquier otro (caída, tiempo agotado, error inesperado) es "error_servidor".
 */
const CODIGOS_DE_NEGOCIO = new Set(["P0001", "P0002", "22023"]);

export function clasificarError(error: { code?: string | null } | null | undefined): Resultado {
  if (!error) return "ok";
  return error.code && CODIGOS_DE_NEGOCIO.has(error.code) ? "rechazado" : "error_servidor";
}

/**
 * Resultado de pedirle a Supabase Auth un mail (recuperar la contraseña o crear el usuario).
 * Falla de la plataforma: Supabase contestó 5xx (el SMTP rechazó la clave, se cayó Resend) o
 * no contestó. Lo demás (email mal escrito, usuario que ya existe, tope de mails por hora) es
 * un rechazo: la persona recibe un mensaje y no es una caída.
 */
export function resultadoMail(error: { status?: number; code?: string | null } | null | undefined): Resultado {
  if (!error) return "ok";
  if (error.code && CODIGOS_MAIL_CAIDO.has(error.code)) return "error_servidor";
  if (!error.status || error.status >= 500) return "error_servidor";
  return "rechazado";
}

/**
 * Códigos que, aunque lleguen como 4xx, quieren decir que no sale ningún mail: se apagó el SMTP
 * propio (el de Supabase solo manda al equipo del proyecto) o Supabase no pudo mandar.
 */
const CODIGOS_MAIL_CAIDO = new Set(["email_address_not_authorized", "unexpected_failure"]);

/**
 * Para diagnosticar: el código de Supabase si tiene forma de código (la base no guarda otra
 * cosa) o, si no trae (una caída llega sin código), el estado HTTP: «http_500», «http_0» (sin
 * conexión entre el servidor y Supabase).
 */
export function codigoMail(error: { status?: number; code?: string | null } | null | undefined): string | null {
  if (!error) return null;
  const codigo = error.code ?? null;
  if (codigo) return /^[a-z0-9_]{1,60}$/.test(codigo) ? codigo : null;
  return typeof error.status === "number" && Number.isInteger(error.status) && error.status >= 0 && error.status < 1000
    ? `http_${error.status}`
    : null;
}

export type SaludCruda = {
  ahora: string;
  telegram_configurado: boolean;
  ultimo_chequeo: string | null;
  horas: { hora: string; total: number; ok: number; ms: number | null }[];
  abiertas: { clave: string; gravedad: "grave" | "leve"; texto: string; desde: string; empresa?: string | null }[];
  recientes: { gravedad: "grave" | "leve"; texto: string; desde: string; resuelta_en: string | null; empresa?: string | null }[];
  flujos: { flujo: Flujo; intentos: number; errores: number; rechazados: number; p75_ms: number | null; umbral_ms: number }[];
  lentas: { consulta: string; veces: number; promedio_ms: number }[];
  ultimo_aviso: { en: string; enviado: boolean; error: string | null } | null;
  /** Uso del plan de Supabase (MB) contra el límite cargado en plataforma_config. */
  uso?: { base_mb: number; base_limite_mb: number; archivos_mb: number; archivos_limite_mb: number } | null;
  /** Últimos mensajes a Telegram (la primera línea) y si llegaron. */
  telegram?: { en: string; texto: string; estado: EstadoTelegram; error: string | null }[];
};

export type EstadoTelegram = "llego" | "esperando" | "no_llego" | "no_salio";

/** A partir de acá la base avisa (y se resuelve por debajo del 75 %). */
export const PORCENTAJE_AVISO_CUOTA = 80;

/** Porcentaje usado (entero, tope 100) y si ya pasó el aviso. */
export function porcentajeUso(usado: number, limite: number): { porcentaje: number; alerta: boolean } {
  if (!(limite > 0)) return { porcentaje: 0, alerta: false };
  const porcentaje = Math.min(100, Math.floor((Math.max(0, usado) * 100) / limite));
  return { porcentaje, alerta: usado * 100 >= limite * PORCENTAJE_AVISO_CUOTA };
}

export type EstadoSalud = "bien" | "atencion" | "caida";

export type FilaFlujo = {
  flujo: Flujo;
  nombre: string;
  intentos: number;
  errores: number;
  rechazados: number;
  /** Porcentaje de intentos con falla (sin contar los rechazos de negocio). */
  porcentajeError: number;
  p75Ms: number | null;
  umbralMs: number;
  estado: "bien" | "lento" | "falla" | "sin_datos";
};

export type ResumenSalud = {
  estado: EstadoSalud;
  titulo: string;
  /** Porcentaje de chequeos de la app que salieron bien en las últimas 24 h (null sin chequeos). */
  disponibilidad: number | null;
  /** Tiempo típico de respuesta de la app en las últimas 24 h (mediana de las medianas por hora). */
  msTipico: number | null;
  chequeoAtrasado: boolean;
  avisos: string[];
  flujos: FilaFlujo[];
};

const mediana = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : Math.round((o[m - 1] + o[m]) / 2);
};

export function filaFlujo(f: SaludCruda["flujos"][number]): FilaFlujo {
  const porcentajeError = f.intentos > 0 ? Math.round((f.errores / f.intentos) * 100) : 0;
  // Más de 1 de cada 5 con falla en los últimos 7 días (sin mínimo de intentos: en el tablero,
  // 3 de 3 con falla tiene que verse; el mínimo de 5 es solo para no mandar avisos de más).
  const estado: FilaFlujo["estado"] =
    f.intentos === 0 && f.rechazados === 0
      ? "sin_datos"
      : f.errores > 0 && f.errores * 5 > f.intentos
        ? "falla"
        : f.p75_ms !== null && f.p75_ms > f.umbral_ms
          ? "lento"
          : "bien";
  return {
    flujo: f.flujo,
    nombre: NOMBRE_FLUJO[f.flujo] ?? f.flujo,
    intentos: f.intentos,
    errores: f.errores,
    rechazados: f.rechazados,
    porcentajeError,
    p75Ms: f.p75_ms,
    umbralMs: f.umbral_ms,
    estado,
  };
}

export function resumirSalud(s: SaludCruda): ResumenSalud {
  const ahora = new Date(s.ahora).getTime();
  const total = s.horas.reduce((a, h) => a + h.total, 0);
  const ok = s.horas.reduce((a, h) => a + h.ok, 0);
  const disponibilidad = total > 0 ? Math.floor((ok / total) * 1000) / 10 : null;
  const msTipico = mediana(s.horas.map((h) => h.ms).filter((m): m is number => m !== null));
  const chequeoAtrasado =
    s.ultimo_chequeo === null || ahora - new Date(s.ultimo_chequeo).getTime() > MINUTOS_CHEQUEO_ATRASADO * 60_000;

  const avisos: string[] = [];
  if (chequeoAtrasado) {
    avisos.push(
      s.ultimo_chequeo === null
        ? "Todavía no hay chequeos: el chequeo automático arranca solo cada 10 minutos."
        : "El chequeo automático no corre hace más de 25 minutos: revisá las tareas programadas en Supabase.",
    );
  }
  if (!s.telegram_configurado) avisos.push("Telegram sin configurar: los avisos no le llegan a nadie.");
  else if (s.ultimo_aviso && !s.ultimo_aviso.enviado) avisos.push(`El último aviso no salió: ${s.ultimo_aviso.error ?? "error desconocido"}.`);

  const graves = s.abiertas.filter((a) => a.gravedad === "grave");
  const estado: EstadoSalud = graves.length > 0 ? "caida" : s.abiertas.length > 0 || chequeoAtrasado ? "atencion" : "bien";
  const titulo =
    estado === "caida"
      ? graves.length === 1
        ? "Hay un problema ahora"
        : `Hay ${graves.length} problemas ahora`
      : s.abiertas.length > 0
        ? "Anda, pero lento"
        : chequeoAtrasado
          ? "Sin datos recientes"
          : "Todo funciona";

  const orden: Record<FilaFlujo["estado"], number> = { falla: 0, lento: 1, bien: 2, sin_datos: 3 };
  const flujos = s.flujos.map(filaFlujo).sort((a, b) => orden[a.estado] - orden[b.estado] || b.intentos - a.intentos);

  return { estado, titulo, disponibilidad, msTipico, chequeoAtrasado, avisos, flujos };
}

/** "850 ms", "2,4 s". */
export function formatearMs(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toLocaleString("es-AR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s`;
}

/** Duración de una alerta: "12 min", "3 h", "2 días". */
export function duracion(desde: string, hasta: string): string {
  const min = Math.max(1, Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} días`;
}
