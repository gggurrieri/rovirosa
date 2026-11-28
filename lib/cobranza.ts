// Cobranza escalonada: qué toca hacer con cada cliente que debe autos ya entregados.
// La etapa la calcula la base (v_cobranza); acá se ordena, se nombra y se validan los plazos.

import type { Montos } from "./tablero";

export type Etapa = 0 | 1 | 2 | 3;

export type FilaCobranza = {
  cliente_id: string;
  nombre: string;
  whatsapp: string | null;
  dias: number;
  etapa: Etapa;
  etapa_hecha: Etapa;
  pendiente: boolean;
  ultimo_en: string | null;
  saldo: Montos;
};

export type Plazos = { dias1: number; dias2: number; dias3: number };
export const PLAZOS_POR_DEFECTO: Plazos = { dias1: 7, dias2: 15, dias3: 30 };

/** Lo que toca ahora, para la etiqueta de la lista. */
export function nombreEtapa(etapa: Etapa): string {
  return ["Al día", "1.er recordatorio", "2.º recordatorio", "Para que llames vos"][etapa];
}

/** Lo último que se hizo, para la ficha del cliente. */
export function textoHecho(etapa: Etapa): string | null {
  return [null, "Se mandó el 1.er recordatorio", "Se mandó el 2.º recordatorio", "Ya lo llamaste"][etapa];
}

const pesos = (m: Montos) => m.ARS ?? 0;
const dolares = (m: Montos) => m.USD ?? 0;

/**
 * Separa lo pendiente: recordatorios por WhatsApp (etapa 1 o 2) y llamadas del dueño (etapa 3).
 * Primero lo más atrasado y, a igual atraso, lo que más plata debe (pesos, después dólares).
 */
export function agruparPendientes(filas: FilaCobranza[]): { recordar: FilaCobranza[]; llamar: FilaCobranza[] } {
  const orden = (a: FilaCobranza, b: FilaCobranza) =>
    b.etapa - a.etapa || pesos(b.saldo) - pesos(a.saldo) || dolares(b.saldo) - dolares(a.saldo) || b.dias - a.dias;
  const pendientes = filas.filter((f) => f.pendiente).sort(orden);
  return {
    recordar: pendientes.filter((f) => f.etapa === 1 || f.etapa === 2),
    llamar: pendientes.filter((f) => f.etapa === 3),
  };
}

/** Plazos válidos: enteros, de menor a mayor, el primero desde 0 y el último hasta 365. */
export function validarPlazos(p: Plazos): string | null {
  const todos = [p.dias1, p.dias2, p.dias3];
  if (todos.some((n) => !Number.isInteger(n))) return "Los plazos van en días enteros.";
  if (p.dias1 < 0 || p.dias3 > 365) return "Los plazos van de 0 a 365 días.";
  if (!(p.dias1 < p.dias2 && p.dias2 < p.dias3)) return "Los plazos tienen que ir de menor a mayor (por ejemplo 7, 15 y 30 días).";
  return null;
}

/** Link para llamar desde el celular (el número ya viene normalizado para WhatsApp). */
export const linkLlamada = (whatsapp: string | null) => (whatsapp ? `tel:+${whatsapp.replace(/\D/g, "")}` : null);
