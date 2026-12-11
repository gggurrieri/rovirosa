"use client";

import { useEffect, useState } from "react";
import { CADA_MS, hayVersionNueva, MINIMO_MS } from "@/lib/version";

const ACTUAL = process.env.NEXT_PUBLIC_VERSION;

/**
 * En el celular la app instalada queda abierta días con el JS viejo en memoria (iOS no la cierra).
 * Al volver a la app y cada 15 minutos pregunta la versión publicada; si cambió, ofrece
 * actualizar. Nunca recarga sola: podría haber un formulario a medio cargar.
 */
export function AvisoVersionNueva() {
  const [nueva, setNueva] = useState(false);

  useEffect(() => {
    let ultima = 0;
    const revisar = async () => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < MINIMO_MS) return;
      ultima = Date.now();
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        if (r.ok && hayVersionNueva(ACTUAL, (await r.json()).version)) setNueva(true);
      } catch {} // sin señal: se vuelve a probar en la próxima
    };
    const intervalo = setInterval(revisar, CADA_MS);
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("pageshow", revisar);
    window.addEventListener("focus", revisar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", revisar);
      window.removeEventListener("pageshow", revisar);
      window.removeEventListener("focus", revisar);
    };
  }, []);

  if (!nueva) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-40 px-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] lg:left-60 lg:menu-cerrado:left-16">
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mx-auto flex min-h-toque w-full max-w-md items-center justify-between gap-3 rounded-control bg-tinta px-4 py-2 text-left text-base text-white shadow-[0_4px_14px_rgb(15_23_42/0.35)] active:bg-tinta-2"
      >
        <span className="font-semibold">Versión nueva</span>
        <span className="shrink-0 font-medium text-sky-200">Tocá para actualizar ↻</span>
      </button>
    </div>
  );
}
