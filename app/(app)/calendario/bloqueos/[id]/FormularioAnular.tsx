"use client";

import Link from "next/link";
import { useActionState } from "react";
import { anularBloqueo, type Estado } from "../../actions";

/** Se abre desde el menú ⋯ del bloqueo (?anular=1). «No» vuelve al bloqueo sin tocar nada. */
export function FormularioAnular({ id }: { id: string }) {
  const [estado, accion, enviando] = useActionState<Estado, FormData>(anularBloqueo, { error: null });
  return (
    <form id="anular" action={accion} className="flex flex-col gap-3 rounded-2xl bg-red-50 p-5">
      <input type="hidden" name="id" value={id} />
      <p className="text-base font-semibold text-red-950">¿Anular el bloqueo?</p>
      <p className="text-base text-red-900">Sale del calendario y la unidad o el chofer quedan libres esos días. No se borra: queda anulado con el motivo.</p>
      <label className="flex flex-col gap-1">
        <span className="text-base font-medium text-red-950">¿Por qué se anula?</span>
        <input name="motivo" required maxLength={300} autoFocus placeholder="Ej.: el service se pasó a enero" className="h-12 rounded-lg border border-red-200 bg-white px-3 text-base" />
      </label>
      {estado.error && (
        <p role="alert" className="text-base text-red-800">
          {estado.error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Link
          href={`/calendario/bloqueos/${id}`}
          replace
          scroll={false}
          className="flex h-12 items-center justify-center rounded-xl border border-borde-campo bg-white text-base font-medium"
        >
          No
        </Link>
        <button type="submit" disabled={enviando} className="h-12 rounded-xl bg-red-700 text-base font-semibold text-white disabled:opacity-60">
          {enviando ? "Anulando…" : "Anular bloqueo"}
        </button>
      </div>
    </form>
  );
}
