import Link from "next/link";
import { BotonRecibo } from "@/components/BotonRecibo";
import { MenuMas } from "@/components/MenuMas";
import type { Pago } from "@/lib/datos-cobros";
import { formatearFecha, formatearPlata } from "@/lib/formato";
import { aplicadoA, NOMBRE_MEDIO } from "@/lib/pagos-grilla";

const OPCION = "flex min-h-toque items-center rounded-lg px-3 text-base font-medium hover:bg-fondo";

/**
 * Un pago en una fila compacta: fecha · cliente · monto, a qué se aplicó y una sola acción a la
 * vista (mandar el recibo). Lo poco frecuente (ver recibo, comprobante, anular) va en el ⋯.
 * Si falta el comprobante, la etiqueta «Sin comprobante» lleva directo a agregarlo.
 */
export function FilaPago({ pago }: { pago: Pago }) {
  const anulado = pago.anulado_en !== null;
  // Anulado, el pago ya no cubre ningún viaje: no se lista a cuál se había aplicado.
  const destino = anulado ? "" : aplicadoA(pago);
  return (
    <li className={`rounded-2xl bg-white px-4 py-3 shadow-sm ${anulado ? "opacity-70" : ""}`} data-pago={pago.id}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-base" title={pago.cliente_nombre}>
          <span className="text-sm text-slate-600 tabular-nums">{formatearFecha(pago.fecha)}</span>{" "}
          <span className="font-semibold">{pago.cliente_nombre}</span>
        </p>
        <p className={`shrink-0 text-lg font-bold tabular-nums ${anulado ? "text-slate-600 line-through" : ""}`}>
          {formatearPlata(pago.monto_centavos, pago.moneda)}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="text-sm text-slate-600">
          {NOMBRE_MEDIO[pago.medio] ?? pago.medio}
          {destino && ` · ${destino}`}
        </p>
        {!anulado && !pago.comprobante_path && (
          <Link
            href={`/cobros/pagos/${pago.id}/adjuntar`}
            className="inline-flex min-h-toque items-center"
            aria-label={`Sin comprobante: agregar el comprobante del pago de ${pago.cliente_nombre}`}
          >
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">📎 Sin comprobante</span>
          </Link>
        )}
      </div>

      {anulado ? (
        <p className="mt-1 text-sm font-medium text-red-700">Anulado: {pago.anulado_motivo}</p>
      ) : (
        <div className="flex items-center justify-between gap-x-4">
          <BotonRecibo pagoId={pago.id} soloMandar />
          <MenuPago pago={pago} className="ml-auto" />
        </div>
      )}
    </li>
  );
}

/**
 * El ⋯ de un pago: ver el recibo, el comprobante y anular. En la grilla de la computadora suma
 * «Mandar recibo», que en la fila del celular ya está a la vista.
 */
export function MenuPago({ pago, conMandar = false, className = "" }: { pago: Pago; conMandar?: boolean; className?: string }) {
  return (
    <MenuMas etiqueta={`Más opciones del pago de ${pago.cliente_nombre}`} className={className}>
      {conMandar && (
        <div className="px-3" data-queda-abierto>
          <BotonRecibo pagoId={pago.id} soloMandar />
        </div>
      )}
      {/* Sin prefetch: abrir el recibo le pone número, y no hay que gastar números que nadie miró. */}
      <Link href={`/cobros/pagos/${pago.id}/ver`} prefetch={false} className={`${OPCION} text-tinta`}>
        Ver recibo
      </Link>
      {pago.comprobante_path ? (
        <a href={`/cobros/pagos/${pago.id}/comprobante`} target="_blank" rel="noopener" className={`${OPCION} text-tinta`}>
          📎 Ver comprobante
        </a>
      ) : (
        <Link href={`/cobros/pagos/${pago.id}/adjuntar`} className={`${OPCION} text-tinta`}>
          📎 Agregar comprobante
        </Link>
      )}
      <Link href={`/cobros/pagos/${pago.id}/anular`} className={`${OPCION} text-peligro hover:bg-peligro-suave`}>
        Anular pago…
      </Link>
    </MenuMas>
  );
}
