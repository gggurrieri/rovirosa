// Registrar una entrega con firma (núcleo común del link del chofer y de la app).

import type { DatosEntrega, ResultadoEntrega } from "@/components/entrega/FormularioEntrega";
import { limpiarDNI, validarEntrega } from "./constancias";
import { mensajeDeBase } from "./errores";

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function registrarEntrega(rpc: Rpc, fn: string, args: Record<string, unknown>, d: DatosEntrega): Promise<ResultadoEntrega> {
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
  return { ok: true, numero: Number(r.numero), token: r.token, viajeEntregado: r.estado_viaje === "entregado" };
}
