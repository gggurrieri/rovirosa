"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { guardarCotizacion } from "@/app/(app)/gastos/actions";
import { Boton, estiloCampo } from "@/components/ui";
import { formatearFecha } from "@/lib/formato";
import { MONEDAS } from "@/lib/monedas";

const valorTexto = (v: number) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: 6 }).format(v);

/** Cuántos pesos vale cada moneda. Una moneda sin cotización no aparece para el chofer. */
export function TablaCotizaciones({ actuales }: { actuales: { moneda: string; valor: number; actualizado_en: string }[] }) {
  const router = useRouter();
  const [textos, setTextos] = useState<Record<string, string>>(() => Object.fromEntries(actuales.map((c) => [c.moneda, valorTexto(c.valor)])));
  const [estado, setEstado] = useState<Record<string, { ok: boolean; texto: string }>>({});
  const [guardando, setGuardando] = useState<string | null>(null);
  const [, iniciar] = useTransition();

  function guardar(moneda: string) {
    setGuardando(moneda);
    iniciar(async () => {
      const r = await guardarCotizacion(moneda, textos[moneda] ?? "");
      setGuardando(null);
      setEstado((x) => ({ ...x, [moneda]: r.ok ? { ok: true, texto: "Guardada" } : { ok: false, texto: r.error } }));
      if (r.ok) router.refresh();
    });
  }

  return (
    <ul className="flex flex-col divide-y divide-borde rounded-tarjeta bg-superficie px-4 shadow-tarjeta lg:max-w-2xl">
      {MONEDAS.map((m) => {
        const actual = actuales.find((c) => c.moneda === m.codigo);
        const e = estado[m.codigo];
        return (
          <li key={m.codigo} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-base font-semibold">
                {m.codigo} · {m.nombre}
              </p>
              <p className="text-sm text-tinta-3">{actual ? `Actualizada el ${formatearFecha(actual.actualizado_en)}` : `Sin cotización: el chofer no la ve (${m.pais})`}</p>
              {e && (
                <p role={e.ok ? "status" : "alert"} className={`text-sm font-medium ${e.ok ? "text-exito-fuerte" : "text-peligro"}`}>
                  {e.texto}
                </p>
              )}
            </div>
            <form
              className="flex items-center gap-2"
              onSubmit={(ev) => {
                ev.preventDefault();
                guardar(m.codigo);
              }}
            >
              <span className="text-base text-tinta-2">$</span>
              <input
                inputMode="decimal"
                value={textos[m.codigo] ?? ""}
                onChange={(ev) => setTextos((x) => ({ ...x, [m.codigo]: ev.target.value }))}
                aria-label={`Pesos por 1 ${m.codigo}`}
                placeholder="0"
                className={`${estiloCampo} w-32`}
              />
              <Boton type="submit" tamano="compacto" variante="secundario" enviando={guardando === m.codigo} textoEnviando="…" aria-label={`Guardar cotización de ${m.codigo}`}>
                Guardar
              </Boton>
            </form>
          </li>
        );
      })}
    </ul>
  );
}
