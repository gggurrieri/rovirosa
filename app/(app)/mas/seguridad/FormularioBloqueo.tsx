"use client";

import { useActionState } from "react";
import { type EstadoBloqueo, guardarBloqueo } from "./actions";

const OPCIONES = [
  [0, "Nunca"],
  [1, "1 minuto"],
  [5, "5 minutos"],
  [10, "10 minutos"],
  [15, "15 minutos"],
  [30, "30 minutos"],
  [60, "1 hora"],
  [120, "2 horas"],
  [240, "4 horas"],
] as const;

/** El dueño elige cuántos minutos sin uso pasan antes de volver a pedir Face ID, por rol. */
export function FormularioBloqueo({ dueno, administrativo }: { dueno: number; administrativo: number }) {
  const [estado, accion, enviando] = useActionState<EstadoBloqueo, FormData>(guardarBloqueo, { error: null });
  const opciones = (actual: number) => (OPCIONES.some(([m]) => m === actual) ? OPCIONES : [...OPCIONES, [actual, `${actual} minutos`] as const]);
  return (
    <form action={accion} className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Bloqueo por inactividad</h2>
      <p className="-mt-2 text-sm text-slate-600">
        Si la app queda abierta o guardada sin usar, vuelve a pedir Face ID antes de mostrar datos. Solo en equipos con Face ID activado.
      </p>
      {(
        [
          ["dueno", "Dueño", dueno],
          ["administrativo", "Administración", administrativo],
        ] as const
      ).map(([nombre, texto, valor]) => (
        <label key={nombre} className="flex items-center justify-between gap-3">
          <span className="text-base text-slate-700">{texto}</span>
          <select name={nombre} defaultValue={valor} className="h-12 rounded-lg border border-borde-campo bg-white px-3 text-base">
            {opciones(valor).map(([m, t]) => (
              <option key={m} value={m}>
                {t}
              </option>
            ))}
          </select>
        </label>
      ))}
      {estado.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
          {estado.error}
        </p>
      )}
      <button type="submit" disabled={enviando} className="h-12 rounded-xl bg-sky-700 text-base font-semibold text-white active:bg-sky-800 disabled:opacity-60">
        {enviando ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}
