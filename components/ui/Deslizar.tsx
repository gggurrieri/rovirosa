"use client";

import { useEffect, useRef, useState } from "react";
import { Boton, type VarianteBoton } from "./Boton";

const UMBRAL = 0.85; // fracción del recorrido que confirma

/**
 * Confirmar deslizando (en el celular): evita que un toque sin querer, con el teléfono en la
 * mano o en el bolsillo, marque un retiro o una entrega. Con mouse (la compu) es un botón común.
 * Teclado: Enter o Espacio sobre la manija confirman (es una acción deliberada).
 *
 * Sin `onConfirmar`, envía el formulario que lo contiene (como un botón submit).
 */
export function Deslizar({
  texto,
  onConfirmar,
  enviando = false,
  textoEnviando = "Guardando…",
  variante = "principal",
  disabled = false,
}: {
  texto: string;
  onConfirmar?: () => void;
  enviando?: boolean;
  textoEnviando?: string;
  variante?: Extract<VarianteBoton, "principal" | "exito" | "secundario">;
  disabled?: boolean;
}) {
  const pista = useRef<HTMLDivElement>(null);
  const manija = useRef<HTMLButtonElement>(null);
  const inicio = useRef<{ x: number; max: number } | null>(null);
  const [desplazamiento, setDesplazamiento] = useState(0);
  const [arrastrando, setArrastrando] = useState(false);
  const [aviso, setAviso] = useState(false);
  const [maximo, setMaximo] = useState(0);
  // Al terminar un envío (con error, por ejemplo) la manija vuelve al principio
  const [enviandoAntes, setEnviandoAntes] = useState(enviando);
  if (enviandoAntes !== enviando) {
    setEnviandoAntes(enviando);
    if (!enviando) setDesplazamiento(0);
  }

  const enviandoAhora = useRef(enviando);
  useEffect(() => {
    enviandoAhora.current = enviando;
  }, [enviando]);

  function confirmar() {
    if (onConfirmar) onConfirmar();
    else manija.current?.closest("form")?.requestSubmit();
    // Si no arrancó ningún envío (por ejemplo, faltaba un dato), la manija vuelve sola
    setTimeout(() => {
      if (!enviandoAhora.current) setDesplazamiento(0);
    }, 500);
  }

  const recorrido = () => (pista.current && manija.current ? pista.current.clientWidth - manija.current.offsetWidth - 8 : 0);
  const bloqueado = disabled || enviando;
  const fraccion = maximo > 0 ? desplazamiento / maximo : 0;

  const color = {
    principal: { pista: "bg-primario-suave border-primario/40", relleno: "bg-primario", manija: "bg-primario text-white", texto: "text-primario-fuerte" },
    exito: { pista: "bg-exito-suave border-exito/40", relleno: "bg-exito", manija: "bg-exito text-white", texto: "text-exito-fuerte" },
    secundario: { pista: "bg-superficie border-borde-campo", relleno: "bg-tinta-3", manija: "bg-tinta-2 text-white", texto: "text-tinta-2" },
  }[variante];

  return (
    <>
      {/* Compu (mouse): botón común */}
      <Boton
        type={onConfirmar ? "button" : "submit"}
        onClick={onConfirmar}
        variante={variante}
        tamano="accion"
        ancho
        enviando={enviando}
        textoEnviando={textoEnviando}
        disabled={disabled}
        className="pointer-coarse:hidden"
      >
        {texto}
      </Boton>

      {/* Celular (dedo): deslizar para confirmar */}
      <div className="hidden flex-col gap-1 pointer-coarse:flex">
        <div
          ref={pista}
          className={`relative h-16 w-full overflow-hidden rounded-full border-2 select-none ${color.pista} ${bloqueado ? "opacity-70" : ""}`}
        >
          {/* Lo recorrido se pinta detrás de la manija */}
          <div aria-hidden className={`absolute inset-y-0 left-0 rounded-full ${color.relleno} opacity-30`} style={{ width: desplazamiento + 60 }} />
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center pr-12 pl-16 text-center leading-tight ${color.texto}`}
            style={{ opacity: enviando ? 1 : Math.max(0, 1 - fraccion * 1.6) }}
          >
            <span className="text-base font-semibold">{enviando ? textoEnviando : texto}</span>
            {!enviando && <span className="text-xs font-medium tracking-wide uppercase opacity-80">Deslizá para confirmar</span>}
          </span>
          {/* Flechitas que muestran hacia dónde deslizar */}
          {!enviando && (
            <span
              aria-hidden
              className={`pointer-events-none absolute inset-y-0 right-4 flex items-center ${color.texto}`}
              style={{ opacity: Math.max(0, 1 - fraccion * 2) }}
            >
              {[0, 1, 2].map((i) => (
                <svg
                  key={i}
                  viewBox="0 0 24 24"
                  className="-ml-2 h-5 w-5 motion-safe:animate-[deslizar-guia_1.4s_ease-in-out_infinite]"
                  style={{ animationDelay: `${i * 0.2}s` }}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m9 6 6 6-6 6" />
                </svg>
              ))}
            </span>
          )}
          <button
            ref={manija}
            type="button"
            disabled={bloqueado}
            aria-label={`${texto}: deslizá hasta el final para confirmar`}
            className={`absolute top-1 left-1 flex h-[3.25rem] w-[3.25rem] cursor-grab touch-none items-center justify-center rounded-full shadow-lg ring-4 ring-white/70 active:cursor-grabbing ${color.manija} ${
              arrastrando ? "" : "transition-transform duration-200"
            } ${
              desplazamiento === 0 && !arrastrando && !bloqueado ? "motion-safe:animate-[deslizar-empujar_2.4s_ease-in-out_infinite]" : ""
            } focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primario`}
            style={{ transform: `translateX(${desplazamiento}px)` }}
            onPointerDown={(e) => {
              if (bloqueado) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const max = recorrido();
              inicio.current = { x: e.clientX - desplazamiento, max };
              setMaximo(max);
              setArrastrando(true);
              setAviso(false);
            }}
            onPointerMove={(e) => {
              if (!inicio.current) return;
              setDesplazamiento(Math.min(inicio.current.max, Math.max(0, e.clientX - inicio.current.x)));
            }}
            onPointerUp={() => {
              if (!inicio.current) return;
              const { max } = inicio.current;
              inicio.current = null;
              setArrastrando(false);
              if (max > 0 && desplazamiento >= max * UMBRAL) {
                setDesplazamiento(max);
                confirmar();
              } else {
                if (desplazamiento < 8) setAviso(true); // fue un toque: explicar el gesto
                setDesplazamiento(0);
              }
            }}
            onPointerCancel={() => {
              inicio.current = null;
              setArrastrando(false);
              setDesplazamiento(0);
            }}
            onKeyDown={(e) => {
              if (bloqueado || (e.key !== "Enter" && e.key !== " ")) return;
              e.preventDefault();
              const max = recorrido();
              setMaximo(max);
              setDesplazamiento(max);
              confirmar();
            }}
          >
            {enviando ? (
              <span aria-hidden className="text-xl">…</span>
            ) : (
              <svg aria-hidden viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h13M13 6l6 6-6 6" />
              </svg>
            )}
          </button>
        </div>
        {aviso && (
          <p role="status" className="text-sm text-tinta-3">
            Deslizá la flecha hasta el final para confirmar.
          </p>
        )}
      </div>
    </>
  );
}
