"use client";

import { useSyncExternalStore } from "react";
import { ItemMenu } from "@/components/ui";

const nada = () => () => {};

/** "Instalá la app" en Más. Si ya se abrió desde el ícono instalado, no aparece. */
export function EnlaceInstalar() {
  const instalada = useSyncExternalStore(
    nada,
    () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    () => false,
  );
  if (instalada) return null;
  return <ItemMenu href="/mas/instalar" icono="📲" titulo="Instalá la app" detalle="Con su ícono en el celular" />;
}
