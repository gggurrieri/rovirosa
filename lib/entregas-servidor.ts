// Registrar una entrega con firma (núcleo común del link del chofer y de la app).

import type { DatosEntrega, ResultadoEntrega } from "@/components/entrega/FormularioEntrega";
import { limpiarDNI, validarEntrega } from "./constancias";
import { mensajeDeBase } from "./errores";
import { type IdentificacionACargar, limpiarIdentificaciones } from "./identificacion-auto";

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

/**
 * Completa la patente o el chasis de un auto antes de la constancia (link: identificar_auto_link;
 * app: identificar_auto). Devuelve un aviso para mostrar después del ✅ (repetido, ya cargado) o un error.
 */
export type Identificar = (id: IdentificacionACargar) => Promise<{ error: string } | { aviso: string | null }>;

export async function registrarEntrega(
  rpc: Rpc,
  fn: string,
  args: Record<string, unknown>,
  d: DatosEntrega,
  identificar?: Identificar,
): Promise<ResultadoEntrega> {
  const datos = {
    items: Array.isArray(d.items) ? d.items.filter((x) => typeof x === "string").slice(0, 50) : [],
    nombre: String(d.nombre ?? "").slice(0, 120),
    dni: String(d.dni ?? ""),
    observaciones: String(d.observaciones ?? "").slice(0, 1000),
    firma: String(d.firma ?? ""),
  };
  const invalido = validarEntrega(datos);
  // (validarEntrega también revisa que la firma sea un PNG de verdad; la base lo vuelve a revisar)
  if (invalido) return { ok: false, error: invalido };
  const ids = limpiarIdentificaciones(d.identificaciones, datos.items);
  if (!ids.ok) return { ok: false, error: ids.error };

  // Primero la patente o el chasis (la base no deja entregar sin eso), después la constancia:
  // así la constancia y su PDF ya salen con el dato. Si la constancia falla, lo cargado queda.
  const avisos: string[] = [];
  if (identificar) {
    for (const id of ids.lista) {
      const r = await identificar(id);
      if ("error" in r) return { ok: false, error: r.error };
      if (r.aviso) avisos.push(r.aviso);
    }
  }
  const { data, error } = await rpc(fn, {
    ...args,
    p_items: datos.items,
    p_nombre: datos.nombre,
    p_dni: limpiarDNI(datos.dni),
    p_observaciones: datos.observaciones,
    p_firma: datos.firma,
  });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  const r = data as { numero: number; token: string; estado_viaje: string };
  return { ok: true, numero: Number(r.numero), token: r.token, viajeEntregado: r.estado_viaje === "entregado", avisos };
}
