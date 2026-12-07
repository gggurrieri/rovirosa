"use client";

import { useEffect } from "react";
import { Girando } from "./Girando";

/**
 * La app está bloqueada por inactividad: el servidor no mandó el contenido. Se va a la pantalla
 * de Face ID y, al desbloquear, vuelve a esta misma dirección.
 */
export function IrADesbloquear() {
  useEffect(() => {
    const volver = `${window.location.pathname}${window.location.search}`;
    window.location.replace(`/desbloquear?volver=${encodeURIComponent(volver)}`);
  }, []);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-2xl font-bold text-slate-900">TrakRoad</p>
      <p role="status" className="flex items-center gap-3 text-lg text-slate-600">
        <Girando className="text-sky-700" />
        🔒 Bloqueada. Abriendo Face ID…
      </p>
    </main>
  );
}
