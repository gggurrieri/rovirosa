// Qué funcionalidades tiene prendidas la empresa de quien pide (las decide soporte en el backoffice).
import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { type Funcion, esFuncion } from "./funciones";
import { crearClienteServidor } from "./supabase/server";

// cache: una sola consulta por pedido aunque la usen el layout, la página y sus partes.
export const misFunciones = cache(async (): Promise<ReadonlySet<Funcion>> => {
  const { data, error } = await (await crearClienteServidor()).rpc("mis_funciones");
  // Si la consulta falla, no se esconde nada: la base igual no deja guardar lo apagado.
  if (error || !Array.isArray(data)) return new Set<Funcion>(["recordatorios", "gastos", "combustible", "ganancia", "mantenimiento", "constancia", "fotos", "calendario_google", "notificaciones"]);
  return new Set((data as string[]).filter(esFuncion));
});

export async function tieneFuncion(f: Funcion): Promise<boolean> {
  return (await misFunciones()).has(f);
}

/** En una pantalla de una funcionalidad apagada: «no encontrado», como cualquier link que no existe. */
export async function exigirFuncion(f: Funcion): Promise<void> {
  if (!(await tieneFuncion(f))) notFound();
}
