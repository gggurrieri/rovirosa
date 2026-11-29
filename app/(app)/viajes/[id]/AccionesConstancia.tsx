"use client";

import { useState, useTransition } from "react";
import { anularConstancia, renovarLinkConstancia } from "./entregar/actions";

/** Renovar el link de la constancia (si venció) y anularla si se cargó mal (con motivo). */
export function AccionesConstancia({ viajeId, id, linkVigente, anulable }: { viajeId: string; id: string; linkVigente: boolean; anulable: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [ocupado, empezar] = useTransition();

  return (
    <div className="flex flex-wrap items-center gap-x-4">
      {!linkVigente && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => empezar(async () => setError((await renovarLinkConstancia(viajeId, id)).error))}
          className="flex min-h-11 items-center text-sm font-medium text-sky-700 disabled:opacity-60"
        >
          🔄 Link nuevo para el cliente
        </button>
      )}
      {anulable && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            const motivo = window.prompt("¿Por qué se anula esta constancia? (los autos vuelven a quedar sin entregar)");
            if (motivo === null) return;
            empezar(async () => setError((await anularConstancia(viajeId, id, motivo)).error));
          }}
          className="flex min-h-11 items-center text-sm font-medium text-red-700 disabled:opacity-60"
        >
          Anular constancia
        </button>
      )}
      {error && (
        <p role="alert" className="w-full text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
