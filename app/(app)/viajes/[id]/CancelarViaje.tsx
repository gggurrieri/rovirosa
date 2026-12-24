"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { type Anticipo, MOTIVOS_CANCELACION, type TipoCancelacion, textoAnticipo, validarCancelacion } from "@/lib/entregas";
import type { Moneda } from "@/lib/formato";
import type { EstadoViaje } from "@/lib/viajes";
import { cancelarViaje, type EstadoFormulario } from "../actions";

const estadoInicial: EstadoFormulario = { error: null };

/** Un pedido de lugar que se cae con el viaje, con su aviso por WhatsApp listo (null si no tiene número). */
export type PedidoQueSeCae = { id: string; cliente: string; detalle: string; avisar: string | null; sinAviso: string };

/**
 * Cancelar un viaje que todavía no salió. Si ya tiene pagos, se elige qué pasa con
 * lo cobrado: queda como seña (cobrado) o a favor del cliente para otro viaje. El motivo se elige
 * con un toque (para contar después por qué se caen viajes); «Otro» pide escribirlo.
 * Se abre desde el menú ⋯ del viaje (?cancelar=1); «No» vuelve al viaje sin tocar nada.
 * Si hay pedidos de lugar (próximas salidas), los lista: se cancelan con el viaje y conviene avisarles.
 */
export function CancelarViaje({
  viajeId,
  estado,
  cobrado,
  clientes,
  pedidos = [],
  pedidosSinLeer = false,
}: {
  viajeId: string;
  estado: EstadoViaje;
  cobrado: Partial<Record<Moneda, number>>;
  clientes: string;
  pedidos?: PedidoQueSeCae[];
  /** No se pudieron leer los pedidos de lugar: se avisa en vez de mostrar la lista vacía. */
  pedidosSinLeer?: boolean;
}) {
  const [resultado, accion, enviando] = useActionState(cancelarViaje, estadoInicial);
  const [anticipo, setAnticipo] = useState<Anticipo | null>(null);
  const [tipo, setTipo] = useState<TipoCancelacion | null>(null);
  const [motivo, setMotivo] = useState("");
  const tienePagos = Object.keys(cobrado).length > 0;
  const error = validarCancelacion({ tienePagos, anticipo, tipo, motivo });
  const esOtro = tipo === "otro";

  return (
    <form id="cancelar" action={accion} className="flex flex-col gap-3 rounded-xl bg-peligro-suave p-4">
      <input type="hidden" name="viaje_id" value={viajeId} />
      <input type="hidden" name="desde" value={estado} />
      <input type="hidden" name="anticipo" value={anticipo ?? ""} />
      <input type="hidden" name="tipo" value={tipo ?? ""} />
      <p className="text-base font-semibold text-peligro-tinta">¿Cancelar el viaje?</p>
      <p className="text-base text-peligro-tinta">Sus autos dejan de figurar en lo que te deben. No se puede deshacer.</p>

      {pedidos.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-peligro-chip bg-superficie px-3 py-3" data-prueba="pedidos-que-se-caen">
          <p className="text-base font-medium text-peligro-tinta">
            {pedidos.length === 1 ? "También se cancela 1 pedido de lugar:" : `También se cancelan ${pedidos.length} pedidos de lugar:`}
          </p>
          <ul className="flex flex-col gap-2">
            {pedidos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="min-w-0 flex-1 basis-40 break-words">
                  <span className="text-base font-semibold">{p.cliente}</span> <span className="text-sm text-tinta-2">· {p.detalle}</span>
                </span>
                {p.avisar ? (
                  <a href={p.avisar} target="_blank" rel="noopener noreferrer" className="flex min-h-toque items-center px-2 text-base font-medium text-primario">
                    Avisar por WhatsApp
                  </a>
                ) : (
                  <span className="text-sm text-tinta-3">{p.sinAviso}</span>
                )}
              </li>
            ))}
          </ul>
          <p className="text-sm text-tinta-3">{pedidos.length === 1 ? "En su link va a ver «Salida cancelada»." : "En su link van a ver «Salida cancelada»."}</p>
        </div>
      )}
      {pedidosSinLeer && (
        <p className="rounded-xl bg-superficie px-3 py-3 text-sm text-peligro-tinta" data-prueba="pedidos-sin-leer">
          No pudimos leer los pedidos de lugar de este viaje. Si había, se cancelan igual: revisalos en Pedidos.
        </p>
      )}

      {tienePagos && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-base font-medium text-peligro-tinta">Ya se cobró parte del viaje. ¿Qué pasa con esa plata?</legend>
          {(["sena", "a_favor"] as const).map((opcion) => (
            <label
              key={opcion}
              className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-peligro-chip bg-superficie px-3 py-3 has-[:checked]:border-primario has-[:checked]:bg-primario-suave"
            >
              <input type="radio" name="opcion" checked={anticipo === opcion} onChange={() => setAnticipo(opcion)} className="mt-1 h-5 w-5 accent-primario" />
              <span className="flex flex-col">
                <span className="text-base font-semibold">{opcion === "sena" ? "Queda como seña" : "Queda a favor del cliente"}</span>
                <span className="text-sm text-tinta-3">{textoAnticipo(opcion, cobrado, clientes)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-base font-medium text-peligro-tinta">¿Por qué se cancela?</legend>
        <div className="grid gap-2 lg:grid-cols-2">
          {MOTIVOS_CANCELACION.map((m) => (
            <label
              key={m.tipo}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-peligro-chip bg-superficie px-3 has-[:checked]:border-primario has-[:checked]:bg-primario-suave"
            >
              <input type="radio" name="opcion_motivo" checked={tipo === m.tipo} onChange={() => setTipo(m.tipo)} className="h-5 w-5 shrink-0 accent-primario" />
              <span className="text-base font-medium">{m.nombre}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {tipo && (
        <label className="flex flex-col gap-1">
          <span className="text-sm text-peligro-tinta">{esOtro ? "Contá el motivo (obligatorio)" : "Detalle (opcional)"}</span>
          <input
            name="motivo"
            value={motivo}
            maxLength={300}
            required={esOtro}
            autoFocus={esOtro}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder={esOtro ? "Ej.: se rompió el carro" : "Ej.: pidió un 20 % menos"}
            aria-describedby="ayuda-motivo"
            className="h-12 rounded-lg border border-peligro-chip bg-superficie px-3 text-base"
          />
          <span id="ayuda-motivo" className="text-sm text-peligro-tinta">
            No pongas DNI, teléfonos ni otros datos de personas.
          </span>
        </label>
      )}

      {resultado.error && (
        <p role="alert" className="rounded-xl bg-superficie px-4 py-3 text-base text-peligro-fuerte">
          {resultado.error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Link
          href={`/viajes/${viajeId}`}
          replace
          scroll={false}
          className="flex h-12 items-center justify-center rounded-xl border border-borde-campo bg-superficie text-base font-medium"
        >
          No
        </Link>
        <button type="submit" disabled={enviando || error !== null} className="h-12 rounded-xl bg-peligro text-base font-semibold text-sobre-color disabled:opacity-60">
          {enviando ? "Cancelando…" : "Sí, cancelar"}
        </button>
      </div>
    </form>
  );
}
