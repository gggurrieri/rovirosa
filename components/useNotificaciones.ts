"use client";

import { useCallback, useEffect, useState } from "react";
import { desuscribir, suscribir } from "@/app/(app)/mas/notificaciones/actions";
import { sistemaDe } from "@/lib/bloqueo";
import { soportePush, type SoportePush } from "@/lib/notificaciones";

/**
 * Estado de las notificaciones en ESTE navegador:
 * - cargando: todavía no sabemos (el service worker tarda un instante).
 * - no / iphone_sin_instalar: no se puede (o falta instalar la app en el iPhone).
 * - denegado: el usuario las bloqueó; hay que habilitarlas en el celular.
 * - inactivo: se puede activar.  - activo: este navegador recibe avisos.
 */
export type EstadoPush = "cargando" | Exclude<SoportePush, "si"> | "denegado" | "inactivo" | "activo";

const instalada = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function detectarSoporte(): SoportePush {
  const tienePush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  return soportePush({ tienePush, esIOS: sistemaDe(navigator.userAgent) === "ios", instalada: instalada() });
}

/** La clave pública VAPID viene en base64url; el navegador la quiere en bytes. */
function bytesDeClave(base64url: string): Uint8Array<ArrayBuffer> {
  const relleno = "=".repeat((4 - (base64url.length % 4)) % 4);
  const binario = atob((base64url + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(binario.length));
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

async function suscripcionActual(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/**
 * Al cerrar sesión: este navegador deja de estar suscripto y devuelve su endpoint (o null) para
 * darlo de baja también en la base. Nunca frena el cierre de sesión.
 */
export async function soltarEsteNavegador(): Promise<string | null> {
  try {
    if (!("serviceWorker" in navigator)) return null;
    const sub = await suscripcionActual();
    if (!sub) return null;
    await sub.unsubscribe().catch(() => {});
    return sub.endpoint;
  } catch {
    return null;
  }
}

/**
 * @param activos endpoints que la base tiene activos para este usuario: si este navegador tiene una
 *   suscripción que no está en la lista (otro usuario la usó, o se dio de baja), cuenta como inactivo.
 */
export function useNotificaciones(activos: string[]) {
  const [estado, setEstado] = useState<EstadoPush>("cargando");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const clave = activos.join("\n");

  useEffect(() => {
    let vivo = true;
    (async () => {
      const soporte = detectarSoporte();
      if (soporte !== "si") return vivo && setEstado(soporte);
      if (Notification.permission === "denied") return vivo && setEstado("denegado");
      const sub = await suscripcionActual().catch(() => null);
      if (!vivo) return;
      setEndpoint(sub?.endpoint ?? null);
      setEstado(sub && clave.split("\n").includes(sub.endpoint) && Notification.permission === "granted" ? "activo" : "inactivo");
    })();
    return () => {
      vivo = false;
    };
  }, [clave]);

  const activar = useCallback(async (): Promise<boolean> => {
    setError(null);
    const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!publica) {
      setError("Las notificaciones todavía no están configuradas en TrakRoad.");
      return false;
    }
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") {
        setEstado(permiso === "denied" ? "denegado" : "inactivo");
        return false;
      }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesDeClave(publica) }));
      const r = await suscribir(sub.toJSON(), navigator.userAgent);
      if (!r.ok) {
        setError(r.error);
        return false;
      }
      setEndpoint(sub.endpoint);
      setEstado("activo");
      return true;
    } catch {
      setError("No se pudieron activar. Revisá la conexión y probá de nuevo.");
      return false;
    }
  }, []);

  const desactivar = useCallback(async () => {
    setError(null);
    const sub = await suscripcionActual().catch(() => null);
    const ep = sub?.endpoint ?? endpoint;
    if (ep) {
      const r = await desuscribir(ep);
      if (!r.ok) return setError(r.error);
    }
    await sub?.unsubscribe().catch(() => {});
    setEndpoint(null);
    setEstado("inactivo");
  }, [endpoint]);

  return { estado, endpoint, error, activar, desactivar };
}
