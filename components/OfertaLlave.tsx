"use client";

import { useState, useSyncExternalStore } from "react";
import { activarLlave } from "@/components/activarLlave";
import { almacen, useEquipo } from "@/components/useLlaves";
import { claveLlave, claveOfertaLlave, debeOfrecerLlave } from "@/lib/bloqueo";

const nada = () => () => {};

/** Después de entrar con contraseña: "¿Querés entrar con Face ID la próxima vez?" (un toque). */
export function OfertaLlave({ userId, autenticadoEn }: { userId: string; autenticadoEn: number | null }) {
  const { soporta, desbloqueo } = useEquipo();
  const corresponde = useSyncExternalStore(
    nada,
    () => {
      const ahoraNo = almacen.leer(claveOfertaLlave(userId));
      return !almacen.leer(claveLlave(userId)) && debeOfrecerLlave(ahoraNo ? Number(ahoraNo) : null, Date.now());
    },
    () => false,
  );
  const [estado, setEstado] = useState<"oferta" | "activando" | "listo" | "cerrado">("oferta");
  const [error, setError] = useState<string | null>(null);
  if (!soporta || (!corresponde && estado === "oferta") || estado === "cerrado") return null;

  if (estado === "listo") {
    return (
      <div role="status" className="mb-5 flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 p-4 text-base text-emerald-900">
        <span>✅ Listo. La próxima vez entrás con {desbloqueo}.</span>
        <button type="button" onClick={() => setEstado("cerrado")} className="min-h-11 px-2 text-sm font-medium">
          Cerrar
        </button>
      </div>
    );
  }

  async function activar() {
    // Si la pantalla quedó abierta mucho tiempo, ya no se ofrece acá: desde Más pide la contraseña
    if (autenticadoEn === null || Date.now() / 1000 - autenticadoEn > 900) {
      setError("Pasó un rato desde que entraste: activalo desde Más → Face ID y bloqueo (te pide la contraseña).");
      return;
    }
    setEstado("activando");
    setError(null);
    const r = await activarLlave(userId);
    if (r.ok) setEstado("listo");
    else {
      setEstado("oferta");
      setError(r.error);
    }
  }

  return (
    <section aria-label="Activar Face ID" className="mb-5 rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-base font-semibold">🔐 ¿Querés entrar con {desbloqueo} la próxima vez?</p>
      <p className="mt-1 text-sm text-slate-600">Sin escribir la contraseña. Lo reconoce tu equipo: TrakRoad no guarda tu cara ni tu huella.</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={activar}
          disabled={estado === "activando"}
          className="h-12 flex-1 rounded-xl bg-sky-700 text-base font-semibold text-white active:bg-sky-800 disabled:opacity-60"
        >
          {estado === "activando" ? "Esperando…" : `Activar ${desbloqueo}`}
        </button>
        <button
          type="button"
          onClick={() => {
            almacen.guardar(claveOfertaLlave(userId), String(Date.now()));
            setEstado("cerrado");
          }}
          className="h-12 rounded-xl border border-borde-campo px-4 text-base font-medium text-slate-700"
        >
          Ahora no
        </button>
      </div>
    </section>
  );
}
