"use client";

import Link from "next/link";
import { useActionState } from "react";
import { type EstadoRecibo, mandarRecibo } from "@/app/(app)/cobros/actions";
import { BotonPDF } from "@/components/entrega/BotonPDF";
import { claseBoton } from "@/components/ui/Boton";

/**
 * Recibo de un pago: mandarlo por WhatsApp (un toque) o verlo. «Ver recibo» abre la pantalla del
 * recibo dentro de la app (con «Volver»); el PDF se comparte desde ahí, solo si hace falta.
 * `grande` es la versión de la confirmación del pago; la compacta va en cada pago de la lista.
 * `enPantallaRecibo`: ya estamos viendo el recibo, así que el segundo botón comparte el PDF.
 * `soloMandar`: en las filas de pagos «Ver recibo» va dentro del menú ⋯ (una sola acción visible).
 */
export function BotonRecibo({
  pagoId,
  grande = false,
  enPantallaRecibo = false,
  soloMandar = false,
}: {
  pagoId: string;
  grande?: boolean;
  enPantallaRecibo?: boolean;
  soloMandar?: boolean;
}) {
  const [estado, accion, enviando] = useActionState<EstadoRecibo, FormData>(mandarRecibo, { error: null });
  const pdf = enPantallaRecibo ? (
    <BotonPDF url={`/cobros/pagos/${pagoId}/recibo`} numero={0} archivo="recibo.pdf" titulo="Recibo de pago" variante="secundario" tamano="accion" ancho>
      📄 Compartir o guardar el PDF
    </BotonPDF>
  ) : (
    // Sin prefetch: abrir la pantalla emite el número del recibo y no hay que gastar números que nadie miró.
    <Link
      href={`/cobros/pagos/${pagoId}/ver`}
      prefetch={false}
      className={claseBoton({ variante: grande ? "secundario" : "texto", tamano: grande ? "normal" : "compacto", ancho: grande })}
    >
      Ver recibo
    </Link>
  );

  return (
    <div className={grande || enPantallaRecibo ? "flex flex-col gap-2" : "flex flex-wrap items-center gap-x-4"}>
      <form action={accion}>
        <input type="hidden" name="pago_id" value={pagoId} />
        <button
          type="submit"
          disabled={enviando}
          className={
            grande || enPantallaRecibo
              ? "flex h-14 w-full items-center justify-center rounded-xl bg-emerald-700 text-lg font-semibold text-white active:bg-emerald-800 disabled:opacity-60"
              : "inline-flex min-h-toque items-center text-sm font-medium text-emerald-800 disabled:opacity-60"
          }
        >
          {enviando ? "Abriendo WhatsApp…" : "Mandar recibo por WhatsApp"}
        </button>
      </form>
      {!soloMandar && pdf}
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
