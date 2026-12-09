"use client";

import { EVENTO_ABRIR, IconoAsistente } from "./AsistenteFlotante";

/**
 * Barra de Inicio con forma de buscador: abre el asistente. Mientras se ve, el ícono flotante se
 * esconde (data-abre-asistente); al bajar, vuelve.
 */
export function BarraPreguntar() {
  return (
    <button
      type="button"
      data-abre-asistente
      onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR))}
      className="flex min-h-14 w-full items-center gap-3 rounded-full border border-borde bg-superficie py-2 pr-2 pl-4 text-left shadow-tarjeta active:bg-fondo lg:max-w-xl"
    >
      <span className="min-w-0 flex-1 truncate text-base text-tinta-3">Preguntale a TrakRoad…</span>
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tinta text-white">
        <IconoAsistente tamano={22} chispa="var(--color-acento)" />
      </span>
    </button>
  );
}
