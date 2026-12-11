"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { almacen } from "@/components/useLlaves";
import { useNotificaciones } from "@/components/useNotificaciones";
import { claveLlave, claveOfertaLlave, debeOfrecerLlave } from "@/lib/bloqueo";

const nada = () => () => {};
export const claveOfertaNotificaciones = (userId: string) => `trakroad_oferta_notif:${userId}`;

/**
 * En Inicio: «¿Querés que te avisemos cuando te deben plata?» (un toque). Solo si este navegador
 * puede y todavía no se preguntó; «Ahora no» la esconde 30 días. Nunca junto con la de Face ID.
 */
export function OfertaNotificaciones({ userId, conOfertaLlave, esDueno }: { userId: string; conOfertaLlave: boolean; esDueno: boolean }) {
  const enInicio = usePathname() === "/";
  const { estado, error, activar } = useNotificaciones([]);
  const corresponde = useSyncExternalStore(
    nada,
    () => {
      if (typeof Notification === "undefined" || Notification.permission !== "default") return false;
      const ahoraNo = almacen.leer(claveOfertaNotificaciones(userId));
      // Si arriba se ofrece Face ID (sin llave y sin «Ahora no» reciente), esta espera a la próxima.
      const ahoraNoLlave = almacen.leer(claveOfertaLlave(userId));
      if (conOfertaLlave && !almacen.leer(claveLlave(userId)) && debeOfrecerLlave(ahoraNoLlave ? Number(ahoraNoLlave) : null, Date.now())) return false;
      return debeOfrecerLlave(ahoraNo ? Number(ahoraNo) : null, Date.now());
    },
    () => false,
  );
  const [paso, setPaso] = useState<"oferta" | "activando" | "listo" | "cerrado">("oferta");

  if (!enInicio || paso === "cerrado") return null;
  if (paso === "listo")
    return (
      <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-tarjeta bg-exito-suave p-4 text-base text-exito-fuerte">
        <span>✅ Listo. Elegí qué avisarte en <Link href="/mas/notificaciones" className="font-semibold underline">Más → Notificaciones</Link>.</span>
        <button type="button" onClick={() => setPaso("cerrado")} className="min-h-11 px-2 text-sm font-medium">
          Cerrar
        </button>
      </div>
    );
  if (!corresponde || estado !== "inactivo") return null;

  return (
    <section aria-label="Activar notificaciones" className="mb-5 rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      {/* El administrativo arranca sin el resumen de plata (lo prende en Más → Notificaciones). */}
      <p className="text-base font-semibold text-tinta">{esDueno ? "🔔 ¿Querés que te avisemos cuando te deben plata?" : "🔔 ¿Querés que te avisemos de los viajes de mañana?"}</p>
      <p className="mt-1 text-sm text-tinta-3">{esDueno ? "Un resumen a las 9 y los viajes del día siguiente." : "A las 19, los viajes que salen al día siguiente."}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-peligro-fuerte">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={paso === "activando"}
          onClick={async () => {
            setPaso("activando");
            const ok = await activar();
            if (ok) setPaso("listo");
            else {
              setPaso("oferta");
              almacen.guardar(claveOfertaNotificaciones(userId), String(Date.now()));
            }
          }}
          className="h-12 flex-1 rounded-control bg-primario text-base font-semibold text-white active:bg-primario-fuerte disabled:opacity-60"
        >
          {paso === "activando" ? "Esperando permiso…" : "Activar"}
        </button>
        <button
          type="button"
          onClick={() => {
            almacen.guardar(claveOfertaNotificaciones(userId), String(Date.now()));
            setPaso("cerrado");
          }}
          className="h-12 rounded-control border border-borde-campo px-4 text-base font-medium text-tinta-2"
        >
          Ahora no
        </button>
      </div>
    </section>
  );
}
