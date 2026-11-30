"use client";

import { useActionState } from "react";
import { Boton, ErrorFormulario, estiloCampo } from "@/components/ui";
import { estadoAnterior, NOMBRE_ESTADO, type EstadoViaje } from "@/lib/viajes";
import { cambiarEstado, type EstadoFormulario } from "../actions";
import { EntregaAuto } from "./EntregaAuto";

const estadoInicial: EstadoFormulario = { error: null };

export type AutoPendiente = { item_id: string; nombre: string };

/**
 * UNA acción principal por estado, grande y arriba (así se usa con una mano en la ruta):
 *   programado / en retiro → "Empezó el viaje" (igual que en Inicio)
 *   en viaje → "Entregar con firma" (cada entrega deja su constancia)
 *   entregado → "Cerrar viaje"
 * Lo demás (en retiro, entregar sin firma) queda en "Otras opciones".
 */
export function AccionesEstado({
  viajeId,
  estado,
  salida,
  hoy,
  entregaParcial,
  pendientes,
}: {
  viajeId: string;
  estado: EstadoViaje;
  salida: string;
  hoy: string;
  /** Con algún auto ya entregado, "sin firma" completa solo los que faltan. */
  entregaParcial: boolean;
  pendientes: AutoPendiente[];
}) {
  const [resultado, accion, enviando] = useActionState(cambiarEstado, estadoInicial);
  const anterior = estadoAnterior(estado);
  const arranca = estado === "programado" || estado === "reprogramado" || estado === "en_retiro";

  const ocultos = (hacia: EstadoViaje) => (
    <>
      <input type="hidden" name="viaje_id" value={viajeId} />
      <input type="hidden" name="desde" value={estado} />
      <input type="hidden" name="hacia" value={hacia} />
    </>
  );

  return (
    <section aria-label="Acción principal" className="flex flex-col gap-3">
      {arranca && (
        <form action={accion}>
          {ocultos("en_viaje")}
          <Boton type="submit" tamano="accion" ancho enviando={enviando}>
            🚚 Empezó el viaje
          </Boton>
        </form>
      )}
      {estado === "en_viaje" && (
        <Boton href={`/viajes/${viajeId}/entregar`} tamano="accion" ancho>
          ✍️ Entregar con firma
        </Boton>
      )}
      {estado === "entregado" && (
        <form action={accion}>
          {ocultos("cerrado")}
          <Boton type="submit" tamano="accion" ancho variante="secundario" enviando={enviando}>
            Cerrar viaje
          </Boton>
        </form>
      )}

      <ErrorFormulario error={resultado.error} />

      {(estado === "programado" || estado === "reprogramado" || estado === "en_viaje") && (
        <details className="rounded-tarjeta bg-superficie px-4 shadow-tarjeta">
          <summary className="flex min-h-toque cursor-pointer items-center text-base font-medium text-tinta-2">Otras opciones</summary>
          <div className="flex flex-col gap-4 pb-4">
            {estado !== "en_viaje" && (
              <form action={accion}>
                {ocultos("en_retiro")}
                <Boton type="submit" variante="secundario" ancho enviando={enviando}>
                  Marcar en retiro (todavía cargando autos)
                </Boton>
              </form>
            )}
            {estado === "en_viaje" && (
              <>
                <p className="text-sm text-tinta-3">
                  Sin firma no queda constancia. Usalo solo si no hay quien firme (por ejemplo, el auto se deja en una playa).
                </p>
                <form action={accion} className="flex flex-col gap-2">
                  {ocultos("entregado")}
                  <label className="flex flex-col gap-1">
                    <span className="text-base font-medium text-tinta-2">
                      {entregaParcial ? "¿Cuándo se entregaron los autos que faltan?" : "¿Cuándo se entregó?"}
                    </span>
                    <input type="date" name="fecha_entrega" defaultValue={hoy < salida ? salida : hoy} min={salida} max={hoy} required className={estiloCampo} />
                  </label>
                  <Boton type="submit" variante="secundario" ancho enviando={enviando}>
                    {pendientes.length > 1 ? "Marcar entregado sin firma (todos)" : "Marcar entregado sin firma"}
                  </Boton>
                </form>
                {pendientes.length > 1 && (
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-medium text-tinta-2">O de a un auto, sin firma:</p>
                    {pendientes.map((a) => (
                      <div key={a.item_id}>
                        <p className="text-sm text-tinta-3">{a.nombre}</p>
                        <EntregaAuto viajeId={viajeId} itemId={a.item_id} nombre={a.nombre} fechaEntrega={null} salida={salida} hoy={hoy} puedeEntregar puedeDeshacer={false} />
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </details>
      )}

      {anterior && (
        <form action={accion}>
          {ocultos(anterior)}
          <Boton type="submit" variante="texto" tamano="compacto" enviando={enviando} className="text-tinta-3 underline">
            Deshacer: volver a {NOMBRE_ESTADO[anterior]}
          </Boton>
        </form>
      )}
    </section>
  );
}
