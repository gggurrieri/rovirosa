"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useEscribiendo } from "@/components/BarraInferior";
import { borrarPedidos } from "@/lib/asistente-pedidos";
import { muestraAsistente, sugerenciasPara } from "@/lib/asistente-prototipo";
import { Conversacion, type ModoAsistente } from "./Conversacion";
import { IconoAsistente } from "./IconoAsistente";

const consultaComputadora = "(min-width: 1024px)";
function suscribirAncho(avisar: () => void) {
  const m = window.matchMedia(consultaComputadora);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}
const esComputadora = () => window.matchMedia(consultaComputadora).matches;

/**
 * Área que se ve de verdad (sin el teclado). En iPhone el teclado no achica la pantalla: Safari
 * corre lo visible hacia arriba y un panel fijo queda corrido (se pierde el encabezado y asoma la
 * pantalla de atrás). Con esto el panel se ajusta siempre a lo visible.
 */
function useAreaVisible(activo: boolean) {
  const [area, setArea] = useState<{ arriba: number; alto: number; teclado: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!activo || !vv) return;
    // teclado: lo que tapa el teclado (la pantalla completa menos lo visible).
    const medir = () => setArea({ arriba: vv.offsetTop, alto: vv.height, teclado: Math.max(0, window.innerHeight - vv.height) });
    const cuadro = requestAnimationFrame(medir);
    vv.addEventListener("resize", medir);
    vv.addEventListener("scroll", medir);
    return () => {
      cancelAnimationFrame(cuadro);
      vv.removeEventListener("resize", medir);
      vv.removeEventListener("scroll", medir);
    };
  }, [activo]);
  return activo ? area : null;
}

const FOCO = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Ícono (globo con chispa) abajo a la derecha en las pantallas de la app. Lo decide el layout en el servidor:
 * prototipo para soporte; beta o ia para el dueño y la oficina de una empresa con el asistente prendido. Abre el asistente: en el celular un panel desde abajo que tapa la
 * pantalla; en la computadora una ventana flotante abajo a la derecha (400 × 620 px, se puede agrandar)
 * que deja ver y usar la pantalla de atrás.
 * La conversación queda en memoria mientras se navega (el panel no se desmonta); se borra al
 * bloquearse la app o al recargar. No se guarda nada.
 */
