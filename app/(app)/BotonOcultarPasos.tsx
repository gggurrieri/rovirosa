"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { claseBoton } from "@/components/ui";
import { type EstadoOcultar, ocultarPrimerosPasos } from "./acciones-primeros-pasos";

function Enviar({ texto }: { texto: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={claseBoton({ variante: "secundario", tamano: "compacto" })}>
      {pending ? "Un momento…" : texto}
    </button>
  );
}

/**
 * «Cerrar» (con todo hecho) oculta de una. «Ocultar» pide un segundo toque: no vuelve a aparecer
 * y un pulgar distraído no tiene que llevársela.
 */
export function BotonOcultarPasos({ texto }: { texto: "Ocultar" | "Cerrar" }) {
  const [estado, accion] = useActionState<EstadoOcultar>(ocultarPrimerosPasos, {});
  const [confirmando, setConfirmando] = useState(false);

  if (texto === "Ocultar" && !confirmando) {
    return (
      <button type="button" onClick={() => setConfirmando(true)} className={claseBoton({ variante: "secundario", tamano: "compacto" })}>
        Ocultar
      </button>
    );
  }

  return (
    <form action={accion} className="flex flex-wrap items-center justify-end gap-2">
      {texto === "Ocultar" && <p className="text-sm text-tinta-3">No vuelve a aparecer. ¿La ocultás?</p>}
      {texto === "Ocultar" && (
        <button type="button" onClick={() => setConfirmando(false)} className={claseBoton({ variante: "secundario", tamano: "compacto" })}>
          No
        </button>
      )}
      <Enviar texto={texto === "Ocultar" ? "Sí, ocultar" : "Cerrar"} />
      {estado.error && (
        <p role="alert" className="w-full text-right text-sm font-medium text-peligro">
          {estado.error}
        </p>
      )}
    </form>
  );
}
