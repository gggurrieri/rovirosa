"use client";

import { useState, useSyncExternalStore } from "react";
import { type AvisoVigente, claveCerrado } from "@/lib/avisos";

const ESTILO: Record<AvisoVigente["tono"], { clase: string; icono: string }> = {
  info: { clase: "bg-primario-suave text-primario-fuerte", icono: "ℹ️" },
  advertencia: { clase: "bg-advertencia-suave text-advertencia-fuerte", icono: "⚠️" },
  urgente: { clase: "bg-peligro-suave text-peligro-fuerte", icono: "🔴" },
};

const sinSuscripcion = () => () => {};

function cerradoAntes(id: string): boolean {
  try {
    return localStorage.getItem(claveCerrado(id)) === "1";
  } catch {
    return false;
  }
}

/**
 * Avisos de TrakRoad (los publica soporte) arriba de cada pantalla. Cada persona puede cerrarlos;
 * se recuerda en este navegador. Los urgentes no se cierran: se van solos cuando terminan.
 */
export function AvisosSoporte({ avisos }: { avisos: AvisoVigente[] }) {
  const [cerrados, setCerrados] = useState<string[]>([]);
  // Lo que se cerró antes se lee recién en el navegador (en el servidor no hay localStorage).
  const enNavegador = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  const visibles = avisos.filter(
    (a) => !cerrados.includes(a.id) && !(a.tono !== "urgente" && enNavegador && cerradoAntes(a.id)),
  );
  if (!visibles.length) return null;
  const cerrar = (id: string) => {
    try {
      localStorage.setItem(claveCerrado(id), "1");
    } catch {
      // Sin almacenamiento (modo privado): se cierra igual hasta recargar.
    }
    setCerrados((c) => [...c, id]);
  };
  return (
    <section aria-label="Avisos de TrakRoad" className="mb-4 flex flex-col gap-2">
      {visibles.map((a) => (
        <div key={a.id} role={a.tono === "info" ? "status" : "alert"} className={`flex items-start gap-2 rounded-control px-4 py-3 text-base ${ESTILO[a.tono].clase}`}>
          <span aria-hidden="true">{ESTILO[a.tono].icono}</span>
          <p className="min-w-0 flex-1 font-medium break-words">{a.texto}</p>
          {a.tono !== "urgente" && (
            <button
              type="button"
              onClick={() => cerrar(a.id)}
              aria-label="Cerrar aviso"
              className="-my-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-xl leading-none hover:bg-black/5"
            >
              ×
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
