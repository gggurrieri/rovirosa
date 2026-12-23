"use client";

import { useState, useTransition } from "react";
import { publicarSalida } from "@/app/(app)/pedidos/actions";
import { Aviso } from "@/components/ui";
import { Interruptor } from "@/components/ui/Interruptor";
import { AYUDA_PUBLICAR } from "@/lib/salidas";

/** «Mostrar en próximas salidas»: se guarda al tocar; si falla, vuelve a como estaba. */
export function InterruptorPublicar({ viajeId, inicial }: { viajeId: string; inicial: boolean }) {
  const [activo, setActivo] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [guardando, empezar] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <Interruptor
        titulo="Mostrar en próximas salidas"
        detalle={AYUDA_PUBLICAR}
        activo={activo}
        deshabilitado={guardando}
        onCambiar={(v) => {
          setActivo(v);
          setError(null);
          empezar(async () => {
            const r = await publicarSalida(viajeId, v).catch(() => ({ ok: false, error: "No se pudo guardar. Revisá la conexión y probá de nuevo." }));
            if (!r.ok) {
              setActivo(!v);
              setError(r.error ?? "No se pudo guardar.");
            }
          });
        }}
      />
      {error && <Aviso tono="error">{error}</Aviso>}
    </div>
  );
}
