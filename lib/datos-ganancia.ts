// Ganancia real por viaje: lectura para las pantallas. La base junta los números (RLS filtra por
// empresa; solo dueño y administración) y lib/ganancia.ts hace la cuenta.

import { aCentavos, fallo } from "./datos";
import { calcularGanancia, esModoChofer, type CostoChofer, type ViajeGanancia, type ViajeGananciaBase } from "./ganancia";
import { crearClienteServidor } from "./supabase/server";

export type AjustesGanancia = { chofer: CostoChofer; cotizacionUsd: number | null };

export async function ajustesGanancia(): Promise<AjustesGanancia> {
  const supabase = await crearClienteServidor();
  const [empresa, cotizacion] = await Promise.all([
    supabase.from("empresas").select("costo_chofer_modo, costo_chofer_valor").maybeSingle(),
    supabase.from("cotizaciones").select("valor").eq("moneda", "USD").maybeSingle(),
  ]);
  if (empresa.error) fallo("cómo se paga al chofer", empresa.error);
  if (cotizacion.error) fallo("la cotización del dólar", cotizacion.error);
  const modo = empresa.data?.costo_chofer_modo;
  const valor = Number(cotizacion.data?.valor);
  return {
    chofer: esModoChofer(modo) ? { modo, valor: aCentavos(empresa.data?.costo_chofer_valor ?? 0) } : { modo: "ninguno", valor: 0 },
    cotizacionUsd: Number.isFinite(valor) && valor > 0 ? valor : null,
  };
}

type Fila = Omit<ViajeGananciaBase, "gastos"> & { gastos: Record<string, unknown> };

export async function gananciaDeViajes(
  f: { desde?: string; hasta?: string; viajeId?: string },
  ajustes?: AjustesGanancia,
): Promise<ViajeGanancia[]> {
  const supabase = await crearClienteServidor();
  const [{ data, error }, a] = await Promise.all([
    supabase.rpc("ganancia_viajes", { p_desde: f.desde ?? null, p_hasta: f.hasta ?? null, p_viaje_id: f.viajeId ?? null }),
    ajustes ? Promise.resolve(ajustes) : ajustesGanancia(),
  ]);
  if (error) fallo("la ganancia de los viajes", error);
  return ((data ?? []) as Fila[]).map((v) =>
    calcularGanancia(
      {
        ...v,
        numero: Number(v.numero),
        ingresos_ars: aCentavos(v.ingresos_ars),
        ingresos_usd: aCentavos(v.ingresos_usd),
        gastos: {
          combustible: aCentavos(v.gastos.combustible),
          peaje: aCentavos(v.gastos.peaje),
          viatico: aCentavos(v.gastos.viatico),
          otro: aCentavos(v.gastos.otro),
        },
        gastos_pendientes: Number(v.gastos_pendientes),
        gastos_observados: Number(v.gastos_observados),
        cargas_combustible: Number(v.cargas_combustible),
      },
      a.chofer,
      a.cotizacionUsd,
    ),
  );
}

/** Mantenimientos del período (sin anulados), en pesos. */
export async function mantenimientosDelPeriodo(desde: string, hasta: string): Promise<{ fecha: string; monto: number }[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("mantenimientos")
    .select("fecha, monto_centavos")
    .is("anulado_en", null)
    .gte("fecha", desde)
    .lte("fecha", hasta);
  if (error) fallo("los mantenimientos", error);
  return (data ?? []).map((m) => ({ fecha: m.fecha as string, monto: aCentavos(m.monto_centavos) }));
}
