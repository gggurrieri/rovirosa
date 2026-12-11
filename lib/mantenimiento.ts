// Mantenimiento de las unidades: km actual a partir de las lecturas del tablero, estado de cada
// control del plan (service, vencimientos, cubiertas...), avisos y plantillas sugeridas.
// Todo es cálculo puro: los datos los trae lib/datos-mantenimiento.ts.

export type FuenteKm = "ticket" | "salida" | "regreso" | "mantenimiento" | "manual";
export type Lectura = { unidad_id: string; fecha: string; km: number; fuente: FuenteKm };

export const NOMBRE_FUENTE_KM: Record<FuenteKm, string> = {
  ticket: "ticket de combustible",
  salida: "salida de un viaje",
  regreso: "regreso de un viaje",
  mantenimiento: "mantenimiento",
  manual: "corrección a mano",
};

/** Un camión no hace más de esto por día; con margen para el error de tipeo de la primera lectura. */
export const KM_POR_DIA_MAXIMO = 1500;
export const MARGEN_KM = 2000;

const DIA = 86_400_000;
const aUTC = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const diasEntre = (desde: string, hasta: string) => Math.round((aUTC(hasta) - aUTC(desde)) / DIA);

/** "2026-01-31" + 1 mes → "2026-02-28" (si el mes no tiene ese día, el último del mes). */
export function sumarMeses(fechaIso: string, meses: number): string {
  const anio = +fechaIso.slice(0, 4);
  const mes = +fechaIso.slice(5, 7) - 1 + meses;
  const dia = +fechaIso.slice(8, 10);
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(dia, ultimo))).toISOString().slice(0, 10);
}

export type KmActual = { km: number; fecha: string; fuente: FuenteKm; descartadas: number };

/**
 * El km actual de una unidad a partir de todas sus lecturas.
 * Se recorren por fecha: una lectura que baja (mal tipeada) o que sube más de lo posible
 * para los días que pasaron se descarta. La corrección a mano siempre manda y reinicia la cuenta.
 */
export function kmActual(lecturas: Lectura[]): KmActual | null {
  const ordenadas = [...lecturas].sort((a, b) => a.fecha.localeCompare(b.fecha) || Number(b.fuente === "manual") - Number(a.fuente === "manual") || a.km - b.km);
  let actual: KmActual | null = null;
  let descartadas = 0;
  for (const l of ordenadas) {
    if (!actual || l.fuente === "manual") {
      actual = { km: l.km, fecha: l.fecha, fuente: l.fuente, descartadas };
      continue;
    }
    const posible = Math.max(diasEntre(actual.fecha, l.fecha), 1) * KM_POR_DIA_MAXIMO + MARGEN_KM;
    if (l.km < actual.km || l.km - actual.km > posible) {
      descartadas++;
      continue;
    }
    actual = { km: l.km, fecha: l.fecha, fuente: l.fuente, descartadas };
  }
  return actual ? { ...actual, descartadas } : null;
}

export type Control = {
  id: string;
  unidad_id: string;
  nombre: string;
  cada_km: number | null;
  cada_meses: number | null;
  ultimo_fecha: string | null;
  ultimo_km: number | null;
  aviso_km: number;
  aviso_dias: number;
  activo: boolean;
};

export type Mantenimiento = {
  id: string;
  unidad_id: string;
  control_id: string | null;
  fecha: string;
  km: number | null;
  monto_centavos: number;
  proveedor: string | null;
  detalle: string | null;
  anulado_en: string | null;
};

export type Estado = "vencido" | "proximo" | "ok" | "sin_datos";

export type EstadoControl = {
  estado: Estado;
  /** Desde cuándo se cuenta: el último mantenimiento de este control, o lo que se cargó al armar el plan. */
  base: { fecha: string | null; km: number | null } | null;
  proximoKm: number | null;
  proximaFecha: string | null;
  faltanKm: number | null;
  faltanDias: number | null;
};

