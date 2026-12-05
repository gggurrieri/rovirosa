"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { type DatosControlForm, guardarControl } from "@/app/(app)/mantenimiento/actions";
import { Aviso, Boton, Campo, ErrorFormulario, estiloCampo } from "@/components/ui";
import { type Control, type Plantilla, reglaControl } from "@/lib/mantenimiento";

const n = (x: number | null) => (x === null ? "" : new Intl.NumberFormat("es-AR").format(x));

const desdeControl = (c: Control): DatosControlForm => ({
  id: c.id,
  unidad_id: c.unidad_id,
  nombre: c.nombre,
  cada_km: n(c.cada_km),
  cada_meses: c.cada_meses === null ? "" : String(c.cada_meses),
  ultimo_fecha: c.ultimo_fecha ?? "",
  ultimo_km: n(c.ultimo_km),
  aviso_km: n(c.aviso_km),
  aviso_dias: String(c.aviso_dias),
  activo: c.activo,
});

const desdePlantilla = (unidadId: string, p: Plantilla | null): DatosControlForm => ({
  id: null,
  unidad_id: unidadId,
  nombre: p?.nombre ?? "",
  cada_km: n(p?.cada_km ?? null),
  cada_meses: p?.cada_meses ? String(p.cada_meses) : "",
  ultimo_fecha: "",
  ultimo_km: "",
  aviso_km: n(p?.aviso_km ?? 1500),
  aviso_dias: String(p?.aviso_dias ?? 15),
  activo: true,
});

function FormularioControl({ inicial, hoy, alTerminar }: { inicial: DatosControlForm; hoy: string; alTerminar: (m: string | null) => void }) {
  const router = useRouter();
  const [f, setF] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const cambiar = (k: keyof DatosControlForm, v: string | boolean) => {
    setF((x) => ({ ...x, [k]: v }));
    setError(null);
  };
  const conKm = f.cada_km.trim() !== "";
  const conMeses = f.cada_meses.trim() !== "";

  return (
    <form
      noValidate
      className="flex flex-col gap-4 rounded-tarjeta bg-superficie p-4 shadow-tarjeta"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await guardarControl(f);
          if (r.ok) {
            router.refresh();
            alTerminar(`${f.nombre.trim()}: guardado.`);
          } else setError(r.error);
        });
      }}
    >
      <Campo etiqueta="Nombre">{(a) => <input {...a} maxLength={60} value={f.nombre} onChange={(e) => cambiar("nombre", e.target.value)} placeholder="Service" className={estiloCampo} />}</Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Cada cuántos km">
          {(a) => <input {...a} inputMode="numeric" value={f.cada_km} onChange={(e) => cambiar("cada_km", e.target.value)} placeholder="20.000" className={estiloCampo} />}
        </Campo>
        <Campo etiqueta="Cada cuántos meses">
          {(a) => <input {...a} inputMode="numeric" value={f.cada_meses} onChange={(e) => cambiar("cada_meses", e.target.value)} placeholder="12" className={estiloCampo} />}
        </Campo>
      </div>
      <p className="-mt-2 text-sm text-tinta-3">Completá uno o los dos: avisa con lo primero que pase.</p>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-base font-medium text-tinta-2">El último que se hizo</legend>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Fecha">{(a) => <input {...a} type="date" max={hoy} value={f.ultimo_fecha} onChange={(e) => cambiar("ultimo_fecha", e.target.value)} className={estiloCampo} />}</Campo>
          {conKm && (
            <Campo etiqueta="Km">
              {(a) => <input {...a} inputMode="numeric" value={f.ultimo_km} onChange={(e) => cambiar("ultimo_km", e.target.value)} placeholder="140.000" className={estiloCampo} />}
            </Campo>
          )}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        {conKm && (
          <Campo etiqueta="Avisar cuando falten (km)">
            {(a) => <input {...a} inputMode="numeric" value={f.aviso_km} onChange={(e) => cambiar("aviso_km", e.target.value)} className={estiloCampo} />}
          </Campo>
        )}
        {conMeses && (
          <Campo etiqueta="Avisar cuando falten (días)">
            {(a) => <input {...a} inputMode="numeric" value={f.aviso_dias} onChange={(e) => cambiar("aviso_dias", e.target.value)} className={estiloCampo} />}
          </Campo>
        )}
      </div>
      {f.id && (
        <label className="flex min-h-11 items-center gap-2 text-base text-tinta-2">
          <input type="checkbox" checked={f.activo} onChange={(e) => cambiar("activo", e.target.checked)} className="h-5 w-5" />
          Activo (si lo apagás, deja de avisar; no se borra nada)
        </label>
      )}
      <ErrorFormulario error={error} />
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" enviando={enviando} textoEnviando="Guardando…">
          Guardar
        </Boton>
        <Boton variante="texto" onClick={() => alTerminar(null)} className="text-tinta-3">
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

/** El dueño arma el plan de la unidad: plantillas sugeridas, controles libres, y editar o apagar los que hay. */
export function EditorPlan({ unidadId, controles, plantillas, hoy }: { unidadId: string; controles: Control[]; plantillas: Plantilla[]; hoy: string }) {
  const [editando, setEditando] = useState<null | DatosControlForm>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  if (editando) {
    return (
      <div className="lg:max-w-xl">
        <FormularioControl
          key={editando.id ?? editando.nombre}
          inicial={editando}
          hoy={hoy}
          alTerminar={(m) => {
            setEditando(null);
            setAviso(m);
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 lg:max-w-xl">
      {aviso && <Aviso>{aviso}</Aviso>}
      {controles.length > 0 && (
        <ul className="flex flex-col divide-y divide-borde rounded-tarjeta bg-superficie px-4 shadow-tarjeta">
          {controles.map((c) => (
            <li key={c.id} className={`flex items-center justify-between gap-3 py-3 ${c.activo ? "" : "opacity-60"}`}>
              <div className="min-w-0">
                <p className="text-base font-semibold">
                  {c.nombre}
                  {!c.activo && " (apagado)"}
                </p>
                <p className="text-sm text-tinta-3">{reglaControl(c)}</p>
              </div>
              <Boton tamano="compacto" variante="secundario" onClick={() => setEditando(desdeControl(c))} aria-label={`Editar ${c.nombre}`}>
                Editar
              </Boton>
            </li>
          ))}
        </ul>
      )}
      <section aria-label="Agregar al plan" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Agregar</h2>
        <div className="grid grid-cols-2 gap-2">
          {plantillas.map((p) => (
            <button
              key={p.nombre}
              type="button"
              onClick={() => {
                setEditando(desdePlantilla(unidadId, p));
                setAviso(null);
              }}
              className="flex min-h-14 flex-col items-start justify-center rounded-control border border-borde-campo bg-superficie px-3 py-2 text-left active:bg-slate-50"
            >
              <span className="text-base font-semibold">
                <span aria-hidden="true">{p.emoji}</span> {p.nombre}
              </span>
              <span className="text-xs text-tinta-3">{reglaControl(p)}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setEditando(desdePlantilla(unidadId, null));
              setAviso(null);
            }}
            className="flex min-h-14 flex-col items-start justify-center rounded-control border-2 border-dashed border-borde-campo px-3 py-2 text-left"
          >
            <span className="text-base font-semibold text-primario">+ Otro control</span>
            <span className="text-xs text-tinta-3">Matafuegos, batería…</span>
          </button>
        </div>
        <p className="text-sm text-tinta-3">Los números son una sugerencia: cambialos según lo que diga el fabricante o tu mecánico.</p>
      </section>
    </div>
  );
}
