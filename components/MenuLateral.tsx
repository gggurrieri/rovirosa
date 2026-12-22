"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { CLAVE_MENU } from "@/lib/menu";
import { RUTA_NOVEDAD } from "@/lib/novedades";
import { SECCIONES } from "./BarraInferior";
import { DestelloNuevo, PuntoNuevo, useNovedades } from "./Novedades";

/** Lo de todos los días arriba; el resto, separado. Configuración y Más quedan al final. */
const GRUPOS = [
  { titulo: "Todos los días", rutas: ["/", "/viajes", "/cobros"] },
  { titulo: "Más herramientas", rutas: SECCIONES.map((s) => s.href).filter((h) => !["/", "/viajes", "/cobros"].includes(h)) },
];
const EN_EL_MENU = new Set(SECCIONES.map((s) => s.href));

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
  const novedades = useNovedades();
  // «Más» se marca si adentro hay algo nuevo que en la computadora no tiene lugar en el menú.
  const nuevasAca = (href: string) =>
    novedades.some((f) => (href === "/mas" ? !EN_EL_MENU.has(RUTA_NOVEDAD[f] ?? "") : RUTA_NOVEDAD[f] === href));
  return (
    <aside
      data-menu-lateral
      className="fixed inset-y-0 left-0 z-10 hidden w-60 flex-col bg-primario-fuerte text-sobre-color transition-[width] duration-150 motion-reduce:transition-none lg:flex menu-cerrado:w-16"
    >
      <div className="flex items-start gap-1 px-3 py-4 menu-cerrado:justify-center">
        <p className="min-w-0 flex-1 px-3 py-2 text-lg font-semibold leading-tight menu-cerrado:sr-only">
          {conEtiqueta && <span className="block text-sm font-normal text-primario-suave">Empresa</span>}
          <span className="block truncate">{empresa}</span>
        </p>
        <button
          type="button"
          onClick={alternarMenu}
          aria-expanded={!cerrado}
          aria-controls="menu-secciones"
          aria-label={cerrado ? "Abrir menú" : "Achicar menú"}
          title={cerrado ? "Abrir menú" : "Achicar menú"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-primario-suave hover:bg-sobre-color/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sobre-color"
        >
          {/* Abierto: «« (achicar). Achicado: ☰ (abrir). Lo decide el CSS (menu-cerrado:), así no parpadea al cargar. */}
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6 menu-cerrado:hidden" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
          </svg>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="hidden h-6 w-6 menu-cerrado:block" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>
      {/* Buscar un auto por patente o chasis, o un viaje por su código: a la vista, arriba de las secciones (no es una sección más). */}
      <div className="px-3 pb-4 menu-cerrado:px-2">
        <Link
          href="/buscar"
          aria-current={ruta.startsWith("/buscar") ? "page" : undefined}
          className={`group relative flex h-11 items-center gap-3 rounded-lg border border-sobre-color/30 px-3 text-base font-medium menu-cerrado:justify-center menu-cerrado:px-0 ${
            ruta.startsWith("/buscar") ? "bg-sobre-color/15 text-sobre-color" : "text-primario-suave hover:bg-sobre-color/10"
          }`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4.5 4.5" />
          </svg>
          <span className="min-w-0 flex-1 truncate menu-cerrado:sr-only">Buscar</span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-full z-20 ml-3 hidden whitespace-nowrap rounded-md bg-tinta px-2.5 py-1.5 text-sm font-medium text-sobre-color shadow-lg menu-cerrado:group-hover:block menu-cerrado:group-focus-visible:block"
          >
            Buscar por patente, chasis o código de viaje
          </span>
        </Link>
      </div>
      <nav id="menu-secciones" aria-label="Secciones (computadora)" className="flex flex-col gap-4 pb-4">
        {GRUPOS.map((grupo, i) => {
          const secciones = SECCIONES.filter(
            (s) => grupo.rutas.includes(s.href) && (esDueno || !s.soloDueno) && (!s.funcion || funciones.includes(s.funcion)),
          );
          return (
            <div key={grupo.titulo} className={i > 0 ? "menu-cerrado:border-t menu-cerrado:border-sobre-color/20 menu-cerrado:pt-4" : ""}>
              <p id={`grupo-menu-${i}`} className="px-6 pb-1 text-xs font-semibold tracking-wide text-primario-suave uppercase menu-cerrado:sr-only">
                {grupo.titulo}
              </p>
              <ul aria-labelledby={`grupo-menu-${i}`} className="flex flex-col gap-1 px-3 menu-cerrado:px-2">
                {secciones.map(({ href, texto, icono }) => {
                  const activa = href === "/" ? ruta === "/" : ruta.startsWith(href);
                  const nueva = nuevasAca(href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={activa ? "page" : undefined}
                        className={`group relative flex h-11 items-center gap-3 rounded-lg px-3 text-base font-medium menu-cerrado:justify-center menu-cerrado:px-0 ${
                          activa ? "bg-sobre-color/15 text-sobre-color" : "text-primario-suave hover:bg-sobre-color/10"
                        }`}
                      >
                        <span className="relative shrink-0">
                          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                            <path d={icono} />
                          </svg>
                          {nueva && <PuntoNuevo className="absolute -top-1 -right-1 hidden ring-primario-fuerte menu-cerrado:block" />}
                        </span>
                        {/* Con el menú achicado el nombre sigue ahí para el lector de pantalla */}
                        <span className="min-w-0 flex-1 truncate menu-cerrado:sr-only">{texto}</span>
                        {nueva && <DestelloNuevo className="menu-cerrado:sr-only" />}
                        {/* …y se muestra al lado al pasar el mouse o llegar con el teclado */}
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-full z-20 ml-3 hidden whitespace-nowrap rounded-md bg-tinta px-2.5 py-1.5 text-sm font-medium text-sobre-color shadow-lg menu-cerrado:group-hover:block menu-cerrado:group-focus-visible:block"
                        >
                          {texto}
                          {nueva && " ✨ Nuevo"}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
