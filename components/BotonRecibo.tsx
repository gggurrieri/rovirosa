"use client";

import Link from "next/link";
import { useActionState } from "react";
import { type EstadoRecibo, mandarRecibo } from "@/app/(app)/cobros/actions";
import { BotonPDF } from "@/components/entrega/BotonPDF";

/**
 * Recibo de un pago: mandarlo por WhatsApp (un toque) o bajar el PDF. `grande` es la versión de la
 * confirmación del pago; la compacta va en cada pago de la lista.
 */
export function BotonRecibo({ pagoId, grande = false }: { pagoId: string; grande?: boolean }) {
  const [estado, accion, enviando] = useActionState<EstadoRecibo, FormData>(mandarRecibo, { error: null });
  const pdf = (
    <BotonPDF
      url={`/cobros/pagos/${pagoId}/recibo`}
      numero={0}
      archivo="recibo.pdf"
      titulo="Recibo de pago"
      variante={grande ? "secundario" : "texto"}
      tamano={grande ? "normal" : "compacto"}
      ancho={grande}
    >
      {grande ? "Ver recibo (PDF)" : "Ver recibo"}
    </BotonPDF>
  );

  return (
    <div className={grande ? "flex flex-col gap-2" : "flex flex-wrap items-center gap-x-4"}>
      <form action={accion}>
        <input type="hidden" name="pago_id" value={pagoId} />
        <button
          type="submit"
          disabled={enviando}
          className={
            grande
              ? "flex h-14 w-full items-center justify-center rounded-xl bg-emerald-700 text-lg font-semibold text-white active:bg-emerald-800 disabled:opacity-60"
              : "inline-flex min-h-toque items-center text-sm font-medium text-emerald-800 disabled:opacity-60"
          }
        >
          {enviando ? "Abriendo WhatsApp…" : "Mandar recibo por WhatsApp"}
        </button>
      </form>
      {pdf}
      {estado.error && (
        <p role="alert" className="w-full text-sm text-peligro">
          {estado.error}{" "}
          {estado.clienteId && (
            <Link href={`/clientes/${estado.clienteId}#contacto`} className="font-medium underline">
              Cargar el WhatsApp
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
