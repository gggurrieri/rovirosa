"use server";

import { z } from "zod";
import type { DatosEntrega, ResultadoEntrega } from "@/components/entrega/FormularioEntrega";
import { type Identificar, registrarEntrega } from "@/lib/entregas-servidor";
import { mensajeDeBase } from "@/lib/errores";
import { type IdentificacionACargar, limpiarIdentificaciones, mensajeYaCargado } from "@/lib/identificacion-auto";
import { anotarFlujoLink, inicio } from "@/lib/flujos";
import { limpiarUbicacion, validarFoto } from "@/lib/fotos";
import { type DatosGasto, type ResultadoGasto, registrarGasto } from "@/lib/gastos-servidor";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";
import { subirFotoAuto } from "@/lib/supabase/servicio";

type Resultado = { ok: true } | { ok: false; error: string };
type Anonimo = ReturnType<typeof crearClienteAnonimo>;

// Lo que manda el navegador del chofer: ids de ítems y patente o chasis por ítem (el largo y el
// formato los revisa limpiarIdentificaciones, y después la base).
const textoCorto = (max: number) => z.string().max(max).optional().default("");
const esquemaIdentificacion = z.object({ dominio: textoCorto(40), chasis: textoCorto(60) });
const esquemaIdentificaciones = z.record(z.guid(), esquemaIdentificacion).optional();
const esquemaItems = z.array(z.guid()).max(50);
const MENSAJE_DATOS = "Revisá los autos elegidos, la patente y el N.º de chasis.";

/**
 * El chofer completa la patente o el chasis de un auto de su viaje. La base valida el link, solo
 * carga un auto sin patente ni chasis (no pisa lo que cargó la oficina). El aviso de repetido es
 * solo para la oficina: al chofer no se le dice si el dato está en otro auto.
 */
function identificarConLink(supabase: Anonimo, token: string): Identificar {
  return async (id: IdentificacionACargar) => {
    const { data, error } = await supabase.rpc("identificar_auto_link", { p_token: token, p_item_id: id.item, p_dominio: id.dominio, p_chasis: id.chasis });
    if (error) return { error: mensajeDeBase(error) };
    const r = (data ?? {}) as { dominio: string | null; chasis: string | null; ya_cargado?: boolean; ya_cargado_patente?: boolean; ya_cargado_chasis?: boolean };
    // La base no compara (no dice si lo que mandó es igual): si lo que quedó coincide con lo que
    // escribió el chofer (por ejemplo, un reintento), no hay nada que avisar.
    const igual = Boolean((id.chasis && r.chasis === `…${id.chasis.slice(-6)}`) || (id.dominio && r.dominio === id.dominio));
    return { aviso: r.ya_cargado && !igual ? mensajeYaCargado(r) : null };
  };
}

/** El chofer registra una entrega con su link (sin usuario): la base valida el token. */
export async function entregarConLink(token: string, d: DatosEntrega): Promise<ResultadoEntrega> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link de entrega no es válido." };
  const items = esquemaItems.safeParse(d?.items);
  const identificaciones = esquemaIdentificaciones.safeParse(d?.identificaciones ?? undefined);
  if (!items.success || !identificaciones.success) return { ok: false, error: MENSAJE_DATOS };
  d = { ...d, items: items.data, identificaciones: identificaciones.data };
  const desde = inicio();
  const supabase = crearClienteAnonimo();
  const u = limpiarUbicacion(d.ubicacion);
  // Se guarda el error de la base (si hubo) para saber si fue una falla o una regla de negocio.
  let errorBase: { code?: string } | null = null;
  const r = await registrarEntrega(
    (fn, args) => supabase.rpc(fn, args).then((res) => ((errorBase = res.error ?? errorBase), res)),
    "registrar_constancia_link",
    { p_token: token, p_lat: u?.lat ?? null, p_lng: u?.lng ?? null, p_precision: u?.precision ?? null }, d,
    identificarConLink(supabase, token));
  anotarFlujoLink(supabase, token, "entrega_link", desde, r.ok ? null : (errorBase ?? "rechazado"));
  return r;
}

/**
 * Una foto del auto (retiro o entrega). Tres pasos: la base valida el link y reserva la ruta en la
 * carpeta de la empresa; el servidor sube el archivo con su clave; la base confirma que llegó.
 * Reintentar con el mismo id no duplica nada.
 */
