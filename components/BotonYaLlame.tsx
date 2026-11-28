"use client";

import { useActionState } from "react";
import { type EstadoAccion, yaLlame } from "@/app/(app)/clientes/actions";

/** "Ya lo llamé": deja constancia de la llamada del dueño y saca al cliente de la lista. */
export function BotonYaLlame({ clienteId }: { clienteId: string }) {
  const [estado, accion, enviando] = useActionState<EstadoAccion, FormData>(yaLlame, { error: null });
  return (
    <form action={accion} className="flex flex-col gap-1">
      <input type="hidden" name="cliente_id" value={clienteId} />
      <button
        type="submit"
        disabled={enviando}
        className="flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-slate-700 disabled:opacity-60"
      >
        {enviando ? "Guardando…" : "✅ Ya lo llamé"}
      </button>
      {estado.error && (
        <p role="alert" className="text-sm text-red-700">
          {estado.error}
        </p>
      )}
    </form>
  );
}
