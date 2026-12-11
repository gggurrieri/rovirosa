"use client";

import { cerrarSesion } from "@/app/login/actions";
import { soltarEsteNavegador } from "@/components/useNotificaciones";

/**
 * Formulario de «Cerrar sesión». Antes de salir, este navegador deja de recibir las notificaciones
 * de la cuenta (en una compu compartida no le llegan avisos a la próxima persona).
 */
export function FormCerrarSesion({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <form
      className={className}
      action={async (datos: FormData) => {
        const endpoint = await soltarEsteNavegador();
        if (endpoint) datos.set("endpoint_push", endpoint);
        await cerrarSesion(datos);
      }}
    >
      {children}
    </form>
  );
}
