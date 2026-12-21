"use client";

import { useActionState, useState } from "react";
import { validarFechaEntrega } from "@/lib/entregas";
import { formatearFecha } from "@/lib/formato";
import { deshacerEntrega, entregarAuto, type EstadoFormulario } from "../actions";
import { pedirCargarIdentificacion } from "./IdentificarAuto";

const estadoInicial: EstadoFormulario = { error: null };

/** Auto sin patente ni chasis: el enlace lleva a su tarjeta para cargarlo (sin ficha, a la oficina). */
export type SinIdentificar = { viajeId: string; vehiculoId: string | null };

/**
 * Entregar un auto con su fecha, o deshacer su entrega. Botón grande: lo usa Rodrigo en la ruta.
 * Un auto sin patente ni chasis no se entrega (la base tampoco lo deja): «Entregado» queda
 * deshabilitado y «Cargar ahora» abre el formulario de la tarjeta del auto y lo trae a la vista.
 */
export function EntregaAuto({
  viajeId,
  itemId,
  nombre,
  fechaEntrega,
  salida,
  hoy,
  puedeEntregar,
  puedeDeshacer,
  sinIdentificar = null,
}: {
  viajeId: string;
  itemId: string;
  nombre: string;
  fechaEntrega: string | null;
  salida: string;
  hoy: string;
  puedeEntregar: boolean;
  puedeDeshacer: boolean;
  sinIdentificar?: SinIdentificar | null;
}) {
  const [entrega, entregar, entregando] = useActionState(entregarAuto, estadoInicial);
  const [deshecho, deshacer, deshaciendo] = useActionState(deshacerEntrega, estadoInicial);
  const [fecha, setFecha] = useState(hoy < salida ? salida : hoy);
  const error = entrega.error ?? deshecho.error;

  if (fechaEntrega) {
    return (
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-exito-fuerte">✓ Entregado el {formatearFecha(fechaEntrega)}</p>
        {puedeDeshacer && (
          <form action={deshacer}>
            <input type="hidden" name="viaje_id" value={viajeId} />
            <input type="hidden" name="item_id" value={itemId} />
            <button type="submit" disabled={deshaciendo} className="min-h-11 text-sm font-medium text-tinta-3 underline">
              Deshacer entrega
            </button>
          </form>
        )}
        {error && <p role="alert" className="w-full text-sm text-peligro-fuerte">{error}</p>}
      </div>
    );
  }
  if (!puedeEntregar) return null;

  if (sinIdentificar) {
    // El formulario para cargarlo está en la tarjeta del auto (no se repite acá): se va con un toque.
    return (
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm break-words text-advertencia-fuerte">
          Para entregarlo, cargá la patente o el N.º de chasis.{" "}
          {sinIdentificar.vehiculoId ? (
            <button
              type="button"
              onClick={() => {
                pedirCargarIdentificacion(sinIdentificar.vehiculoId!);
                document.getElementById(`auto-${itemId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              aria-label={`Cargar ahora la patente o el chasis de ${nombre}`}
              className="inline-flex min-h-toque items-center font-medium text-primario underline underline-offset-2"
            >
              Cargar ahora
            </button>
          ) : (
            "Pedile a la oficina que le cargue la ficha."
          )}
        </p>
        <button
          type="button"
          disabled
          aria-label={`Entregado: ${nombre}`}
          className="h-12 shrink-0 rounded-lg px-4 text-base font-semibold disabled:bg-borde disabled:text-tinta-3"
        >
          Entregado
        </button>
      </div>
    );
  }

  const problema = validarFechaEntrega(fecha, salida, hoy);
  return (
    <form action={entregar} className="mt-3 flex flex-col gap-2">
      <input type="hidden" name="viaje_id" value={viajeId} />
      <input type="hidden" name="item_id" value={itemId} />
      <div className="flex items-stretch gap-2">
        <input
          type="date"
          name="fecha"
          aria-label={`Fecha de entrega del ${nombre}`}
          value={fecha}
          min={salida}
          max={hoy}
          onChange={(e) => setFecha(e.target.value)}
          className="h-12 min-w-0 flex-1 rounded-lg border border-borde-campo bg-superficie px-3 text-base"
        />
        <button
          type="submit"
          disabled={entregando || problema !== null}
          aria-label={`Entregado: ${nombre}`}
          className="h-12 shrink-0 rounded-lg bg-exito px-4 text-base font-semibold text-sobre-color active:bg-exito-fuerte disabled:bg-borde disabled:text-tinta-3"
        >
          {entregando ? "…" : "Entregado"}
        </button>
      </div>
      {(problema || error) && <p role="alert" className="text-sm text-peligro-fuerte">{problema ?? error}</p>}
    </form>
  );
}
