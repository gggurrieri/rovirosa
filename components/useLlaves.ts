"use client";

import { useSyncExternalStore } from "react";
import { nombreDesbloqueo, type Sistema, sistemaDe } from "@/lib/bloqueo";

/**
 * ¿El equipo tiene Face ID, huella o similar para usar llaves de acceso? El navegador lo
 * responde de forma asíncrona: se pregunta una vez y se avisa a quien esté escuchando.
 */
let plataforma: boolean | null = null;
const oyentes = new Set<() => void>();
function preguntarPlataforma() {
  if (plataforma !== null || typeof window === "undefined") return;
  plataforma = false;
  const PKC = window.PublicKeyCredential;
  if (typeof PKC !== "function" || typeof PKC.isUserVerifyingPlatformAuthenticatorAvailable !== "function") return;
  PKC.isUserVerifyingPlatformAuthenticatorAvailable()
    .then((si) => {
      plataforma = si;
      oyentes.forEach((o) => o());
    })
    .catch(() => {});
}
function escucharPlataforma(avisar: () => void) {
  oyentes.add(avisar);
  preguntarPlataforma();
  return () => oyentes.delete(avisar);
}

const nada = () => () => {};

/** Datos del equipo que solo existen en el navegador (en el servidor: sin llaves, "llave de acceso"). */
export function useEquipo(): { soporta: boolean; sistema: Sistema; desbloqueo: string } {
  const soporta = useSyncExternalStore(escucharPlataforma, () => plataforma === true, () => false);
  const sistema = useSyncExternalStore(nada, () => sistemaDe(navigator.userAgent), () => "otro" as Sistema);
  return { soporta, sistema, desbloqueo: nombreDesbloqueo(sistema) };
}

/** localStorage puede fallar (modo privado, datos bloqueados): nunca rompe la app. */
export const almacen = {
  leer(clave: string): string | null {
    try {
      return localStorage.getItem(clave);
    } catch {
      return null;
    }
  },
  guardar(clave: string, valor: string) {
    try {
      localStorage.setItem(clave, valor);
    } catch {}
  },
  borrar(clave: string) {
    try {
      localStorage.removeItem(clave);
    } catch {}
  },
};
