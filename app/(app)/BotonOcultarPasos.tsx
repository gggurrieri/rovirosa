"use client";

import { useFormStatus } from "react-dom";
import { claseBoton } from "@/components/ui";
import { ocultarPrimerosPasos } from "./acciones-primeros-pasos";

function Enviar({ texto }: { texto: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={claseBoton({ variante: "secundario", tamano: "compacto" })}>
      {pending ? "Un momento…" : texto}
    </button>
  );
}

/** Un formulario: anda aunque el JavaScript todavía no cargó. */
export function BotonOcultarPasos({ texto }: { texto: "Ocultar" | "Cerrar" }) {
  return (
    <form action={ocultarPrimerosPasos}>
      <Enviar texto={texto} />
    </form>
  );
}
