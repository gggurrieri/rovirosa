"use server";
import { exigirAppAccion } from "@/lib/guardia";

import { redirect } from "next/navigation";
import { z } from "zod";
import { parsearPlata } from "@/lib/cobros";
import { parsearConsumo } from "@/lib/combustible";
import { parsearCSVTarifas } from "@/lib/configuracion";
import { obtenerSesion } from "@/lib/datos";
import { calcularDistancia, type Conocidos, coordenadasValidas, type ResultadoDistancia } from "@/lib/distancias";
import { configORS } from "@/lib/ors";
import { esModoChofer, parsearPorcentaje, validarCostoChofer } from "@/lib/ganancia";
import { mensajeDeBase } from "@/lib/errores";
import { normalizarWhatsApp } from "@/lib/recordatorio";
import { crearClienteServidor } from "@/lib/supabase/server";

export type Estado = { error: string | null };

/** La configuración es del dueño (la base también lo exige): se corta antes de consultar nada. */
async function noEsDueno(): Promise<boolean> {
  const { perfil } = await obtenerSesion();
  return perfil?.rol !== "dueno";
}
const SOLO_DUENO = { error: "Solo el dueño puede cambiar la configuración." };

const idOpcional = z.union([z.literal("nueva"), z.guid()]).transform((v) => (v === "nueva" ? null : v));
const texto = (max: number) => z.string().trim().max(max);

export async function guardarTarifa(_anterior: Estado, formData: FormData): Promise<Estado> {
  await exigirAppAccion();
  if (await noEsDueno()) return SOLO_DUENO;
  const precio = parsearPlata(String(formData.get("precio") ?? ""));
  if (!precio.ok && String(formData.get("precio") ?? "").trim() !== "0") return { error: `Precio: ${precio.error}` };
  const v = z
    .object({ id: idOpcional, origen: texto(80), destino: texto(80), km: z.coerce.number().int(), moneda: z.enum(["ARS", "USD"]), activa: z.boolean() })
    .safeParse({
      id: formData.get("id"),
      origen: String(formData.get("origen") ?? ""),
      destino: String(formData.get("destino") ?? ""),
      km: formData.get("km"),
      moneda: formData.get("moneda"),
      activa: formData.get("activa") === "on",
    });
  if (!v.success) return { error: "Revisá los datos de la tarifa." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_tarifa", {
    p_id: v.data.id,
    p_origen: v.data.origen,
    p_destino: v.data.destino,
    p_km: v.data.km,
    p_precio_centavos: precio.ok ? precio.centavos : 0,
    p_moneda: v.data.moneda,
    p_activa: v.data.activa,
  });
  if (error) return { error: mensajeDeBase(error) };
  redirect("/configuracion/tarifas?guardada=1");
}

export async function guardarUnidad(_anterior: Estado, formData: FormData): Promise<Estado> {
  await exigirAppAccion();
  if (await noEsDueno()) return SOLO_DUENO;
  const v = z
    .object({
      id: idOpcional,
      nombre: texto(60),
      patente: texto(12),
      tipo: z.enum(["mosquito", "camioneta_carro", "otro"]),
      capacidad: z.coerce.number().int(),
      chofer: z.union([z.literal(""), z.guid()]),
      activa: z.boolean(),
    })
    .safeParse({
      id: formData.get("id"),
      nombre: String(formData.get("nombre") ?? ""),
      patente: String(formData.get("patente") ?? ""),
      tipo: formData.get("tipo"),
      capacidad: formData.get("capacidad"),
      chofer: String(formData.get("chofer") ?? ""),
      activa: formData.get("activa") === "on",
    });
  if (!v.success) return { error: "Revisá los datos de la unidad." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_unidad", {
    p_id: v.data.id,
    p_nombre: v.data.nombre,
    p_patente: v.data.patente,
    p_tipo: v.data.tipo,
    p_capacidad: v.data.capacidad,
    p_chofer_habitual_id: v.data.chofer || null,
    p_activa: v.data.activa,
  });
  if (error) return { error: mensajeDeBase(error) };
  redirect("/configuracion/unidades?guardada=1");
}

