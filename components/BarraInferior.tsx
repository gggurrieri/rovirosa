"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PuntoNuevo, useNovedades } from "./Novedades";

/** Campos que abren el teclado (no casillas ni botones). */
function abreTeclado(el: Element | null) {
  if (!el) return false;
  // Safari deja el foco en un campo que se escondió: ese no tiene el teclado abierto.
  if (el instanceof HTMLElement && el.getClientRects().length === 0) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  return el instanceof HTMLInputElement && !["checkbox", "radio", "file", "button", "submit", "reset", "range", "color"].includes(el.type);
}

/**
 * true mientras se escribe en un campo. En iPhone, con el teclado abierto, Safari deja la barra
 * fija flotando sobre el formulario y tapa "Guardar": se oculta. Al dejar de escribir vuelve con
 * una demora, así el toque que sacó el foco (por ejemplo en "Guardar") no cae sobre la barra.
 */
export function useEscribiendo() {
  const [escribiendo, setEscribiendo] = useState(false);
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const entra = (e: FocusEvent) => {
      if (!abreTeclado(e.target as Element)) return;
      clearTimeout(espera);
      setEscribiendo(true);
    };
    const sale = () => {
      clearTimeout(espera);
      espera = setTimeout(() => setEscribiendo(abreTeclado(document.activeElement)), 400);
    };
    // Safari no siempre avisa que se dejó de escribir (un campo que se escondió con el foco
    // adentro no dispara "focusout"). Al cerrarse el teclado cambia el área visible, y al tocar la
    // pantalla: se vuelve a revisar, así la barra no queda escondida para siempre.
    const vv = window.visualViewport;
    document.addEventListener("focusin", entra);
    document.addEventListener("focusout", sale);
    document.addEventListener("pointerdown", sale);
    vv?.addEventListener("resize", sale);
    return () => {
      clearTimeout(espera);
      document.removeEventListener("focusin", entra);
      document.removeEventListener("focusout", sale);
      document.removeEventListener("pointerdown", sale);
      vv?.removeEventListener("resize", sale);
    };
  }, []);
  return escribiendo;
}

/** funcion: la sección se esconde si la empresa la tiene apagada (backoffice). */
type Seccion = { href: string; texto: string; icono: string; soloComputadora?: boolean; soloDueno?: boolean; funcion?: string };

export const SECCIONES: Seccion[] = [
  { href: "/", texto: "Inicio", icono: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5" },
  { href: "/viajes", texto: "Viajes", icono: "M2 15V7h11v8M13 10h4l3 3v2M2 15h18M6 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm11 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" },
  { href: "/cobros", texto: "Cobros", icono: "M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 10v4m12-4v4" },
  { href: "/gastos", texto: "Gastos", icono: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3", soloComputadora: true, funcion: "gastos" },
  { href: "/calendario", texto: "Calendario", icono: "M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3 8h2m4 0h2m-8 4h2", soloComputadora: true },
  { href: "/pedidos", texto: "Pedidos de lugar", icono: "M4 13 6.5 5h11L20 13v6H4v-6Zm0 0h5l1 2h4l1-2h5M12 7v4m-2-2h4", soloComputadora: true, funcion: "proximas_salidas" },
  { href: "/mantenimiento", texto: "Mantenimiento", icono: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5Z", soloComputadora: true, funcion: "mantenimiento" },
  { href: "/clientes", texto: "Clientes", icono: "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm13 9v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8", soloComputadora: true },
  { href: "/metricas", texto: "Métricas", icono: "M4 20V10m6 10V4m6 16v-7m4 7H2" },
  { href: "/configuracion", texto: "Configuración", icono: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1.1Z", soloComputadora: true, soloDueno: true },
  { href: "/mas", texto: "Más", icono: "M5 12h.01M12 12h.01M19 12h.01" },
];

export function BarraInferior() {
  const ruta = usePathname();
  const escribiendo = useEscribiendo();
  // En el celular todas las secciones con novedad (Gastos, Mantenimiento, Avisos…) están dentro de «Más».
  const hayNuevo = useNovedades().length > 0;

  return (
    <nav
      aria-label="Secciones"
      data-barra-inferior
      className={`fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden ${escribiendo ? "hidden" : ""}`}
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {SECCIONES.filter((s) => !s.soloComputadora).map(({ href, texto, icono }) => {
          const activa = href === "/" ? ruta === "/" : ruta.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={activa ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-sm font-medium ${
                  activa ? "text-sky-700" : "text-slate-600"
                }`}
              >
                <span className="relative">
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="h-6 w-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={activa ? 2.2 : 1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={icono} />
                  </svg>
                  {href === "/mas" && hayNuevo && <PuntoNuevo className="absolute -top-0.5 -right-1 ring-white" />}
                </span>
                {texto}
                {href === "/mas" && hayNuevo && <span className="sr-only"> (hay algo nuevo)</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
