"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cargarGasto } from "@/app/(app)/gastos/actions";
import { FormularioGasto } from "@/components/gastos/FormularioGasto";
import { Aviso, Boton } from "@/components/ui";
import { formatearPlata } from "@/lib/formato";
import { nombreTipo } from "@/lib/gastos";

/** La oficina carga un gasto del viaje (por ejemplo, un ticket que el chofer trajo en papel). */
export function CargarGasto({ viajeId, salida, hoy }: { viajeId: string; salida: string; hoy: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {aviso && <Aviso>{aviso}</Aviso>}
      {abierto ? (
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <FormularioGasto
            hoy={hoy}
            salida={salida}
            registrar={(d) => cargarGasto(viajeId, d)}
            alGuardar={(g) => {
              setAbierto(false);
              setAviso(`${nombreTipo(g.tipo)} de ${formatearPlata(g.monto_centavos)} guardado.`);
              router.refresh();
            }}
            cancelar={() => setAbierto(false)}
          />
        </div>
      ) : (
        <Boton
          variante="secundario"
          className="lg:self-start"
          onClick={() => {
            setAbierto(true);
            setAviso(null);
          }}
        >
          + Cargar gasto
        </Boton>
      )}
    </div>
  );
}
