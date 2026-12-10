"use client";

import { estiloCampo } from "@/components/ui";
import { useActionState, useState } from "react";
import { COLOR_MOTIVO, type MotivoBloqueo, NOMBRE_MOTIVO, rayadoMotivo } from "@/lib/calendario";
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
      {/* Botones en vez de un desplegable: el menú del navegador no se puede pintar, y así cada motivo
          muestra el mismo color que tiene en el calendario. Elegido: borde y fondo suaves del color de la marca. */}
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm text-slate-600">Motivo</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(Object.keys(NOMBRE_MOTIVO) as MotivoBloqueo[]).map((m) => (
            <label
              key={m}
              className="flex min-h-toque cursor-pointer items-center gap-2.5 rounded-control border border-borde-campo bg-white px-3 text-base has-[:checked]:border-primario has-[:checked]:bg-primario-suave has-[:checked]:font-semibold has-[:checked]:text-primario-fuerte has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-primario"
            >
              <input type="radio" name="motivo" value={m} required defaultChecked={(bloqueo?.motivo ?? "service") === m} className="sr-only" />
              <span aria-hidden="true" className={`h-4 w-6 shrink-0 rounded-sm border ${COLOR_MOTIVO[m].borde}`} style={rayadoMotivo(m)} />
              {m === "otro" ? "Otro" : NOMBRE_MOTIVO[m]}
            </label>
          ))}
        </div>
      </fieldset>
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
