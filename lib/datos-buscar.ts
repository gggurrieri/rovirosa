import "server-only";
import { mensajeDeBase } from "./errores";
import { esBusquedaValida, MAXIMO_RESULTADOS, MENSAJE_BUSQUEDA_CORTA } from "./identificacion-auto";
import { crearClienteServidor } from "./supabase/server";
import { type EstadoViaje, numeroDeCodigo } from "./viajes";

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

export type ViajeEncontrado = {
  id: string;
  numero: number;
  fecha_salida: string;
  origen: string;
  destino: string;
  estado: EstadoViaje;
  /** Coincidió por el número de antes de la numeración por empresa (un documento viejo dice «#187»). */
  antes: number | null;
};

export type ResultadoViajes = { ok: true; viajes: ViajeEncontrado[] } | { ok: false; error: string };

/**
 * Viajes por código: "V-12" busca el número actual; "#187" o "187", también el de antes
 * (numero_anterior). RLS filtra por empresa: la app no filtra a mano. A lo sumo 2 viajes.
 * Null si el texto no parece un código.
 */
export async function buscarViajesPorCodigo(texto: string): Promise<ResultadoViajes | null> {
  const codigo = numeroDeCodigo(texto);
  if (!codigo) return null;
  const supabase = await crearClienteServidor();
  const consulta = supabase.from("viajes").select("id, numero, numero_anterior, fecha_salida, origen, destino, estado");
  const { data, error } = codigo.soloActual
    ? await consulta.eq("numero", codigo.numero).limit(2)
    : await consulta.or(`numero.eq.${codigo.numero},numero_anterior.eq.${codigo.numero}`).limit(2);
  if (error) {
    console.error("[buscar viajes]", error.message);
    return { ok: false, error: "No pudimos buscar. Revisá la conexión y probá de nuevo." };
  }
  const viajes = (data ?? []).map((v) => {
    const numero = Number(v.numero);
    const anterior = v.numero_anterior === null ? null : Number(v.numero_anterior);
    return {
      id: v.id as string,
      numero,
      fecha_salida: v.fecha_salida as string,
      origen: v.origen as string,
      destino: v.destino as string,
      estado: v.estado as EstadoViaje,
      antes: numero !== codigo.numero && anterior === codigo.numero ? anterior : null,
    };
  });
  // Primero el que tiene ese número hoy; después el que lo tenía antes
  viajes.sort((a, b) => Number(a.antes !== null) - Number(b.antes !== null));
  return { ok: true, viajes };
}
