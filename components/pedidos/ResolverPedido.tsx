"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { aprobarPedido, deshacerAprobacion, type EstadoResolver, liberarReserva, marcarCargado, rechazarPedido } from "@/app/(app)/pedidos/actions";
import { Aviso, claseBoton, Opciones } from "@/components/ui";
import { AVISO_DESHACER, diaLargo, MOTIVOS_RECHAZO, type MotivoRechazo, SIN_WHATSAPP_CLIENTE, textoLugares } from "@/lib/salidas";
import { BotonEnviar } from "./BotonEnviar";

const INICIO: EstadoResolver = { estado: "inicio" };

/**
 * Los botones de un pedido pendiente: «Aprobar N lugares» (un toque; si la salida cambió de fecha,
 * pide confirmar) y «No puedo», que abre el panel con el motivo y la respuesta por WhatsApp.
 */
export function ResolverPedido({
  pedidoId,
  clienteId,
  lugares,
  puedeAprobar,
  conWhatsApp,
  hoy,
  abrirNoPuedo = false,
  cambioFecha = null,
}: {
  pedidoId: string;
  clienteId: string;
  lugares: number;
  /** Entra y el cliente está activo (si no, solo «No puedo»). */
  puedeAprobar: boolean;
  conWhatsApp: boolean;
  hoy: string;
  abrirNoPuedo?: boolean;
  /** Ya se sabe que la salida cambió de fecha (vino de «Aprobar» en una fila). */
  cambioFecha?: string | null;
}) {
  const [aprobado, aprobar] = useActionState<EstadoResolver, FormData>(aprobarPedido, cambioFecha ? { estado: "cambio_fecha", fecha: cambioFecha } : INICIO);
  const [rechazo, rechazar] = useActionState(rechazarPedido, INICIO);
  const [noPuedo, setNoPuedo] = useState(abrirNoPuedo);
  const [motivo, setMotivo] = useState<MotivoRechazo>("sin_lugar");

  return (
    <div className="flex flex-col gap-3">
      {puedeAprobar && aprobado.estado === "cambio_fecha" ? (
        <form action={aprobar} className="flex flex-col gap-3">
          <input type="hidden" name="pedido_id" value={pedidoId} />
          <input type="hidden" name="confirmar" value="1" />
          <Aviso tono="advertencia">La salida cambió al {diaLargo(aprobado.fecha, hoy)}. ¿Lo aprobás para ese día?</Aviso>
          <BotonEnviar texto={`Sí, aprobar para el ${diaLargo(aprobado.fecha, hoy)}`} enviando="Aprobando…" className={claseBoton({ variante: "exito", tamano: "accion", ancho: true })} />
        </form>
      ) : (
        puedeAprobar && (
          <form action={aprobar}>
            <input type="hidden" name="pedido_id" value={pedidoId} />
            <BotonEnviar texto={`Aprobar ${textoLugares(lugares)}`} enviando="Aprobando…" className={claseBoton({ variante: "exito", tamano: "accion", ancho: true })} />
          </form>
        )
      )}
      {aprobado.estado === "error" && <Aviso tono="error">{aprobado.error}</Aviso>}

      {!noPuedo ? (
        <button type="button" onClick={() => setNoPuedo(true)} className={claseBoton({ variante: "secundario", tamano: "accion", ancho: true })}>
          No puedo
        </button>
      ) : (
        <form action={rechazar} className="flex flex-col gap-3 rounded-tarjeta border border-borde p-4" aria-label="No puedo">
          <input type="hidden" name="pedido_id" value={pedidoId} />
          <Opciones etiqueta="Motivo" nombre="motivo" opciones={MOTIVOS_RECHAZO} valor={motivo} onCambio={(v) => setMotivo(v)} />
          {!conWhatsApp && (
            <p className="text-sm text-tinta-3">
              {SIN_WHATSAPP_CLIENTE}{" "}
              <Link href={`/clientes/${clienteId}#contacto`} className="font-medium text-primario">
                Cargar WhatsApp
              </Link>
            </p>
          )}
          {conWhatsApp && (
            <BotonEnviar
              texto={
                <>
                  <span aria-hidden="true">📲</span>&nbsp;Avisarle por WhatsApp
                </>
              }
              enviando="Abriendo WhatsApp…"
              className={claseBoton({ variante: "exito", tamano: "accion", ancho: true })}
              nombre="avisar"
              valor="1"
            />
          )}
          <BotonEnviar
            texto={conWhatsApp ? "Rechazar sin avisar" : "Rechazar"}
            enviando="Rechazando…"
            className={conWhatsApp ? claseBoton({ variante: "texto", tamano: "normal" }) : claseBoton({ variante: "peligro", tamano: "accion", ancho: true })}
            nombre="avisar"
            valor="0"
          />
          {rechazo.estado === "error" && <Aviso tono="error">{rechazo.error}</Aviso>}
        </form>
      )}
    </div>
  );
}