/** El último mantenimiento (no anulado) de cada control. */
function ultimoDelControl(controlId: string, mantenimientos: Mantenimiento[]): Mantenimiento | null {
  let ultimo: Mantenimiento | null = null;
  for (const m of mantenimientos) {
    if (m.control_id !== controlId || m.anulado_en) continue;
    if (!ultimo || m.fecha > ultimo.fecha || (m.fecha === ultimo.fecha && (m.km ?? 0) > (ultimo.km ?? 0))) ultimo = m;
  }
  return ultimo;
}

/**
 * Cuándo toca de nuevo un control y en qué estado está.
 * Vencido: ya pasó el km o la fecha (lo primero que pase). Próximo: falta menos que el aviso
 * (el día del vencimiento todavía cuenta como próximo). Sin datos: no se sabe desde cuándo contar.
 */
export function estadoControl(c: Control, mantenimientos: Mantenimiento[], kmHoy: number | null, hoy: string): EstadoControl {
  const ultimo = ultimoDelControl(c.id, mantenimientos);
  const base = ultimo ? { fecha: ultimo.fecha, km: ultimo.km } : c.ultimo_fecha || c.ultimo_km !== null ? { fecha: c.ultimo_fecha, km: c.ultimo_km } : null;
  const proximoKm = c.cada_km && base?.km != null ? base.km + c.cada_km : null;
  const proximaFecha = c.cada_meses && base?.fecha ? sumarMeses(base.fecha, c.cada_meses) : null;
  const faltanKm = proximoKm !== null && kmHoy !== null ? proximoKm - kmHoy : null;
  const faltanDias = proximaFecha ? diasEntre(hoy, proximaFecha) : null;

  let estado: Estado;
  if (faltanKm === null && faltanDias === null) estado = "sin_datos";
  else if ((faltanKm !== null && faltanKm <= 0) || (faltanDias !== null && faltanDias < 0)) estado = "vencido";
  else if ((faltanKm !== null && faltanKm <= c.aviso_km) || (faltanDias !== null && faltanDias <= c.aviso_dias)) estado = "proximo";
  else estado = "ok";
  return { estado, base, proximoKm, proximaFecha, faltanKm, faltanDias };
}

/**
 * Qué disparó el aviso, para el texto de la notificación: vencido por km si ya pasó el km (si no,
 * por fecha); próximo por días si está dentro del aviso en días (si no, por km). Igual que
 * estado_control_calc() en la base.
 */
export function motivoAviso(c: Pick<Control, "aviso_dias">, e: EstadoControl): "km" | "dias" | null {
  if (e.estado === "vencido") return e.faltanKm !== null && e.faltanKm <= 0 ? "km" : "dias";
  if (e.estado === "proximo") return e.faltanDias !== null && e.faltanDias <= c.aviso_dias ? "dias" : "km";
  return null;
}

export type Aviso = { unidad_id: string; unidad: string; control_id: string; control: string; estado: EstadoControl };

/** Los controles activos vencidos o próximos de todas las unidades, primero los vencidos. */
export function avisosMantenimiento(d: {
  unidades: { id: string; nombre: string }[];
  controles: Control[];
  mantenimientos: Mantenimiento[];
  lecturas: Lectura[];
  hoy: string;
}): Aviso[] {
  const avisos: Aviso[] = [];
  for (const u of d.unidades) {
    const km = kmActual(d.lecturas.filter((l) => l.unidad_id === u.id))?.km ?? null;
    for (const c of d.controles) {
      if (c.unidad_id !== u.id || !c.activo) continue;
      const estado = estadoControl(c, d.mantenimientos, km, d.hoy);
      if (estado.estado === "vencido" || estado.estado === "proximo") avisos.push({ unidad_id: u.id, unidad: u.nombre, control_id: c.id, control: c.nombre, estado });
    }
  }
  return avisos.sort((a, b) => Number(b.estado.estado === "vencido") - Number(a.estado.estado === "vencido"));
}

