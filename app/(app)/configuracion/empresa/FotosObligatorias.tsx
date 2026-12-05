"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorFormulario } from "@/components/ui";
import { guardarFotosObligatorias } from "../actions";

/** Pedir (o no) las fotos de frente, trasera y tablero al retirar y entregar con el link del chofer. */
export function FotosObligatorias({ activo, habilitadas }: { activo: boolean; habilitadas: boolean }) {
  const router = useRouter();
  const [valor, setValor] = useState(activo);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  return (
    <section aria-label="Fotos del auto" className="flex flex-col gap-2 rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      <h2 className="text-lg font-semibold">📸 Fotos del auto</h2>
      <label className="flex min-h-toque items-start gap-3 text-base">
        <input
          type="checkbox"
          checked={valor}
          disabled={guardando || (!habilitadas && !valor)}
          onChange={(e) => {
            const nuevo = e.target.checked;
            setValor(nuevo);
            setError(null);
            iniciar(async () => {
              const r = await guardarFotosObligatorias(nuevo);
              if (r.ok) router.refresh();
              else {
                setValor(!nuevo);
                setError(r.error);
              }
            });
          }}
          className="mt-1 h-6 w-6 shrink-0 accent-primario"
        />
        <span>
          Pedir fotos al retirar y al entregar
          <span className="block text-sm text-tinta-3">
            Con el link, el chofer no puede confirmar sin las fotos de frente, trasera y tablero. Los laterales y los daños son opcionales.
          </span>
        </span>
      </label>
      {!habilitadas && (
        <p className="text-sm text-advertencia-fuerte">
          Las fotos todavía no están habilitadas en el servidor: falta la clave de Storage. Mientras tanto el link funciona sin fotos.
        </p>
      )}
      <ErrorFormulario error={error} />
    </section>
  );
}
