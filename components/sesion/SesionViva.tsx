"use client";

import { useEffect } from "react";
import { crearClienteNavegador } from "@/lib/supabase/navegador";

/**
 * Mientras la app está abierta, el celular renueva solo el pase de Supabase antes de que venza
 * (y al volver a la app después de un rato), y guarda las cookies nuevas. Así el servidor casi
 * nunca recibe un pase vencido (si pasa, la guardia muestra "Renovando…" y se arregla solo).
 */
export function SesionViva() {
  useEffect(() => {
    const supabase = crearClienteNavegador(); // arranca la renovación automática
    const alVolver = () => {
      if (document.visibilityState === "visible") void supabase.auth.getSession(); // renueva si venció
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, []);
  return null;
}
