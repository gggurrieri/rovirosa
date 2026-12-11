"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { CLAVE_MENU } from "@/lib/menu";
import { SECCIONES } from "./BarraInferior";

// El estado está en <html data-menu="cerrado"> (lo pone lib/menu.ts antes de pintar). React solo lo lee.
function suscribirMenu(avisar: () => void) {
  const observador = new MutationObserver(avisar);
  observador.observe(document.documentElement, { attributes: true, attributeFilter: ["data-menu"] });
  return () => observador.disconnect();
}
const menuCerrado = () => document.documentElement.dataset.menu === "cerrado";

function alternarMenu() {
  const cerrar = !menuCerrado();
  if (cerrar) document.documentElement.dataset.menu = "cerrado";
  else delete document.documentElement.dataset.menu;
  try {
    localStorage.setItem(CLAVE_MENU, cerrar ? "cerrado" : "abierto");
  } catch {
    // Sin almacenamiento (ventana privada): vale para esta visita.
  }
}

/** Menú de la computadora (1024 px o más). En el celular se usa la barra inferior. */
/** Se achica a una barra de íconos con ☰; al pasar el mouse (o con el teclado) cada ícono dice su nombre. */
/** La configuración es del dueño: al administrativo no se le muestra. */
/** Las secciones de funcionalidades apagadas para la empresa no aparecen. */
export function MenuLateral({
  empresa,
  conEtiqueta = false,
  esDueno = false,
  funciones,
}: {
  empresa: string;
  conEtiqueta?: boolean;
  esDueno?: boolean;
  funciones: readonly string[];
}) {
  const ruta = usePathname();
  const cerrado = useSyncExternalStore(suscribirMenu, menuCerrado, () => false);
  return (
    <aside
      data-menu-lateral
      className="fixed inset-y-0 left-0 z-10 hidden w-60 flex-col bg-sky-800 text-white transition-[width] duration-150 motion-reduce:transition-none lg:flex menu-cerrado:w-16"
    >
      <div className="flex items-start gap-1 px-3 py-4 menu-cerrado:justify-center">
        <p className="min-w-0 flex-1 px-3 py-2 text-lg font-semibold leading-tight menu-cerrado:sr-only">
          {conEtiqueta && <span className="block text-sm font-normal text-sky-100">Empresa</span>}
          <span className="block truncate">{empresa}</span>
        </p>
        <button
          type="button"
          onClick={alternarMenu}
          aria-expanded={!cerrado}
          aria-controls="menu-secciones"
          aria-label={cerrado ? "Abrir menú" : "Achicar menú"}
          title={cerrado ? "Abrir menú" : "Achicar menú"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sky-100 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>
      <nav id="menu-secciones" aria-label="Secciones (computadora)">
        <ul className="flex flex-col gap-1 px-3 menu-cerrado:px-2">
          {SECCIONES.filter((s) => (esDueno || !s.soloDueno) && (!s.funcion || funciones.includes(s.funcion))).map(({ href, texto, icono }) => {
            const activa = href === "/" ? ruta === "/" : ruta.startsWith(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={activa ? "page" : undefined}
                  className={`group relative flex h-11 items-center gap-3 rounded-lg px-3 text-base font-medium menu-cerrado:justify-center menu-cerrado:px-0 ${
                    activa ? "bg-white/15 text-white" : "text-sky-100 hover:bg-white/10"
                  }`}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    <path d={icono} />
                  </svg>
                  {/* Con el menú achicado el nombre sigue ahí para el lector de pantalla */}
                  <span className="menu-cerrado:sr-only">{texto}</span>
                  {/* …y se muestra al lado al pasar el mouse o llegar con el teclado */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-full z-20 ml-3 hidden whitespace-nowrap rounded-md bg-tinta px-2.5 py-1.5 text-sm font-medium text-white shadow-lg menu-cerrado:group-hover:block menu-cerrado:group-focus-visible:block"
                  >
                    {texto}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