export async function fotoConLink(token: string, f: FormData): Promise<Resultado> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link del viaje no es válido." };
  const archivo = f.get("archivo");
  if (!(archivo instanceof Blob)) return { ok: false, error: "No llegó la foto. Probá de nuevo." };
  const datos = {
    id: String(f.get("id") ?? ""),
    item: String(f.get("item") ?? ""),
    momento: f.get("momento"),
    angulo: f.get("angulo"),
    nota: String(f.get("nota") ?? "").trim(),
    bytes: new Uint8Array(await archivo.arrayBuffer()),
  };
  const invalido = validarFoto(datos);
  if (invalido) return { ok: false, error: invalido };

  const desde = inicio();
  const supabase = crearClienteAnonimo();
  const { data: ruta, error } = await supabase.rpc("preparar_foto_link", {
    p_token: token,
    p_id: datos.id,
    p_item: datos.item,
    p_momento: datos.momento,
    p_angulo: datos.angulo,
    p_nota: datos.nota || null,
    p_bytes: datos.bytes.length,
  });
  if (error) {
    anotarFlujoLink(supabase, token, "foto_link", desde, error);
    return { ok: false, error: mensajeDeBase(error) };
  }
  const fallo = await subirFotoAuto(String(ruta), datos.bytes);
  if (fallo) {
    anotarFlujoLink(supabase, token, "foto_link", desde, "error_servidor"); // no se pudo subir el archivo
    return { ok: false, error: fallo };
  }
  const conf = await supabase.rpc("confirmar_foto_link", { p_token: token, p_id: datos.id });
  anotarFlujoLink(supabase, token, "foto_link", desde, conf.error);
  return conf.error ? { ok: false, error: mensajeDeBase(conf.error) } : { ok: true };
}

/**
 * El chofer confirma que retiró un auto (con sus fotos), con la ubicación si la dio. Si escribió la
 * patente o el chasis, se guarda primero (si no es válido, no se retira: lo corrige y confirma de nuevo).
 */
export async function retirarConLink(
  token: string,
  item: string,
  ubicacion: unknown,
  identificacion?: { dominio: string; chasis: string },
): Promise<Resultado & { conUbicacion?: boolean; aviso?: string | null }> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link del viaje no es válido." };
  const idItem = z.guid().safeParse(item);
  const escrito = esquemaIdentificacion.optional().safeParse(identificacion ?? undefined);
  if (!idItem.success || !escrito.success) return { ok: false, error: MENSAJE_DATOS };
  const u = limpiarUbicacion(ubicacion);
  const supabase = crearClienteAnonimo();
  const ids = limpiarIdentificaciones(escrito.data ? { [idItem.data]: escrito.data } : null, [idItem.data]);
  if (!ids.ok) return { ok: false, error: ids.error };
  let aviso: string | null = null;
  for (const id of ids.lista) {
    const r = await identificarConLink(supabase, token)(id);
    if ("error" in r) return { ok: false, error: r.error };
    aviso = r.aviso;
  }
  const { data, error } = await supabase.rpc("retirar_con_link", {
    p_token: token,
    p_item: idItem.data,
    p_lat: u?.lat ?? null,
    p_lng: u?.lng ?? null,
    p_precision: u?.precision ?? null,
  });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, conUbicacion: Boolean((data as { con_ubicacion?: boolean })?.con_ubicacion), aviso };
}

/** El chofer carga un gasto del viaje con su link. */
export async function gastoConLink(token: string, d: DatosGasto): Promise<ResultadoGasto> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link del viaje no es válido." };
  const supabase = crearClienteAnonimo();
  return registrarGasto((fn, args) => supabase.rpc(fn, args), "registrar_gasto_link", { p_token: token }, d);
}

/** El chofer anula un gasto que cargó por error (si la oficina todavía no lo revisó). */
export async function anularGastoConLink(token: string, id: string): Promise<Resultado> {
  if (!TOKEN_SECRETO.test(String(token))) return { ok: false, error: "El link del viaje no es válido." };
  const { error } = await crearClienteAnonimo().rpc("anular_gasto_link", { p_token: token, p_id: String(id) });
  return error ? { ok: false, error: mensajeDeBase(error) } : { ok: true };
}
