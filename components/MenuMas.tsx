"use client";

import { useEffect, useRef } from "react";

/**
 * Botón «⋯» con acciones poco frecuentes o delicadas (anular, por ejemplo), para que no queden a
 * un toque sin querer. Es un <details>: anda sin JavaScript; con JavaScript, además se cierra al
 * tocar afuera o con Escape.
 */
export function MenuMas({ etiqueta, children, className = "" }: { etiqueta: string; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const afuera = (e: PointerEvent) => {
      if (menu.open && !menu.contains(e.target as Node)) menu.open = false;
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu.open) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", afuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", afuera);
      document.removeEventListener("keydown", tecla);
    };
  }, []);
  return (
    <details ref={ref} className={`relative ${className}`}>
      <summary
        aria-label={etiqueta}
        title={etiqueta}
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full text-xl leading-none font-bold text-tinta-2 hover:bg-fondo active:bg-fondo [&::-webkit-details-marker]:hidden"
      >
        <span aria-hidden="true">⋯</span>
      </summary>
      {/* Al elegir una opción se cierra: si la opción abre algo en la misma pantalla, el menú no lo tapa. */}
      <div
        onClick={(e) => {
          // Salvo lo marcado con data-queda-abierto (por ejemplo, un botón que puede mostrar un error acá adentro).
          const t = e.target as Element;
          if (ref.current && t.closest("a, button") && !t.closest("[data-queda-abierto]")) ref.current.open = false;
        }}
        className="absolute top-full right-0 z-20 mt-1 min-w-48 rounded-xl border border-borde bg-superficie p-1 shadow-tarjeta"
      >
        {children}
      </div>
    </details>
  );
}
