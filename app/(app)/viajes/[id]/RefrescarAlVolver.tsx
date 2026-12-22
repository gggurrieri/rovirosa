"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Al volver a la pestaña (de WhatsApp o del mail), un solo refresco para ver el estado de las
 * constancias al día. Uno por página: visibilitychange y focus llegan juntos y se juntan en uno
 * (espera corta), y no se refresca de nuevo antes de 3 s.
 */
export function RefrescarAlVolver() {
  const router = useRouter();
  useEffect(() => {
    let espera: number | undefined;
    let ultimo = Date.now();
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(espera);
      espera = window.setTimeout(() => {
        if (Date.now() - ultimo < 3000) return;
        ultimo = Date.now();
        router.refresh();
      }, 300);
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      window.clearTimeout(espera);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, [router]);
  return null;
}