/**
 * Con la reserva hecha: «Ya lo cargué», «Deshacer» (el pedido vuelve a esperar respuesta, por si se
 * aprobó sin querer) y «Liberar reserva» (queda cancelada con motivo; nada se borra).
 */
export function AccionesReserva({ pedidoId, cargar = true, volver }: { pedidoId: string; cargar?: boolean; volver?: string }) {
  const [cargado, marcar] = useActionState(marcarCargado, INICIO);
  const [deshecho, deshacer] = useActionState(deshacerAprobacion, INICIO);
  const [liberado, liberar] = useActionState(liberarReserva, INICIO);
  const [abierto, setAbierto] = useState<"deshacer" | "liberar" | null>(null);
  return (
    <div className="flex flex-col gap-2">
      {cargar && (
        <form action={marcar}>
          <input type="hidden" name="pedido_id" value={pedidoId} />
          <BotonEnviar texto="Ya lo cargué" className={claseBoton({ variante: "secundario", ancho: true })} />
        </form>
      )}
      {cargado.estado === "error" && <Aviso tono="error">{cargado.error}</Aviso>}
      {abierto === null && (
        <div className="flex flex-wrap gap-x-4">
          <button type="button" onClick={() => setAbierto("deshacer")} className={claseBoton({ variante: "texto" })}>
            Deshacer
          </button>
          <button type="button" onClick={() => setAbierto("liberar")} className={claseBoton({ variante: "texto" })}>
            Liberar reserva
          </button>
        </div>
      )}
      {abierto === "deshacer" && (
        <form action={deshacer} className="flex flex-col gap-2 rounded-tarjeta border border-borde p-3" aria-label="Deshacer la aprobación">
          <input type="hidden" name="pedido_id" value={pedidoId} />
          <Aviso tono="advertencia">{AVISO_DESHACER}</Aviso>
          <div className="flex flex-wrap gap-2">
            <BotonEnviar texto="Sí, deshacer" enviando="Deshaciendo…" className={claseBoton({ variante: "principal" })} />
            <button type="button" onClick={() => setAbierto(null)} className={claseBoton({ variante: "secundario" })}>
              No
            </button>
          </div>
          {deshecho.estado === "error" && <Aviso tono="error">{deshecho.error}</Aviso>}
        </form>
      )}
      {abierto === "liberar" && (
        <form action={liberar} className="flex flex-col gap-2 rounded-tarjeta border border-borde p-3" aria-label="Liberar la reserva">
          <input type="hidden" name="pedido_id" value={pedidoId} />
          {volver && <input type="hidden" name="volver" value={volver} />}
          <label className="flex flex-col gap-1 text-base font-medium text-tinta-2">
            Motivo (opcional)
            <input name="motivo" maxLength={300} placeholder="Ej.: El cliente avisó que no viene" className="min-h-campo rounded-control border border-borde-campo bg-superficie px-3 text-base text-tinta" />
          </label>
          <div className="flex flex-wrap gap-2">
            <BotonEnviar texto="Liberar reserva" enviando="Liberando…" className={claseBoton({ variante: "peligro" })} />
            <button type="button" onClick={() => setAbierto(null)} className={claseBoton({ variante: "secundario" })}>
              No
            </button>
          </div>
          {liberado.estado === "error" && <Aviso tono="error">{liberado.error}</Aviso>}
        </form>
      )}
    </div>
  );
}
