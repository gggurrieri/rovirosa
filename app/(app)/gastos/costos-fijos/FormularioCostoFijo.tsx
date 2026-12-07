"use client";

import { useActionState, useState } from "react";
import { CampoPlata } from "@/components/CampoPlata";
import { Boton, Campo, ErrorFormulario, estiloCampo, Opciones } from "@/components/ui";
import { SUGERIDOS } from "@/lib/costos-fijos";
import { agregarCostoFijo, type EstadoCosto } from "./actions";

const inicial: EstadoCosto = { error: null };

/** Alta de un costo: lo mínimo a la vista; por defecto mensual, en pesos, de toda la empresa y desde este mes. */
export function FormularioCostoFijo({
  unidades,
  meses,
  mesActual,
}: {
  unidades: { id: string; nombre: string }[];
  meses: { valor: string; texto: string }[];
  mesActual: string;
}) {
  const [estado, accion, enviando] = useActionState(agregarCostoFijo, inicial);
  const [nombre, setNombre] = useState("");
  const [moneda, setMoneda] = useState<"ARS" | "USD">("ARS");
  const [frecuencia, setFrecuencia] = useState<"mensual" | "anual">("mensual");

  return (
    <form action={accion} aria-label="Agregar un costo fijo" className="flex flex-col gap-4 rounded-tarjeta bg-superficie p-4 shadow-tarjeta lg:p-5">
      <h2 className="text-lg font-semibold">Agregar un costo</h2>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Sugeridos">
          {SUGERIDOS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setNombre(s)}
              aria-pressed={nombre === s}
              className="inline-flex min-h-toque items-center rounded-full border border-borde-campo bg-superficie px-4 text-base font-medium text-tinta-2 aria-pressed:border-primario aria-pressed:bg-primario aria-pressed:text-white"
            >
              {s}
            </button>
          ))}
        </div>
        <Campo etiqueta="Qué es">
          {(a11y) => (
            <input {...a11y} name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="Por ejemplo, Seguro" className={estiloCampo} />
          )}
        </Campo>
      </div>

      <div className="flex flex-col gap-1">
        <Campo etiqueta={frecuencia === "anual" ? "Cuánto por año" : "Cuánto por mes"} ayuda={frecuencia === "anual" ? "Se reparte en 12 meses." : undefined}>
          {(a11y) => (
            <div className="flex gap-2">
              <CampoPlata {...a11y} name="monto" placeholder="0" className={`${estiloCampo} min-w-0 flex-1 tabular-nums`} />
              <div className="flex shrink-0 overflow-hidden rounded-control border border-borde-campo bg-superficie" role="radiogroup" aria-label="Moneda">
                {(["ARS", "USD"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={moneda === m}
                    onClick={() => setMoneda(m)}
                    className={`min-h-toque w-14 text-base font-semibold ${moneda === m ? "bg-primario text-white" : "text-tinta-2"}`}
                  >
                    {m === "ARS" ? "$" : "US$"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Campo>
        <input type="hidden" name="moneda" value={moneda} />
      </div>

      <Opciones
        nombre="frecuencia"
        etiqueta="Se paga"
        valor={frecuencia}
        onCambio={(v) => setFrecuencia(v)}
        opciones={[
          { valor: "mensual", texto: "Por mes" },
          { valor: "anual", texto: "Por año" },
        ]}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <Campo etiqueta="De qué unidad">
          {(a11y) => (
            <select {...a11y} name="unidad_id" defaultValue="" className={estiloCampo}>
              <option value="">Toda la empresa</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Desde qué mes">
          {(a11y) => (
            <select {...a11y} name="desde" defaultValue={mesActual} className={estiloCampo}>
              {meses.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.texto}
                </option>
              ))}
            </select>
          )}
        </Campo>
      </div>

      <ErrorFormulario error={estado.error} />
      <Boton type="submit" enviando={enviando} textoEnviando="Guardando…" ancho>
        Agregar costo
      </Boton>
    </form>
  );
}
