"use client";
import { useTransition } from "react";
import { marcarAvisoSalida } from "@/app/(app)/pedidos/actions";

/**
 * Con WhatsApp: abre el aviso del cambio de fecha y lo deja marcado como avisado. Sin WhatsApp (o
 * si se le avisó por otro lado): «Ya lo sabe» lo marca, para que el aviso no quede para siempre.
 */
export function AvisarCambioFecha({ pedidoId, viajeId, href, sinAviso }: { pedidoId: string; viajeId: string; href: string | null; sinAviso: string }) {
  const [marcando, iniciar] = useTransition();
  const marcar = () => iniciar(() => marcarAvisoSalida(pedidoId, viajeId));
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={marcar}
        className="flex min-h-toque items-center rounded-control bg-exito px-4 text-base font-semibold text-sobre-color active:bg-exito-fuerte"
      >
        Avisar por WhatsApp
      </a>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <span className="text-sm text-tinta-3">{sinAviso}</span>
      <button type="button" onClick={marcar} disabled={marcando} className="flex min-h-toque items-center px-2 text-base font-medium text-primario disabled:opacity-60">
        Ya lo sabe
      </button>
    </span>
  );
}
