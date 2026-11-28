// Consulta de la cobranza escalonada. Como en datos.ts, nunca se filtra por empresa: lo hace RLS.

import type { Etapa, FilaCobranza } from "./cobranza";
import { aCentavos, fallo } from "./datos";
import { crearClienteServidor } from "./supabase/server";

type Fila = {
  cliente_id: string;
  nombre: string;
  whatsapp: string | null;
  dias: number;
  etapa: number;
  etapa_hecha: number;
  pendiente: boolean;
  ultimo_en: string | null;
  saldo_ars: unknown;
  saldo_usd: unknown;
};

const COLUMNAS = "cliente_id, nombre, whatsapp, dias, etapa, etapa_hecha, pendiente, ultimo_en, saldo_ars, saldo_usd";

function aFila(f: Fila): FilaCobranza {
  const ars = aCentavos(f.saldo_ars);
  const usd = aCentavos(f.saldo_usd);
  return {
    cliente_id: f.cliente_id,
    nombre: f.nombre,
    whatsapp: f.whatsapp,
    dias: Number(f.dias),
    etapa: Number(f.etapa) as Etapa,
    etapa_hecha: Number(f.etapa_hecha) as Etapa,
    pendiente: f.pendiente === true,
    ultimo_en: f.ultimo_en,
    saldo: { ...(ars ? { ARS: ars } : {}), ...(usd ? { USD: usd } : {}) },
  };
}

/** Clientes que deben autos ya entregados, con su etapa de cobranza. */
export async function obtenerCobranza(): Promise<FilaCobranza[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("v_cobranza").select(COLUMNAS);
  if (error) fallo("la cobranza", error);
  return ((data ?? []) as Fila[]).map(aFila);
}

/** La etapa de un cliente (null si no debe autos entregados). */
export async function obtenerCobranzaCliente(id: string): Promise<FilaCobranza | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("v_cobranza").select(COLUMNAS).eq("cliente_id", id).maybeSingle();
  if (error) fallo("la cobranza del cliente", error);
  return data ? aFila(data as Fila) : null;
}
