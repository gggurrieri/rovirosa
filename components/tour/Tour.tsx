"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ANCHO_COMPUTADORA, claveTour, type IdTour, type PasoTour, textoPaso, TOURS, ubicarTarjeta } from "@/lib/tour";

/** Si la empresa tiene el tour prendido (funcionalidad «tour» del backoffice). Lo pone el layout. */
const TourActivo = createContext(false);

export function ProveedorTour({ activo, children }: { activo: boolean; children: React.ReactNode }) {
  return <TourActivo.Provider value={activo}>{children}</TourActivo.Provider>;
}

const esComputadora = () => window.matchMedia(`(min-width: ${ANCHO_COMPUTADORA}px)`).matches;

function visible(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}
/** Lo primero visible que coincide (en la compu y en el celular hay versiones distintas de algunas partes). */
const buscar = (selector: string) => [...document.querySelectorAll(selector)].find(visible) ?? null;

type Paso = { paso: PasoTour; el: Element; texto: string };

/**
 * El «?» de la pantalla y su tour. Arranca solo la primera vez en este dispositivo (salvo `auto={false}`:
 * formularios); con «?» se repite. Listo, Saltar o Esc lo dan por visto; si se cambia de pantalla a
 * la mitad, queda sin ver y vuelve a aparecer la próxima vez. Con la empresa sin tour, no muestra nada.
 */
