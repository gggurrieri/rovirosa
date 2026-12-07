"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { revalidatePath } from "next/cache";
import { parsearPlata } from "@/lib/cobros";
import { mensajeDeBase } from "@/lib/errores";
import { parsearKm } from "@/lib/gastos";
import { crearClienteServidor } from "@/lib/supabase/server";

type Resultado = { ok: true } | { ok: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const FOTO_MAXIMA = 380_000;

const kmOpcional = (texto: string): { ok: true; valor: number | null } | { ok: false; error: string } => parsearKm(String(texto ?? ""));
const entero = (texto: string) => {
  const limpio = String(texto ?? "").trim().replace(/\./g, "");
  if (limpio === "") return null;
  return /^\d{1,7}$/.test(limpio) ? Number(limpio) : NaN;
};

function refrescar(unidadId: string) {
  revalidatePath("/mantenimiento");
  revalidatePath(`/mantenimiento/${unidadId}`);
  revalidatePath("/");
}

export type DatosMantenimientoForm = {
  id: string;
  unidad_id: string;
  control_id: string | null;
  fecha: string;
  km: string;
  monto: string;
  proveedor: string;
  detalle: string;
  foto: string | null;
};

/** Registrar un service, un vencimiento renovado o una reparación (dueño y administración). */
export async function registrarMantenimiento(d: DatosMantenimientoForm): Promise<Resultado & { repetido?: boolean }> {
  await exigirAppAccion();
  if (!UUID.test(String(d?.id)) || !UUID.test(String(d.unidad_id))) return { ok: false, error: "No se pudo guardar. Recargá la página." };
  if (d.control_id !== null && !UUID.test(String(d.control_id))) return { ok: false, error: "Elegí qué se hizo." };
  if (!FECHA.test(String(d.fecha))) return { ok: false, error: "Elegí la fecha." };
  const km = kmOpcional(d.km);
  if (!km.ok) return km;
  let monto = 0;
  if (String(d.monto ?? "").trim() !== "") {
    const p = parsearPlata(String(d.monto));
    if (!p.ok) return { ok: false, error: p.error };
    monto = p.centavos;
  }
  const detalle = String(d.detalle ?? "").trim().replace(/\s+/g, " ");
  if (d.control_id === null && detalle.length < 3) return { ok: false, error: "Contá qué se hizo (por ejemplo, cambio de embrague)." };
  const foto = d.foto === null || d.foto === undefined ? null : String(d.foto);
  if (foto !== null && (!foto.startsWith("data:image/jpeg;base64,") || foto.length > FOTO_MAXIMA)) {
    return { ok: false, error: "La foto de la factura no se pudo leer. Sacala de nuevo." };
  }
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("registrar_mantenimiento", {
    p_id: d.id,
    p_unidad_id: d.unidad_id,
    p_control_id: d.control_id,
    p_fecha: d.fecha,
    p_km: km.valor,
    p_monto_centavos: monto,
    p_proveedor: String(d.proveedor ?? "").slice(0, 80) || null,
    p_detalle: detalle.slice(0, 300) || null,
    p_foto: foto,
  });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  refrescar(d.unidad_id);
  return { ok: true, repetido: (data as { repetido?: boolean })?.repetido === true };
}

export async function anularMantenimiento(id: string, unidadId: string, motivo: string): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(id)) || !UUID.test(String(unidadId))) return { ok: false, error: "No se encontró el mantenimiento." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("anular_mantenimiento", { p_id: id, p_motivo: String(motivo).slice(0, 300) });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  refrescar(unidadId);
  return { ok: true };
}

/** Corregir el km del tablero a mano (manda sobre los tickets y los viajes desde hoy). */
export async function corregirKm(unidadId: string, texto: string): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(unidadId))) return { ok: false, error: "No se encontró la unidad." };
  const km = kmOpcional(texto);
  if (!km.ok) return km;
  if (km.valor === null) return { ok: false, error: "Escribí los km que marca el tablero." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("corregir_km_unidad", { p_unidad_id: unidadId, p_km: km.valor });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  refrescar(unidadId);
  return { ok: true };
}

export type DatosControlForm = {
  id: string | null;
  unidad_id: string;
  nombre: string;
  cada_km: string;
  cada_meses: string;
  ultimo_fecha: string;
  ultimo_km: string;
  aviso_km: string;
  aviso_dias: string;
  activo: boolean;
};

/** El dueño arma o cambia un control del plan (la base exige que sea el dueño). */
export async function guardarControl(d: DatosControlForm): Promise<Resultado> {
  await exigirAppAccion();
  if (!UUID.test(String(d?.unidad_id)) || (d.id !== null && !UUID.test(String(d.id)))) return { ok: false, error: "No se encontró el control." };
  const nombre = String(d.nombre ?? "").trim().replace(/\s+/g, " ");
  if (nombre.length < 2) return { ok: false, error: "Escribí el nombre (por ejemplo, Service o Seguro)." };
  const cadaKm = entero(d.cada_km);
  const cadaMeses = entero(d.cada_meses);
  const avisoKm = entero(d.aviso_km);
  const avisoDias = entero(d.aviso_dias);
  if ([cadaKm, cadaMeses, avisoKm, avisoDias].some((x) => Number.isNaN(x))) return { ok: false, error: "Revisá los números: solo dígitos, sin decimales." };
  if (cadaKm === null && cadaMeses === null) return { ok: false, error: "Poné cada cuántos km o cada cuántos meses." };
  const ultimoKm = kmOpcional(d.ultimo_km);
  if (!ultimoKm.ok) return ultimoKm;
  const ultimoFecha = String(d.ultimo_fecha ?? "").trim();
  if (ultimoFecha !== "" && !FECHA.test(ultimoFecha)) return { ok: false, error: "Elegí la fecha del último." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_control", {
    p_id: d.id,
    p_unidad_id: d.unidad_id,
    p_nombre: nombre.slice(0, 60),
    p_cada_km: cadaKm,
    p_cada_meses: cadaMeses,
    p_ultimo_fecha: ultimoFecha || null,
    p_ultimo_km: ultimoKm.valor,
    p_aviso_km: avisoKm ?? (cadaKm ? 1500 : 0),
    p_aviso_dias: avisoDias ?? 15,
    p_activo: d.activo !== false,
  });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  refrescar(d.unidad_id);
  revalidatePath(`/mantenimiento/${d.unidad_id}/plan`);
  return { ok: true };
}
