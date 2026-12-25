"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { Boton, type TamanoBoton, type VarianteBoton } from "@/components/ui";
import type { ResultadoAccion } from "./acciones";

/**
 * Un botón del backoffice que cambia algo: muestra el error de la base (si no se pudo) y, si pasaron
 * más de 15 minutos desde el Face ID, ofrece volver a identificarse y vuelve a la misma pantalla.
 */
/** Cuánto queda quieto un interruptor después de cambiarlo. */
const PAUSA_MS = 2000;

export function FormularioAccion({
  accion,
  ocultos,
  texto,
  etiqueta,
  variante = "secundario",
  tamano = "compacto",
  volver,
  children,
  className = "",
  exito,
  interruptor,
  bloqueado,
}: {
  accion: (previo: ResultadoAccion, datos: FormData) => Promise<ResultadoAccion>;
  ocultos: Record<string, string>;
  texto: string;
  etiqueta?: string;
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  /** A dónde volver después de identificarse con Face ID. */
  volver: string;
  children?: React.ReactNode;
  className?: string;
  /** Texto a mostrar cuando sale bien (si no, la pantalla se actualiza sola). */
  exito?: string;
  /** Si viene, en vez de un botón muestra un interruptor (role=switch) en este estado: tocarlo lo cambia. */
  interruptor?: boolean;
  /** Si viene, el interruptor no se puede tocar; el motivo lo lee el lector de pantalla (mostralo también en un aviso). */
  bloqueado?: string;
}) {
  // Después de cambiar un interruptor queda quieto un momento: un segundo toque apurado (porque «no
  // se veía el cambio») no deshace el primero.
  const id = useId();
  const [pausa, setPausa] = useState(false);
  const [r, enviar, enviando] = useActionState(async (previo: ResultadoAccion, datos: FormData) => {
    const res = await accion(previo, datos);
    if (interruptor !== undefined && res.ok) {
      setPausa(true);
      setTimeout(() => setPausa(false), PAUSA_MS);
    }
    return res;
  }, { error: null });
  return (
    <form action={enviar} className={className}>
      {Object.entries(ocultos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      {interruptor === undefined ? (
        <Boton type="submit" variante={variante} tamano={tamano} enviando={enviando} aria-label={etiqueta}>
          {texto}
        </Boton>
      ) : (
        <Perilla
          activo={enviando ? !interruptor : interruptor}
          enviando={enviando}
          quieto={pausa || Boolean(bloqueado)}
          etiqueta={etiqueta ?? texto}
          motivo={bloqueado ? `${id}-motivo` : undefined}
        />
      )}
      {bloqueado && (
        // Para lectores de pantalla: en la pantalla el motivo ya está en un aviso más arriba.
        <p id={`${id}-motivo`} className="sr-only">
          {bloqueado}
        </p>
      )}
      {r.ok && exito && (
        <p role="status" className="text-sm font-medium break-words text-exito-fuerte">
          {r.aviso ?? exito}
        </p>
      )}
      {r.error && (
        <p role="alert" className="text-sm font-medium break-words text-peligro">
          {r.error}{" "}
          {r.reautenticar && (
            <Link href={`/desbloquear?volver=${encodeURIComponent(volver)}`} className="underline">
              Identificarme con Face ID
            </Link>
          )}
        </p>
      )}
    </form>
  );
}

/**
 * La perilla del interruptor. Mientras guarda ya se ve en la posición nueva y no se puede volver a
 * tocar hasta un momento después de guardar; si la base no deja, vuelve sola a la anterior y abajo
 * aparece el motivo.
 */
function Perilla({
  activo,
  enviando,
  quieto,
  etiqueta,
  motivo,
}: {
  activo: boolean;
  enviando: boolean;
  /** Recién cambiado o bloqueado: no se puede tocar. */
  quieto: boolean;
  etiqueta: string;
  /** Id del texto que explica por qué está bloqueado. */
  motivo?: string;
}) {
  return (
    <button
      type="submit"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      aria-busy={enviando || undefined}
      aria-describedby={motivo}
      // aria-disabled (no disabled): sigue en el orden de Tab, no pierde el foco durante la pausa y el
      // lector de pantalla lee el motivo; el clic no envía nada mientras guarda o está quieto.
      aria-disabled={enviando || quieto || undefined}
      onClick={(ev) => {
        if (enviando || quieto) ev.preventDefault();
      }}
      className={`flex min-h-toque min-w-toque items-center justify-end rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primario ${enviando ? "cursor-wait" : quieto ? "cursor-not-allowed" : ""}`}
    >
      <span aria-hidden="true" className={`relative h-8 w-14 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${activo ? "bg-primario" : "bg-borde-campo"} ${enviando || motivo ? "opacity-70" : ""}`}>
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-sobre-color shadow transition-all motion-reduce:transition-none ${activo ? "left-7" : "left-1"}`} />
      </span>
    </button>
  );
}
