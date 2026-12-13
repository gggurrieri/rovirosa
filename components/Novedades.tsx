"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { marcarNovedadVista } from "@/app/(app)/acciones-novedades";
import type { Funcion } from "@/lib/funciones";
import { novedadDeRuta } from "@/lib/novedades";

const Contexto = createContext<readonly Funcion[]>([]);

/** Las funciones nuevas que esta persona todavía no vio. */
export function useNovedades(): readonly Funcion[] {
  return useContext(Contexto);
}

/**
 * Guarda las novedades de quien entró (vienen del servidor una vez, con el layout) y, al llegar a
 * la sección de una, la saca en el momento y le avisa a la base para que no vuelva a aparecer.
 */
export function ProveedorNovedades({ inicial, children }: { inicial: readonly Funcion[]; children: React.ReactNode }) {
  const ruta = usePathname();
  const vista = novedadDeRuta(inicial, ruta);
  const [vistas, setVistas] = useState<readonly Funcion[]>([]);
  // Se saca en el mismo render en que se entra (sin un cuadro con la marca de más).
  if (vista && !vistas.includes(vista)) setVistas([...vistas, vista]);
  const avisadas = useRef(new Set<Funcion>());

  useEffect(() => {
    if (!vista || avisadas.current.has(vista)) return;
    avisadas.current.add(vista);
    // Si falla, la marca vuelve la próxima vez que cargue la app: no hay nada que mostrar.
    marcarNovedadVista(vista).catch(() => {});
  }, [vista]);

  const nuevas = useMemo(() => inicial.filter((f) => !vistas.includes(f)), [inicial, vistas]);
  return <Contexto.Provider value={nuevas}>{children}</Contexto.Provider>;
}

/** Para el menú lateral, que es angosto: solo el ✨ (el lector de pantalla dice «Nuevo»). */
export function DestelloNuevo({ className = "" }: { className?: string }) {
  return (
    <span title="Nuevo" className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm ${className}`}>
      <span aria-hidden="true">✨</span>
      <span className="sr-only">Nuevo</span>
    </span>
  );
}

/** Un puntito para cuando no hay lugar para la palabra (menú achicado, barra del celular). El color del borde va en className, el del fondo de atrás. */
export function PuntoNuevo({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ${className}`} />;
}
