"use client";

import { useActionState } from "react";
import { Boton, Deslizar, ErrorFormulario, estiloCampo } from "@/components/ui";
import { avisoAlEntregar } from "@/lib/identificacion-auto";
import { estadoAnterior, NOMBRE_ESTADO, type EstadoViaje } from "@/lib/viajes";
import { cambiarEstado, type EstadoFormulario } from "../actions";
import { EntregaAuto } from "./EntregaAuto";

const estadoInicial: EstadoFormulario = { error: null };

/** Un auto sin entregar. sinIdentificar: no tiene patente ni chasis (no se puede entregar todavía). */
export type AutoPendiente = { item_id: string; nombre: string; cliente?: string; vehiculo_id?: string | null; sinIdentificar?: boolean };

/**
 * UNA acción principal por estado, grande y arriba (así se usa con una mano en la ruta):
 *   programado / en retiro → "Empezó el viaje" (igual que en Inicio)
 *   en viaje → "Entregar con firma" (cada entrega deja su constancia)
 *   entregado → "Cerrar viaje"
 * Lo demás (en retiro, entregar sin firma, deshacer) queda en "Otras opciones", para que un toque sin querer no cambie el estado.
 */
export function AccionesEstado({
  viajeId,
  estado,
  salida,
  hoy,
  entregaParcial,
  pendientes,
  conFirma,
}: {
  viajeId: string;
  estado: EstadoViaje;
  salida: string;
  hoy: string;
  /** Con algún auto ya entregado, "sin firma" completa solo los que faltan. */
  entregaParcial: boolean;
  pendientes: AutoPendiente[];
  /** Entrega con firma prendida para la empresa. Si no, entregar queda a mano y abierto. */
  conFirma: boolean;
}) {
  const sinFirma = conFirma ? " sin firma" : "";
  const [resultado, accion, enviando] = useActionState(cambiarEstado, estadoInicial);
  const anterior = estadoAnterior(estado);
  const arranca = estado === "programado" || estado === "reprogramado" || estado === "en_retiro";
  const sinIdentificar = pendientes.filter((a) => a.sinIdentificar);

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
          <Deslizar texto="🚚 Empezó el viaje" enviando={enviando} />
        </form>
      )}
      {estado === "en_viaje" && conFirma && (
        <div className="flex flex-col gap-1">
          <Boton href={`/viajes/${viajeId}/entregar`} tamano="accion" ancho>
            ✍️ Entregar con firma
          </Boton>
          {sinIdentificar.length > 0 && <p className="text-sm text-tinta-3">{avisoAlEntregar(sinIdentificar.length)}</p>}
        </div>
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

      {(estado === "programado" || estado === "reprogramado" || estado === "en_viaje" || anterior) && (
        <details open={!conFirma && estado === "en_viaje"} className="rounded-tarjeta bg-superficie px-4 shadow-tarjeta">
          <summary className="flex min-h-toque cursor-pointer items-center text-base font-medium text-tinta-2">Otras opciones</summary>
          <div className="flex flex-col gap-4 pb-4">
            {estado !== "en_viaje" && (
              <form action={accion}>
                {ocultos("en_retiro")}
                <Deslizar texto="Marcar en retiro (todavía cargando autos)" variante="secundario" enviando={enviando} />
              </form>
            )}
            {estado === "en_viaje" && (
              <>
                {conFirma && (
                <p className="text-sm text-tinta-3">
                  Sin firma no queda constancia. Usalo solo si no hay quien firme (por ejemplo, el auto se deja en una playa).
                </p>
                )}
                <form action={accion} className="flex flex-col gap-2">
                  {ocultos("entregado")}
                  <label className="flex flex-col gap-1">
                    <span className="text-base font-medium text-tinta-2">
                      {entregaParcial ? "¿Cuándo se entregaron los autos que faltan?" : "¿Cuándo se entregó?"}
                    </span>
                    <input type="date" name="fecha_entrega" defaultValue={hoy < salida ? salida : hoy} min={salida} max={hoy} required className={estiloCampo} />
                  </label>
                  {sinIdentificar.length > 0 && (
                    <div className="text-sm font-medium break-words text-advertencia-fuerte">
                      <p>Antes de entregar, cargá patente o chasis de:</p>
                      <ul>
                        {sinIdentificar.map((a) => (
                          <li key={a.item_id}>
                            <a href={`#auto-${a.item_id}`} className="inline-flex min-h-toque items-center underline underline-offset-2">
                              {a.cliente ? `${a.nombre} (${a.cliente})` : a.nombre}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <Deslizar
                    texto={pendientes.length > 1 ? `Marcar entregado${sinFirma} (todos)` : `Marcar entregado${sinFirma}`}
                    variante="secundario"
                    enviando={enviando}
                    disabled={sinIdentificar.length > 0}
                  />
                </form>
                {pendientes.length > 1 && (
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-medium text-tinta-2">O de a un auto{sinFirma && ","}{sinFirma}:</p>
                    {pendientes.map((a) => (
                      <div key={a.item_id}>
                        <p className="text-sm text-tinta-3">{a.nombre}</p>
                        <EntregaAuto
                          viajeId={viajeId}
                          itemId={a.item_id}
                          nombre={a.nombre}
                          fechaEntrega={null}
                          salida={salida}
                          hoy={hoy}
                          puedeEntregar
                          puedeDeshacer={false}
                          sinIdentificar={a.sinIdentificar ? { viajeId, vehiculoId: a.vehiculo_id ?? null } : null}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {anterior && (
              <form action={accion} className="border-t border-borde pt-3">
                {ocultos(anterior)}
                <p className="mb-1 text-sm text-tinta-3">¿Lo marcaste por error?</p>
                <Boton type="submit" variante="secundario" ancho enviando={enviando}>
                  Deshacer: volver a {NOMBRE_ESTADO[anterior]}
                </Boton>
              </form>
            )}
          </div>
        </details>
      )}

    </section>
  );
}