/** Cuánto cuesta mantener la unidad por cada km recorrido (centavos). Sin km recorridos no hay número. */
export function costoPorKm(totalCentavos: number, kmRecorridos: number): number | null {
  return kmRecorridos > 0 ? Math.round(totalCentavos / kmRecorridos) : null;
}

export type Plantilla = { nombre: string; emoji: string; cada_km: number | null; cada_meses: number | null; aviso_km: number; aviso_dias: number };

const PLANTILLAS: Plantilla[] = [
  { nombre: "Service", emoji: "🛢️", cada_km: 20000, cada_meses: 12, aviso_km: 1500, aviso_dias: 15 },
  { nombre: "RTO / VTV", emoji: "📋", cada_km: null, cada_meses: 12, aviso_km: 0, aviso_dias: 30 },
  { nombre: "Seguro", emoji: "🛡️", cada_km: null, cada_meses: 12, aviso_km: 0, aviso_dias: 30 },
  { nombre: "Habilitación de carga", emoji: "📄", cada_km: null, cada_meses: 12, aviso_km: 0, aviso_dias: 30 },
  { nombre: "Cubiertas", emoji: "🛞", cada_km: 60000, cada_meses: null, aviso_km: 3000, aviso_dias: 15 },
  { nombre: "Frenos", emoji: "🛑", cada_km: 40000, cada_meses: null, aviso_km: 2000, aviso_dias: 15 },
];

/** Plantillas que la unidad todavía no tiene (por nombre); el service toma el intervalo de la unidad si está cargado. */
export function plantillasPara(nombresExistentes: string[], intervaloServiceKm: number | null): Plantilla[] {
  const tiene = new Set(nombresExistentes.map((n) => n.trim().toLocaleLowerCase("es")));
  return PLANTILLAS.filter((p) => !tiene.has(p.nombre.toLocaleLowerCase("es"))).map((p) =>
    p.nombre === "Service" && intervaloServiceKm ? { ...p, cada_km: intervaloServiceKm } : p,
  );
}

export const NOMBRE_ESTADO: Record<Estado, string> = {
  vencido: "Vencido",
  proximo: "Se acerca",
  ok: "Al día",
  sin_datos: "Falta el último",
};

/** "Faltan 1.400 km" / "Vence en 6 días" / "Venció hace 24 días" / "Pasado por 500 km": lo más urgente primero. */
export function cuandoToca(e: EstadoControl): string {
  const n = (x: number) => new Intl.NumberFormat("es-AR").format(x);
  const partes: { urgencia: number; texto: string }[] = [];
  if (e.faltanKm !== null) {
    partes.push({ urgencia: e.faltanKm / KM_POR_DIA_MAXIMO * 3, texto: e.faltanKm <= 0 ? `Pasado por ${n(-e.faltanKm)} km` : `Faltan ${n(e.faltanKm)} km` });
  }
  if (e.faltanDias !== null) {
    const d = e.faltanDias;
    const texto = d < 0 ? `Venció hace ${n(-d)} ${-d === 1 ? "día" : "días"}` : d === 0 ? "Vence hoy" : `Vence en ${n(d)} ${d === 1 ? "día" : "días"}`;
    partes.push({ urgencia: d, texto });
  }
  return partes.sort((a, b) => a.urgencia - b.urgencia).map((p) => p.texto).join(" · ");
}

/** "Cada 20.000 km o 12 meses" / "Cada 12 meses" / "Cada 1 mes". */
export function reglaControl(c: Pick<Control, "cada_km" | "cada_meses">): string {
  const partes = [
    c.cada_km ? `${new Intl.NumberFormat("es-AR").format(c.cada_km)} km` : null,
    c.cada_meses ? `${c.cada_meses} ${c.cada_meses === 1 ? "mes" : "meses"}` : null,
  ].filter(Boolean);
  return `Cada ${partes.join(" o ")}`;
}
