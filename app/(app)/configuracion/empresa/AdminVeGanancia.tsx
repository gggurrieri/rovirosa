"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorFormulario } from "@/components/ui";
import { Interruptor } from "@/components/ui/Interruptor";
import { guardarAdminVeGanancia } from "../actions";

/** Si el administrativo ve la ganancia y el margen (viaje y Métricas). Viene apagado. Solo el dueño. */
export function AdminVeGanancia({ activo }: { activo: boolean }) {
  const router = useRouter();
  const [valor, setValor] = useState(activo);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [guardando, iniciar] = useTransition();

  return (
    <section id="ganancia" aria-label="Quién ve la ganancia" className="flex scroll-mt-20 flex-col gap-2 rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      <h2 className="text-lg font-semibold">🔒 Quién ve la ganancia</h2>
      <Interruptor
        titulo="El administrativo ve la ganancia"
        detalle={
          valor
            ? "Ve la ganancia y el margen de cada viaje y del mes en Métricas, igual que el dueño."
            : "Solo el dueño ve la ganancia y el margen. El administrativo sigue viendo precios, cobros y gastos."
        }
        activo={valor}
        deshabilitado={guardando}
        onCambiar={(nuevo) => {
          setValor(nuevo);
          setError(null);
          setGuardado(false);
          iniciar(async () => {
            const r = await guardarAdminVeGanancia(nuevo);
            if (r.ok) {
              setGuardado(true);
              router.refresh();
            } else {
              setValor(!nuevo);
              setError(r.error);
            }
          });
        }}
      />
      {guardado && (
        <p role="status" className="text-sm font-medium text-exito-fuerte">
          ✅ Guardado.
        </p>
      )}
      <ErrorFormulario error={error} />
    </section>
  );
}
