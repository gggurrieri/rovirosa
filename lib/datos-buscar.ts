import "server-only";
import { mensajeDeBase } from "./errores";
import { esBusquedaValida, MAXIMO_RESULTADOS, MENSAJE_BUSQUEDA_CORTA } from "./identificacion-auto";
import { crearClienteServidor } from "./supabase/server";
import type { EstadoViaje } from "./viajes";

export type ViajeDelAuto = {
  viaje_id: string;
  numero: number;
  fecha_salida: string;
  origen: string;
  destino: string;
  estado: EstadoViaje;
  item_id: string;
  /** El auto se bajó de ese viaje (o el viaje se canceló con él). */
  cancelado: boolean;
  fecha_entrega: string | null;
  /** Número de la constancia de entrega vigente, si tiene. */
  constancia: number | null;
};

export type AutoEncontrado = {
  id: string;
  marca: string;
  modelo: string;
  anio: number | null;
  dominio: string | null;
  chasis: string | null;
  cliente: { id: string; nombre: string };
  /** Del más reciente al más viejo, incluidos entregados, cerrados y cancelados. */
  viajes: ViajeDelAuto[];
};

export { MAXIMO_RESULTADOS };

export type ResultadoBusqueda = { ok: true; autos: AutoEncontrado[]; hayMas: boolean } | { ok: false; error: string };

/**
 * Autos por patente o N.º de chasis (buscar_autos en la base; RLS: solo los de la empresa).
 * Con 2 letras o números busca exacto; desde 3, también por parte. Hasta 20; hayMas si quedaron otros.
 */
export async function buscarAutos(texto: string): Promise<ResultadoBusqueda> {
  if (!esBusquedaValida(texto)) return { ok: false, error: MENSAJE_BUSQUEDA_CORTA };
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("buscar_autos", { p_texto: texto });
  if (error) {
    const mensaje = mensajeDeBase(error);
    return { ok: false, error: mensaje.startsWith("No pudimos guardar") ? "No pudimos buscar. Revisá la conexión y probá de nuevo." : mensaje };
  }
  const respuesta = (data as { autos?: AutoEncontrado[]; hay_mas?: boolean } | null) ?? {};
  const autos = (respuesta.autos ?? []).slice(0, MAXIMO_RESULTADOS).map((a) => ({
    ...a,
    viajes: (a.viajes ?? []).map((v) => ({ ...v, numero: Number(v.numero), constancia: v.constancia === null ? null : Number(v.constancia) })),
  }));
  return { ok: true, autos, hayMas: respuesta.hay_mas === true };
}
