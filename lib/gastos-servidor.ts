// Registrar un gasto (núcleo común del link del chofer y de la app).

import { mensajeDeBase } from "./errores";
import { FOTO_MAXIMA, type TipoGasto } from "./gastos";

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export type DatosGasto = {
  id: string;
  tipo: TipoGasto;
  fecha: string;
  monto_centavos: number;
  litros: number | null;
  km_tablero: number | null;
  detalle: string | null;
  foto: string | null;
  aceptar_duplicado: boolean;
};

export type ResultadoGasto = { ok: true; id: string } | { ok: false; duplicado: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS = new Set(["combustible", "peaje", "viatico", "otro"]);

/** Revisa la forma de lo que llega del navegador (la base valida el resto) y lo manda. */
export async function registrarGasto(rpc: Rpc, fn: string, args: Record<string, unknown>, d: DatosGasto): Promise<ResultadoGasto> {
  if (!UUID.test(String(d?.id))) return { ok: false, error: "No se pudo guardar el gasto. Recargá la página." };
  if (!TIPOS.has(String(d.tipo))) return { ok: false, error: "Elegí qué tipo de gasto es." };
  if (!Number.isSafeInteger(d.monto_centavos) || d.monto_centavos <= 0) return { ok: false, error: "Escribí el monto del gasto." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha))) return { ok: false, error: "Elegí la fecha del gasto." };
  const foto = d.foto === null || d.foto === undefined ? null : String(d.foto);
  if (foto !== null && (!foto.startsWith("data:image/jpeg;base64,") || foto.length > FOTO_MAXIMA + 80_000)) {
    return { ok: false, error: "La foto del ticket no se pudo leer. Sacala de nuevo." };
  }
  const litros = d.litros === null || d.litros === undefined ? null : Number(d.litros);
  const km = d.km_tablero === null || d.km_tablero === undefined ? null : Number(d.km_tablero);
  if ((litros !== null && !Number.isFinite(litros)) || (km !== null && !Number.isSafeInteger(km))) {
    return { ok: false, error: "Revisá los litros y los kilómetros." };
  }
  const { data, error } = await rpc(fn, {
    ...args,
    p_id: d.id,
    p_tipo: d.tipo,
    p_fecha: d.fecha,
    p_monto_centavos: d.monto_centavos,
    p_litros: litros,
    p_km: km,
    p_detalle: d.detalle === null ? null : String(d.detalle).slice(0, 200),
    p_foto: foto,
    p_aceptar_duplicado: d.aceptar_duplicado === true,
  });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  const r = data as { id?: string; duplicado?: boolean };
  if (r?.duplicado) return { ok: false, duplicado: true };
  return { ok: true, id: String(r.id) };
}