export async function guardarChofer(_anterior: Estado, formData: FormData): Promise<Estado> {
  await exigirAppAccion();
  if (await noEsDueno()) return SOLO_DUENO;
  const v = z
    .object({ id: idOpcional, nombre: texto(80), telefono: texto(30), activo: z.boolean() })
    .safeParse({
      id: formData.get("id"),
      nombre: String(formData.get("nombre") ?? ""),
      telefono: String(formData.get("telefono") ?? ""),
      activo: formData.get("activo") === "on",
    });
  if (!v.success) return { error: "Revisá los datos del chofer." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_chofer", { p_id: v.data.id, p_nombre: v.data.nombre, p_telefono: v.data.telefono, p_activo: v.data.activo });
  if (error) return { error: mensajeDeBase(error) };
  redirect("/configuracion/choferes?guardado=1");
}

export async function guardarEmpresa(_anterior: Estado, formData: FormData): Promise<Estado> {
  await exigirAppAccion();
  if (await noEsDueno()) return SOLO_DUENO;
  const v = z
    .object({ nombre: texto(120), cuit: texto(20), dias: z.coerce.number().int(), whatsapp: texto(30), horizonte: z.coerce.number().int().nullable() })
    .safeParse({
      nombre: String(formData.get("nombre") ?? ""),
      cuit: String(formData.get("cuit") ?? ""),
      dias: formData.get("dias"),
      whatsapp: String(formData.get("whatsapp") ?? ""),
      // Solo con «Próximas salidas» prendida viene el campo; si no, la base no lo toca (null).
      horizonte: formData.has("horizonte") ? formData.get("horizonte") : null,
    });
  if (!v.success) return { error: "Revisá los datos de la empresa." };
  if (v.data.horizonte !== null && (v.data.horizonte < 7 || v.data.horizonte > 60)) return { error: "Las próximas salidas se muestran de 7 a 60 días." };
  // WhatsApp para que los clientes escriban desde el seguimiento: vacío = se borra.
  const whatsapp = v.data.whatsapp === "" ? "" : normalizarWhatsApp(v.data.whatsapp);
  if (whatsapp === null) return { error: "Revisá el WhatsApp: con característica, por ejemplo 11 5555 1234." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_empresa", {
    p_nombre: v.data.nombre,
    p_cuit: v.data.cuit,
    p_dias_vencimiento: v.data.dias,
    p_whatsapp: whatsapp,
    p_horizonte: v.data.horizonte,
  });
  if (error) return { error: mensajeDeBase(error) };
  redirect("/configuracion/empresa?guardada=1");
}

/** Prende o apaga las fotos obligatorias al retirar y entregar con el link del chofer (solo el dueño). */
export async function guardarFotosObligatorias(valor: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  await exigirAppAccion();
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_fotos_obligatorias", { p_valor: Boolean(valor) });
  return error ? { ok: false, error: mensajeDeBase(error) } : { ok: true };
}

export type VistaPrevia = { actual: { autos: number; ars: number; usd: number }; nuevo: { autos: number; ars: number; usd: number } } | null;

export async function previsualizarVencimiento(dias: number): Promise<VistaPrevia> {
  await exigirAppAccion();
  if (!Number.isInteger(dias) || dias < 0 || dias > 180) return null;
  if (await noEsDueno()) return null;
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("vista_previa_vencimiento", { p_dias: dias });
  if (error) return null;
  const n = (x: { autos: unknown; ars: unknown; usd: unknown }) => ({ autos: Number(x.autos), ars: Number(x.ars), usd: Number(x.usd) });
  const d = data as { actual: { autos: unknown; ars: unknown; usd: unknown }; nuevo: { autos: unknown; ars: unknown; usd: unknown } };
  return { actual: n(d.actual), nuevo: n(d.nuevo) };
}

export async function importarTarifas(_anterior: Estado, formData: FormData): Promise<Estado> {
  await exigirAppAccion();
  if (await noEsDueno()) return SOLO_DUENO;
  const texto = String(formData.get("csv") ?? "");
  if (texto.length > 200_000) return { error: "El archivo es muy grande (hasta 500 tarifas por vez)." };
  // Se vuelve a leer acá: no se confía en lo que mostró el navegador.
  const { filas, errores } = parsearCSVTarifas(texto);
  if (errores.length > 0) return { error: `Corregí la fila ${errores[0].linea}: ${errores[0].error}` };
  if (filas.length === 0) return { error: "No hay tarifas para importar." };
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("importar_tarifas", { p_filas: filas });
  if (error) return { error: mensajeDeBase(error) };
  const r = data as { creadas: number; actualizadas: number };
  redirect(`/configuracion/tarifas?creadas=${r.creadas}&actualizadas=${r.actualizadas}`);
}

