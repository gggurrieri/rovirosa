"use client";

import { useActionState } from "react";
import type { ConfigConsumo } from "@/lib/datos-combustible";
import { type Estado, guardarConsumo } from "../actions";
import { campo, ErrorForm } from "../componentes";

const numero = (x: number | null | undefined) => (x === null || x === undefined ? "" : x.toLocaleString("es-AR", { maximumFractionDigits: 1 }));

export function FormularioConsumo({ config }: { config: ConfigConsumo }) {
  const [estado, accion, enviando] = useActionState<Estado, FormData>(guardarConsumo, { error: null });
  const { unidades, rutas, litros, umbrales } = config;
  // En la compu, una grilla: rutas en filas, unidades en columnas.
  const columnas = { gridTemplateColumns: `minmax(12rem, 1fr) repeat(${unidades.length}, minmax(7rem, 9rem))` };

  if (unidades.length === 0) {
    return <p className="rounded-tarjeta bg-superficie p-5 text-base text-tinta-2 shadow-tarjeta">Primero cargá las unidades (Configuración → Unidades).</p>;
  }

  return (
    <form action={accion} className="flex flex-col gap-5">
      <section aria-labelledby="titulo-unidades" className="flex flex-col gap-3 rounded-tarjeta bg-superficie p-5 shadow-tarjeta lg:max-w-3xl">
        <div>
          <h2 id="titulo-unidades" className="text-lg font-semibold">
            Consumo de cada unidad
          </h2>
          <p className="text-sm text-tinta-3">Litros cada 100 km. Se usa en los viajes sin ruta cargada o sin litros para esa ruta.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {unidades.map((u) => (
            <label key={u.id} className="flex flex-col gap-1">
              <span className="text-sm font-medium text-tinta-2">{u.nombre}</span>
              <span className="flex items-center gap-2">
                <input name={`u:${u.id}`} inputMode="decimal" defaultValue={numero(u.litros_cada_100km)} placeholder="35" aria-label={`Litros cada 100 km de ${u.nombre}`} className={`${campo} tabular-nums`} />
                <span className="text-sm whitespace-nowrap text-tinta-3">L/100 km</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section aria-labelledby="titulo-rutas" className="flex flex-col gap-3 rounded-tarjeta bg-superficie p-5 shadow-tarjeta">
        <div>
          <h2 id="titulo-rutas" className="text-lg font-semibold">
            Litros por ruta <span className="font-normal text-tinta-3">(ida y vuelta)</span>
          </h2>
          <p className="text-sm text-tinta-3">
            Lo que gasta cada unidad en la ruta completa, contando la vuelta. Es lo más preciso: si está, manda sobre el consumo cada 100 km.
          </p>
        </div>
        {rutas.length === 0 ? (
          <p className="text-base text-tinta-3">No hay rutas activas. Cargalas en Configuración → Tarifas.</p>
        ) : (
          <div className="flex flex-col divide-y divide-borde">
            <div className="hidden gap-3 pb-2 text-sm font-medium text-tinta-3 lg:grid" style={columnas} aria-hidden="true">
              <span>Ruta</span>
              {unidades.map((u) => (
                <span key={u.id}>{u.nombre}</span>
              ))}
            </div>
            {rutas.map((r) => (
              <div key={r.id} role="group" aria-label={`${r.origen} → ${r.destino}`} className="flex flex-col gap-2 py-3 lg:grid lg:items-center lg:gap-3" style={columnas}>
                <span className="font-medium text-tinta">
                  {r.origen} → {r.destino}
                  <span className="ml-1 text-sm font-normal text-tinta-3">· {r.km.toLocaleString("es-AR")} km</span>
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:contents">
                  {unidades.map((u) => {
                    const sugerido = u.litros_cada_100km ? Math.round((r.km * 2 * u.litros_cada_100km) / 100) : null;
                    return (
                      <label key={u.id} className="flex flex-col gap-1">
                        <span className="text-sm text-tinta-3 lg:sr-only">{u.nombre}</span>
                        <input
                          name={`r:${r.id}:${u.id}`}
                          inputMode="decimal"
                          defaultValue={numero(litros[`${r.id}:${u.id}`])}
                          placeholder={sugerido ? `≈ ${sugerido.toLocaleString("es-AR")}` : "Litros"}
                          aria-label={`Litros ida y vuelta de ${r.origen} a ${r.destino} en ${u.nombre}`}
                          className={`${campo} tabular-nums`}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="titulo-semaforo" className="flex flex-col gap-3 rounded-tarjeta bg-superficie p-5 shadow-tarjeta lg:max-w-3xl">
        <div>
          <h2 id="titulo-semaforo" className="text-lg font-semibold">
            Semáforo
          </h2>
          <p className="text-sm text-tinta-3">Cuánto más de lo esperado se tolera antes de avisar.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-tinta-2">🟡 Amarillo desde más de</span>
            <span className="flex items-center gap-2">
              <input name="amarillo" type="number" inputMode="numeric" min={1} max={100} required defaultValue={umbrales.amarillo} className={`${campo} tabular-nums`} />
              <span className="text-base text-tinta-3">%</span>
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-tinta-2">🔴 Rojo desde más de</span>
            <span className="flex items-center gap-2">
              <input name="rojo" type="number" inputMode="numeric" min={2} max={200} required defaultValue={umbrales.rojo} className={`${campo} tabular-nums`} />
              <span className="text-base text-tinta-3">%</span>
            </span>
          </label>
        </div>
        <p className="text-sm text-tinta-3">Al dueño le llega un aviso en Inicio cuando la misma unidad o el mismo chofer da rojo en 2 viajes seguidos.</p>
      </section>

      <div className="flex flex-col gap-3 lg:max-w-3xl">
        <ErrorForm error={estado.error} />
        <button type="submit" disabled={enviando} className="h-14 rounded-xl bg-sky-700 text-lg font-semibold text-white active:bg-sky-800 disabled:opacity-60">
          {enviando ? "Guardando…" : "Guardar consumo"}
        </button>
      </div>
    </form>
  );
}