export function Tour({ id, auto = true }: { id: IdTour; auto?: boolean }) {
  const activo = useContext(TourActivo);
  const [pasos, setPasos] = useState<Paso[] | null>(null);
  const [i, setI] = useState(0);
  const ayuda = useRef<HTMLButtonElement>(null);

  const empezar = useCallback(() => {
    const lista: Paso[] = [];
    for (const paso of TOURS[id] as PasoTour[]) {
      const el = buscar(paso.selector);
      if (el) lista.push({ paso, el, texto: textoPaso(paso, Boolean(paso.extra && buscar(paso.extra.selector))) });
    }
    if (lista.length === 0) return;
    setI(0);
    setPasos(lista);
  }, [id]);

  const cerrar = useCallback(
    (visto: boolean) => {
      if (visto) {
        try {
          localStorage.setItem(claveTour(id, esComputadora()), new Date().toISOString());
        } catch {
          // Sin almacenamiento: se cierra igual (y no arranca solo, ver abajo)
        }
      }
      setPasos(null);
      if (ayuda.current && visible(ayuda.current)) ayuda.current.focus();
    },
    [id],
  );

  // La primera vez en este dispositivo arranca solo, cuando la pantalla ya se acomodó.
  useEffect(() => {
    if (!activo || !auto) return;
    let visto: string | null;
    try {
      visto = localStorage.getItem(claveTour(id, esComputadora()));
    } catch {
      return; // sin almacenamiento aparecería en cada visita: solo con «?»
    }
    if (visto) return;
    const t = setTimeout(() => {
      if (document.documentElement.dataset.bloqueado === "1") return;
      if (buscar("#panel-asistente") || buscar("[role='dialog'][aria-modal='true']")) return; // no se encima con otra ventana
      empezar();
    }, 700);
    return () => clearTimeout(t);
  }, [activo, auto, id, empezar]);

  // Si la app se bloquea por inactividad, el tour se corta (sin darlo por visto).
  useEffect(() => {
    if (!pasos) return;
    const obs = new MutationObserver(() => {
      if (document.documentElement.dataset.bloqueado === "1") setPasos(null);
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-bloqueado"] });
    return () => obs.disconnect();
  }, [pasos]);

  if (!activo) return null;
  return (
    <>
      <button
        ref={ayuda}
        type="button"
        data-tour-ayuda
        onClick={empezar}
        aria-label="Cómo funciona esta pantalla"
        title="Cómo funciona esta pantalla"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-borde-campo bg-superficie text-lg font-bold text-primario hover:bg-fondo active:bg-fondo"
      >
        ?
      </button>
      {pasos && pasos[i] && (
        <Globo
          key={i}
          paso={pasos[i]}
          numero={i + 1}
          total={pasos.length}
          anterior={i > 0 ? () => setI(i - 1) : null}
          siguiente={i < pasos.length - 1 ? () => setI(i + 1) : null}
          cerrar={cerrar}
        />
      )}
    </>
  );
}

type Caja = { top: number; bottom: number; left: number; width: number; height: number };

function Globo({
  paso,
  numero,
  total,
  anterior,
  siguiente,
  cerrar,
}: {
  paso: Paso;
  numero: number;
  total: number;
  anterior: (() => void) | null;
  siguiente: (() => void) | null;
  cerrar: (visto: boolean) => void;
}) {
  const tarjeta = useRef<HTMLDivElement>(null);
  const principal = useRef<HTMLButtonElement>(null);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [lugar, setLugar] = useState<{ top: number; left: number } | null>(null);

  // Lo señalado, a la vista; y la caja se recalcula al desplazar o cambiar el tamaño.
  useLayoutEffect(() => {
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Centrado; si es más alto que la pantalla, desde su título (debajo del encabezado fijo del celular)
    const r0 = paso.el.getBoundingClientRect();
    const alto = window.innerHeight;
    const destino = r0.height > alto * 0.6 ? window.scrollY + r0.top - 72 : window.scrollY + r0.top - (alto - r0.height) / 2;
    window.scrollTo({ top: Math.max(0, destino), behavior: quieto ? "auto" : "smooth" });
    let cuadro = 0;
    const medir = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => {
        // Solo la parte a la vista: lo más alto que la pantalla se resalta hasta el borde
        const r = paso.el.getBoundingClientRect();
        const top = Math.max(r.top, 8);
        const bottom = Math.min(r.bottom, window.innerHeight - 8);
        setCaja({ top, bottom, left: r.left, width: r.width, height: Math.max(0, bottom - top) });
      });
    };
    medir();
    window.addEventListener("scroll", medir, { passive: true, capture: true });
    window.addEventListener("resize", medir);
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener("scroll", medir, true);
      window.removeEventListener("resize", medir);
    };
  }, [paso.el]);

  useLayoutEffect(() => {
    if (!caja || !tarjeta.current) return;
    const t = tarjeta.current.getBoundingClientRect();
    setLugar(ubicarTarjeta(caja, { ancho: t.width, alto: t.height }, { ancho: window.innerWidth, alto: window.innerHeight }));
  }, [caja]);

  useEffect(() => {
    principal.current?.focus({ preventScroll: true });
  }, []);

  function teclado(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      cerrar(true);
    } else if (e.key === "Tab" && tarjeta.current) {
      // El foco no se escapa de la tarjeta mientras está abierta
      const botones = [...tarjeta.current.querySelectorAll<HTMLButtonElement>("button")];
      const actual = botones.indexOf(document.activeElement as HTMLButtonElement);
      const proximo = e.shiftKey ? (actual <= 0 ? botones.length - 1 : actual - 1) : actual === botones.length - 1 ? 0 : actual + 1;
      e.preventDefault();
      botones[proximo]?.focus();
    }
  }

  const ancho = "w-[min(22rem,calc(100vw-1.5rem))]";
  return (
    <div className="fixed inset-0 z-[60]" onKeyDown={teclado}>
      {/* Tapa la pantalla (no se toca nada de atrás) y deja «el agujero» sobre lo señalado */}
      <div aria-hidden="true" className="absolute inset-0" />
      {caja && (
        <div
          aria-hidden="true"
          data-tour-foco
          className="pointer-events-none fixed rounded-xl ring-4 ring-primario transition-all duration-150 motion-reduce:transition-none"
          style={{
            top: caja.top - 6,
            left: caja.left - 6,
            width: caja.width + 12,
            height: caja.height + 12,
            boxShadow: "0 0 0 9999px rgb(15 23 42 / 0.55)",
          }}
        />
      )}
      <div
        ref={tarjeta}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-titulo"
        aria-describedby="tour-texto"
        data-tour-globo
        className={`fixed ${ancho} flex flex-col gap-3 rounded-2xl bg-superficie p-4 text-tinta shadow-2xl`}
        style={lugar ? { top: lugar.top, left: lugar.left } : { top: -9999, left: 12 }}
      >
        <p className="text-sm font-medium text-tinta-3">
          Paso {numero} de {total}
        </p>
        <h2 id="tour-titulo" className="text-lg font-semibold">
          {paso.paso.titulo}
        </h2>
        <p id="tour-texto" className="text-base text-tinta-2">
          {paso.texto}
        </p>
        <div className="mt-1 flex items-center gap-2">
          <button type="button" onClick={() => cerrar(true)} className="flex min-h-toque items-center px-2 text-base font-medium text-tinta-3 hover:text-tinta">
            Saltar
          </button>
          <span className="flex-1" />
          {anterior && (
            <button type="button" onClick={anterior} className="flex min-h-toque items-center rounded-control border border-borde-campo px-4 text-base font-medium hover:bg-fondo">
              Anterior
            </button>
          )}
          <button
            ref={principal}
            type="button"
            onClick={siguiente ?? (() => cerrar(true))}
            className="flex min-h-toque items-center rounded-control bg-primario px-5 text-base font-semibold text-white hover:opacity-90"
          >
            {siguiente ? "Siguiente" : "Listo"}
          </button>
        </div>
      </div>
    </div>
  );
}
