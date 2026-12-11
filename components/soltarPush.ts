"use client";

/**
 * Al cerrar sesión: este navegador deja de estar suscripto y devuelve su endpoint (o null) para
 * darlo de baja también en la base. Nunca frena el cierre de sesión.
 */
export async function soltarEsteNavegador(): Promise<string | null> {
  try {
    if (!("serviceWorker" in navigator)) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (!sub) return null;
    await sub.unsubscribe().catch(() => {});
    return sub.endpoint;
  } catch {
    return null;
  }
}
