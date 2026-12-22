"use client";

import Link from "next/link";
import { useActionState } from "react";
import { type EstadoSeguimientoAccion, mandarSeguimiento } from "@/app/(app)/clientes/actions-seguimiento";
import { claseBoton } from "@/components/ui";
import { mostrarWhatsApp } from "@/lib/cliente-nuevo";
import { normalizarWhatsApp } from "@/lib/recordatorio";

/**
 * «📍 Mandar seguimiento»: la base da el link del cliente (uno para todos sus viajes) y se abre
 * WhatsApp con el mensaje listo. En la ficha (`whatsapp` definido) muestra a qué número va; sin
 * número, WhatsApp se abre para elegir el contacto.
 */
export function MandarSeguimiento({
  clienteId,
  viajeId,
  whatsapp,
  nombre,
}: {
  clienteId: string;
  /** Desde el viaje: el mensaje nombra los autos de ese cliente en ese viaje. */
  viajeId?: string;
  /** Solo en la ficha: el número cargado (null = sin número). */
  whatsapp?: string | null;
  /** Para el lector de pantalla cuando hay varios botones (detalle del viaje). */
  nombre?: string;
}) {
  const [estado, accion, enviando] = useActionState<EstadoSeguimientoAccion, FormData>(mandarSeguimiento, { error: null });
  const cargado = (whatsapp ?? "").trim();
  const sirve = cargado ? normalizarWhatsApp(cargado) !== null : false;
  return (
    <form action={accion} className="flex w-full flex-col gap-1 lg:w-auto">
      <input type="hidden" name="cliente_id" value={clienteId} />
      <input type="hidden" name="viaje_id" value={viajeId ?? ""} />
      <button type="submit" data-mandar-seguimiento={clienteId} disabled={enviando} className={`${claseBoton({ variante: "secundario" })} w-full lg:w-auto`}>
        {enviando ? (
          "Abriendo WhatsApp…"
        ) : (
          <>
            <span aria-hidden="true">📍</span> Mandar seguimiento
            <span className="sr-only">{nombre ? ` a ${nombre}` : ""} (se abre WhatsApp)</span>
          </>
        )}
      </button>
      {whatsapp !== undefined &&
        (sirve ? (
          <p className="text-sm break-words text-tinta-2">a {mostrarWhatsApp(cargado)}</p>
        ) : (
          <p className="text-sm text-tinta-2">
            {cargado ? "El WhatsApp cargado no parece válido: elegí el contacto en WhatsApp." : "Sin número cargado: elegí el contacto en WhatsApp."}{" "}
            <Link href={`/clientes/${clienteId}#contacto`} className="inline-flex min-h-toque items-center font-medium text-primario underline">
              {cargado ? "Corregir" : "Cargar el número"}
            </Link>
          </p>
        ))}
      {estado.error && (
        <p role="alert" className="text-sm font-medium text-peligro">
          {estado.error}
        </p>
      )}
    </form>
  );
}
