"use client";

import { claseBoton } from "@/components/ui/Boton";
import { Deslizar } from "@/components/ui/Deslizar";
import { useActionState } from "react";
import { accionRapida, type EstadoAccion } from "@/app/(app)/acciones-hoy";

const estadoInicial: EstadoAccion = { error: null };

/** Un botón que cambia el estado de un viaje con un toque. variante "link" para Deshacer. */
export function BotonAccionRapida({
  viajeId,
  numero,
  desde,
  hacia,
  mes,
  texto,
  variante = "principal",
  clase,
}: {
  /** Estilo propio (la muestra de diseño): reemplaza al de la app. */
  clase?: string;
  viajeId: string;
  numero: number;
  desde: string;
  hacia: string;
  mes: string | null;
  texto: string;
  variante?: "principal" | "link";
}) {
  const [estado, accion, enviando] = useActionState(accionRapida, estadoInicial);
  return (
    <form action={accion} className="flex flex-col gap-2">
      <input type="hidden" name="viaje_id" value={viajeId} />
      <input type="hidden" name="numero" value={numero} />
      <input type="hidden" name="desde" value={desde} />
      <input type="hidden" name="hacia" value={hacia} />
      {mes && <input type="hidden" name="mes" value={mes} />}
      {variante === "principal" && !clase ? (
        <Deslizar texto={texto} enviando={enviando} />
      ) : (
      <button
        type="submit"
        disabled={enviando}
        className={
          clase ??
          (variante === "principal"
            ? claseBoton({ tamano: "accion", ancho: true })
            : claseBoton({ variante: "texto", tamano: "compacto" }))
        }
      >
        {enviando ? "Guardando…" : texto}
      </button>
      )}
      {estado.error && (
        <p role="alert" className="text-sm text-red-700">
          {estado.error}
        </p>
      )}
    </form>
  );
}