export function AsistenteFlotante({ modo = "prototipo" }: { modo?: ModoAsistente }) {
  const ruta = usePathname();
  const escribiendo = useEscribiendo();
  const computadora = useSyncExternalStore(suscribirAncho, esComputadora, () => false);
  // Abierto solo en la pantalla donde se abrió: al navegar (p. ej. "Ver viaje") se cierra solo.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0); // cambia al bloquearse: conversación nueva
  // En la computadora la ventana es chica (no tapa todo el alto); «Agrandar» la lleva casi a pantalla completa en alto.
  const [grande, setGrande] = useState(false);
  // Al cambiar de pantalla se cierra (y no se reabre al volver a la misma ruta).
  const [rutaPrevia, setRutaPrevia] = useState(ruta);
  if (ruta !== rutaPrevia) {
    setRutaPrevia(ruta);
    setAbiertoEn(null);
    setGrande(false);
  }
  const abierto = abiertoEn !== null;
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const visible = muestraAsistente(ruta);
  const area = useAreaVisible(abierto && !computadora);

  // En el celular, con el panel abierto la pantalla de atrás no se desplaza.
  useEffect(() => {
    if (!abierto || computadora) return;
    const html = document.documentElement;
    const antes = html.style.overflow;
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      html.style.overflow = antes;
      document.body.style.overflow = "";
    };
  }, [abierto, computadora]);

  // Bloqueo por inactividad (<html data-bloqueado="1">): se cierra y se borra la conversación.
  useEffect(() => {
    const observador = new MutationObserver(() => {
      if (document.documentElement.dataset.bloqueado === "1") {
        setAbiertoEn(null);
        setGrande(false);
        setVuelta((v) => v + 1);
        borrarPedidos(); // lo reservado en el prototipo tampoco queda a la vista
      }
    });
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ["data-bloqueado"] });
    return () => observador.disconnect();
  }, []);

  // Al cerrarse (×, tocar afuera, cambiar de pantalla o bloqueo) se saca el foco del panel. Safari
  // no lo saca solo al esconder el campo: quedaba "escribiendo" y ocultaba la barra y el ícono.
  useEffect(() => {
    if (abierto) return;
    const foco = document.activeElement;
    if (foco instanceof HTMLElement && panel.current?.contains(foco)) foco.blur();
  }, [abierto]);

  // Al abrir: foco al campo en la computadora; al título en el celular (para no abrir el teclado).
  useEffect(() => {
    if (!abierto) return;
    (computadora ? campo.current : titulo.current)?.focus();
  }, [abierto, computadora]);

  function cerrar() {
    // Primero se saca el foco del campo, mientras todavía se ve: Safari no avisa el "blur" de un
    // campo ya escondido, y la barra de abajo y el ícono quedaban ocultos.
    const foco = document.activeElement;
    if (foco instanceof HTMLElement && panel.current?.contains(foco)) foco.blur();
    setAbiertoEn(null);
    setGrande(false); // al volver a abrir, arranca chica
    // El ícono vuelve a aparecer al cerrar (en el celular, cuando se cierra el teclado):
    // el foco va ahí apenas está en pantalla.
    requestAnimationFrame(() => boton.current?.focus());
    setTimeout(() => {
      if (!panel.current?.contains(document.activeElement) && document.activeElement === document.body) boton.current?.focus();
    }, 450);
  }

  // Esc cierra aunque el foco no esté en el panel (al preguntar, el campo pierde el foco).
  // En la computadora el panel no es modal: Esc solo cierra si el foco está en el panel o en ningún lado.
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const foco = document.activeElement;
      if (computadora && foco && foco !== document.body && !panel.current?.contains(foco)) return;
      cerrar();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [abierto, computadora]);

  function teclas(e: React.KeyboardEvent) {
    // El foco queda atrapado en el panel solo en el celular (ahí es modal).
    if (computadora || e.key !== "Tab" || !panel.current) return;
    const focos = [...panel.current.querySelectorAll<HTMLElement>(FOCO)];
    if (focos.length === 0) return;
    const primero = focos[0];
    const ultimo = focos[focos.length - 1];
    if (e.shiftKey && (document.activeElement === primero || document.activeElement === titulo.current)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  }

  // Con la barra de Inicio a la vista, el ícono sobra: aparece al bajar.
  const mostrarIcono = visible && !abierto && !(escribiendo && !computadora);

  return (
    <div data-asistente>
      {mostrarIcono && (
        <button
          ref={boton}
          type="button"
          onClick={() => setAbiertoEn(ruta)}
          aria-label="Preguntale a TrakRoad"
          aria-expanded={false}
          aria-controls="panel-asistente"
          className="fixed right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex h-14 w-14 items-center justify-center rounded-full bg-tinta text-sobre-color shadow-[0_4px_14px_rgb(15_23_42/0.35)] ring-2 ring-superficie focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primario active:bg-tinta-2 lg:right-6 lg:bottom-6"
        >
          <IconoAsistente chispa="var(--color-acento)" />
        </button>
      )}

      {abierto && !computadora && <div aria-hidden="true" onClick={cerrar} className="fixed inset-0 z-30 bg-tinta/50" />}

      <div
        ref={panel}
        id="panel-asistente"
        role="dialog"
        aria-modal={!computadora}
        aria-labelledby="titulo-asistente"
        hidden={!abierto}
        data-teclado={area && area.teclado > 80 ? "" : undefined}
        onKeyDown={teclas}
        style={
          area
            ? {
                // El panel sigue lo visible arriba y llega hasta abajo de todo: el teclado del
                // iPhone es translúcido y, si el panel terminara en el teclado, se vería la
                // pantalla de atrás. La caja de escritura queda justo encima del teclado.
                top: `calc(${area.arriba}px + env(safe-area-inset-top) + 0.75rem)`,
                height: `calc(${area.alto + area.teclado}px - env(safe-area-inset-top) - 0.75rem)`,
                bottom: "auto",
                paddingBottom: area.teclado,
              }
            : undefined
        }
        className={`fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] bottom-0 z-40 flex flex-col overflow-hidden rounded-t-2xl bg-superficie shadow-2xl lg:inset-x-auto lg:top-auto lg:right-6 lg:bottom-6 lg:rounded-2xl lg:border lg:border-borde ${
          grande ? "lg:h-[calc(100dvh-3rem)] lg:w-[560px]" : "lg:h-[min(620px,calc(100dvh-3rem))] lg:w-[400px]"
        }`}
      >
        <div className="flex items-center gap-2 border-b border-borde bg-superficie px-4 py-2 lg:py-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-tinta text-sobre-color">
            <IconoAsistente tamano={22} chispa="var(--color-acento)" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 ref={titulo} id="titulo-asistente" tabIndex={-1} className="truncate text-base font-bold outline-none">
              Preguntale a TrakRoad
            </h2>
            {modo === "ia" ? (
              <p className="truncate text-sm text-tinta-2">Con tus datos · solo consultas</p>
            ) : modo === "beta" ? (
              <p className="truncate text-sm text-tinta-2">Beta · estoy aprendiendo</p>
            ) : (
              <p className="truncate text-sm text-advertencia-fuerte">Prototipo · datos de ejemplo</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setGrande((g) => !g)}
            aria-label={grande ? "Achicar ventana" : "Agrandar ventana"}
            title={grande ? "Achicar" : "Agrandar"}
            className="hidden h-11 w-11 items-center justify-center rounded-control text-tinta-2 hover:bg-fondo active:bg-fondo lg:flex"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d={grande ? "M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" : "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"} />
            </svg>
          </button>
          <button type="button" onClick={cerrar} aria-label="Cerrar" title="Cerrar" className="flex h-11 w-11 items-center justify-center rounded-control text-2xl text-tinta-2 hover:bg-fondo active:bg-fondo">
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <Conversacion key={vuelta} sugerencias={sugerenciasPara(ruta)} enPanel activo={abierto} campoRef={campo} modo={modo} />
      </div>
    </div>
  );
}