/**
 * Consumo esperado (Configuración → Combustible): litros cada 100 km por unidad (`u:<unidad>`),
 * litros ida y vuelta por ruta y unidad (`r:<tarifa>:<unidad>`) y el semáforo. Vacío = "no lo sé".
 */
export async function guardarConsumo(_anterior: Estado, formData: FormData): Promise<Estado> {
  await exigirAppAccion();
  if (await noEsDueno()) return SOLO_DUENO;
  const unidades: { unidad_id: string; litros_cada_100km: number | null }[] = [];
  const rutas: { tarifa_id: string; unidad_id: string; litros: number | null }[] = [];
  const id = z.guid();
  for (const [clave, valor] of formData.entries()) {
    if (typeof valor !== "string") continue;
    const partes = clave.split(":");
    if (partes[0] === "u" && partes.length === 2 && id.safeParse(partes[1]).success) {
      const r = parsearConsumo(valor, 200);
      if (!r.ok) return { error: `Litros cada 100 km: ${r.error}` };
      unidades.push({ unidad_id: partes[1], litros_cada_100km: r.valor });
    } else if (partes[0] === "r" && partes.length === 3 && id.safeParse(partes[1]).success && id.safeParse(partes[2]).success) {
      const r = parsearConsumo(valor, 10000);
      if (!r.ok) return { error: `Litros de una ruta: ${r.error}` };
      rutas.push({ tarifa_id: partes[1], unidad_id: partes[2], litros: r.valor });
    }
  }
  const umbrales = z
    .object({ amarillo: z.coerce.number().int().min(1).max(100), rojo: z.coerce.number().int().min(2).max(200) })
    .safeParse({ amarillo: formData.get("amarillo"), rojo: formData.get("rojo") });
  if (!umbrales.success) return { error: "Revisá los porcentajes del semáforo (números enteros)." };
  if (umbrales.data.rojo <= umbrales.data.amarillo) return { error: "El rojo tiene que ser un porcentaje mayor que el amarillo." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_consumo", { p_unidades: unidades, p_rutas: rutas, p_amarillo: umbrales.data.amarillo, p_rojo: umbrales.data.rojo });
  if (error) return { error: mensajeDeBase(error) };
  redirect("/configuracion/combustible?guardado=1");
}

/** "Calcular km" de una tarifa: consulta OpenRouteService desde el servidor (la clave no sale de acá). */
export async function calcularKm(origen: string, destino: string, conocidos: Conocidos = {}): Promise<ResultadoDistancia> {
  await exigirAppAccion();
  if (await noEsDueno()) return { ok: false, error: "Solo el dueño puede cambiar la configuración." };
  return calcularDistancia(String(origen).slice(0, 80), String(destino).slice(0, 80), configORS(), {
    origen: coordenadasValidas(conocidos?.origen) ? conocidos.origen : null,
    destino: coordenadasValidas(conocidos?.destino) ? conocidos.destino : null,
  });
}

/** Interruptor «El administrativo ve la ganancia». Solo el dueño (también lo controla la base). */
export async function guardarAdminVeGanancia(valor: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  await exigirAppAccion();
  if (await noEsDueno()) return { ok: false, ...SOLO_DUENO };
  if (typeof valor !== "boolean") return { ok: false, error: "Elegí si el administrativo ve la ganancia." };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_admin_ve_ganancia", { p_valor: valor });
  return error ? { ok: false, error: mensajeDeBase(error) } : { ok: true };
}

/** Cómo se le paga al chofer, para la ganancia por viaje (solo el dueño; la base lo vuelve a validar). */
export async function guardarCostoChofer(modo: string, texto: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await exigirAppAccion();
  if (await noEsDueno()) return { ok: false, ...SOLO_DUENO };
  if (!esModoChofer(modo)) return { ok: false, error: "Elegí una forma de pago del chofer." };
  let valor = 0;
  if (modo === "porcentaje") {
    const p = parsearPorcentaje(texto);
    if (!p.ok) return p;
    valor = p.valor;
  } else if (modo !== "ninguno") {
    const p = parsearPlata(texto);
    if (!p.ok) return p;
    valor = p.centavos;
  }
  const error = validarCostoChofer({ modo, valor });
  if (error) return { ok: false, error };
  const supabase = await crearClienteServidor();
  const r = await supabase.rpc("guardar_costo_chofer", { p_modo: modo, p_valor: valor });
  return r.error ? { ok: false, error: mensajeDeBase(r.error) } : { ok: true };
}
