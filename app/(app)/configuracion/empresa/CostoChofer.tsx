"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { claseBoton } from "@/components/ui/Boton";
import { formatearPlata } from "@/lib/formato";
import { MODOS_CHOFER, textoCostoChofer, type CostoChofer as Costo, type ModoChofer } from "@/lib/ganancia";
import { guardarCostoChofer } from "../actions";
import { campo, ErrorForm } from "../componentes";

const textoInicial = (c: Costo) =>
  c.modo === "ninguno" ? "" : c.modo === "porcentaje" ? new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(c.valor / 100) : formatearPlata(c.valor).replace(/^\$\s/, "");

/** Cómo se le paga al chofer: se descuenta en la ganancia de cada viaje. */
export function CostoChofer({ actual }: { actual: Costo }) {
  const router = useRouter();
  const [modo, setModo] = useState<ModoChofer>(actual.modo);
  const [texto, setTexto] = useState(textoInicial(actual));
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [guardando, iniciar] = useTransition();
  const conValor = modo !== "ninguno";

  return (
    <section id="chofer" aria-label="Pago del chofer" className="flex scroll-mt-20 flex-col gap-3 rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      <div>
        <h2 className="text-lg font-semibold">🧑‍✈️ Pago del chofer</h2>
        <p className="text-sm text-tinta-3">Se descuenta en la ganancia de cada viaje. Ahora: {textoCostoChofer(actual)}.</p>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          setGuardado(false);
          iniciar(async () => {
            const r = await guardarCostoChofer(modo, texto);
            if (r.ok) {
              setGuardado(true);
              router.refresh();
            } else setError(r.error);
          });
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Cómo se le paga al chofer</legend>
          {MODOS_CHOFER.map((m) => (
            <label key={m.modo} className="flex min-h-toque items-start gap-3 text-base">
              <input
                type="radio"
                name="modo"
                value={m.modo}
                checked={modo === m.modo}
                onChange={() => {
                  setModo(m.modo);
                  setGuardado(false);
                  if (m.modo !== actual.modo) setTexto("");
                  else setTexto(textoInicial(actual));
                }}
                className="mt-1 h-6 w-6 shrink-0 accent-primario"
              />
              <span>
                {m.titulo}
                <span className="block text-sm text-tinta-3">{m.ayuda}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {conValor && (
          <label className="flex flex-col gap-1">
            <span className="text-sm text-slate-600">{modo === "porcentaje" ? "Porcentaje del precio" : modo === "por_dia" ? "Monto por día ($)" : "Monto por viaje ($)"}</span>
            <span className="flex items-center gap-2">
              <input
                name="valor"
                inputMode="decimal"
                autoComplete="off"
                required
                value={texto}
                onChange={(e) => {
                  setTexto(e.target.value);
                  setGuardado(false);
                }}
                placeholder={modo === "porcentaje" ? "12,5" : "150.000"}
                className={`${campo} w-40`}
              />
              {modo === "porcentaje" && <span className="text-base">%</span>}
            </span>
          </label>
        )}
        <p className="text-sm text-tinta-3">Los viajes sin chofer asignado (los maneja el dueño) no descuentan nada.</p>
        <ErrorForm error={error} />
        {guardado && (
          <p role="status" className="text-sm font-medium text-emerald-800">
            ✅ Guardado. La ganancia de los viajes ya usa este valor.
          </p>
        )}
        <button type="submit" disabled={guardando} className={`${claseBoton()} self-start`}>
          {guardando ? "Guardando…" : "Guardar pago del chofer"}
        </button>
      </form>
    </section>
  );
}
