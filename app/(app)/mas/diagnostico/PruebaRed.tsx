"use client";

import { useState } from "react";
import { Boton, Tarjeta } from "@/components/ui";

type Resultado = { red: number; servidor: number; navegacion: number | null };

/** Mediana de 3 intentos: un pico suelto no cambia el resultado. */
async function mediana(fn: () => Promise<unknown>) {
  const tiempos: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    await fn();
    tiempos.push(performance.now() - t0);
  }
  return Math.round(tiempos.sort((a, b) => a - b)[1]);
}

/** Desde el celular: la red sola (un archivo fijo) y la red + el servidor (sin consultar datos). */
export function PruebaRed() {
  const [r, setR] = useState<Resultado | null>(null);
  const [midiendo, setMidiendo] = useState(false);

  async function probar() {
    setMidiendo(true);
    const red = await mediana(() => fetch(`/manifest.webmanifest?t=${Math.random()}`, { cache: "no-store" }));
    const servidor = await mediana(() => fetch("/mas/diagnostico/ping", { cache: "no-store" }));
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    setR({ red, servidor, navegacion: nav ? Math.round(nav.responseEnd - nav.startTime) : null });
    setMidiendo(false);
  }

  return (
    <Tarjeta>
      <h2 className="text-lg font-semibold">Desde tu celular</h2>
      {r && (
        <dl className="mt-3 flex flex-col gap-2 text-base">
          <div className="flex justify-between gap-3"><dt className="text-tinta-2">Red del celular (archivo fijo)</dt><dd className="tabular-nums">{r.red} ms</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-tinta-2">Red + servidor (sin datos)</dt><dd className="tabular-nums">{r.servidor} ms</dd></div>
          {r.navegacion !== null && (
            <div className="flex justify-between gap-3"><dt className="text-tinta-2">Esta pantalla al abrirla</dt><dd className="tabular-nums">{r.navegacion} ms</dd></div>
          )}
        </dl>
      )}
      <Boton onClick={probar} enviando={midiendo} variante="secundario" ancho className="mt-4">
        {r ? "Medir de nuevo" : "Medir la red"}
      </Boton>
    </Tarjeta>
  );
}
