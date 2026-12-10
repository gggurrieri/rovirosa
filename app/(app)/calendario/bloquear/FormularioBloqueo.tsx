"use client";

import { estiloCampo } from "@/components/ui";
import { useActionState, useState } from "react";
import { NOMBRE_MOTIVO } from "@/lib/calendario";
import { crearBloqueo, editarBloqueo, type Estado } from "../actions";

const campo = estiloCampo;

export function FormularioBloqueo({
  unidades,
  choferes,
  que,
  desde,
  bloqueo,
}: {
  unidades: { id: string; nombre: string }[];
  choferes: { id: string; nombre: string }[];
  que: string;
  desde: string;
  /** Si viene, el formulario edita ese bloqueo (qué se bloquea no cambia). */
  bloqueo?: { id: string; hasta: string; motivo: string; notas: string | null };
}) {
  const [estado, accion, enviando] = useActionState<Estado, FormData>(bloqueo ? editarBloqueo : crearBloqueo, { error: null });
  const [inicio, setInicio] = useState(desde);
  return (
    <form action={accion} className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm">
      {bloqueo && <input type="hidden" name="id" value={bloqueo.id} />}
      {!bloqueo && (
        <label className="flex flex-col gap-1">
          <span className="text-sm text-slate-600">¿Qué se bloquea?</span>
          <select name="que" required defaultValue={que} className={campo}>
            <option value="">Elegí…</option>
            <optgroup label="Unidades">
              {unidades.map((u) => (
                <option key={u.id} value={`u:${u.id}`}>
                  {u.nombre}
                </option>
              ))}
            </optgroup>
            <optgroup label="Choferes">
              {choferes.map((c) => (
                <option key={c.id} value={`c:${c.id}`}>
                  {c.nombre}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm text-slate-600">Motivo</span>
        <select name="motivo" required defaultValue={bloqueo?.motivo ?? "service"} className={campo}>
          {Object.entries(NOMBRE_MOTIVO).map(([v, t]) => (
            <option key={v} value={v}>
              {v === "otro" ? "Otro" : t}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-slate-600">Desde</span>
          <input name="desde" type="date" required value={inicio} onChange={(e) => setInicio(e.target.value)} className={campo} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-slate-600">Hasta</span>
          <input name="hasta" type="date" required min={inicio} defaultValue={bloqueo?.hasta ?? desde} className={campo} />
        </label>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-slate-600">Notas (opcional)</span>
        <input name="notas" maxLength={300} defaultValue={bloqueo?.notas ?? ""} placeholder="Ej.: cambio de aceite y filtros" className={campo} />
      </label>
      {estado.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
          {estado.error}
        </p>
      )}
      <button
        type="submit"
        disabled={enviando}
        className="h-14 rounded-xl bg-sky-700 text-lg font-semibold text-white active:bg-sky-800 disabled:opacity-60"
      >
        {enviando ? "Guardando…" : bloqueo ? "Guardar cambios" : "Guardar bloqueo"}
      </button>
    </form>
  );
}
