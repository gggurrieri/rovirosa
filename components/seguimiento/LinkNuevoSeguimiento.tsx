"use client";

import { useActionState, useState } from "react";
import { type EstadoSeguimientoAccion, linkNuevoSeguimiento } from "@/app/(app)/clientes/actions-seguimiento";
import { Aviso, Boton } from "@/components/ui";

/** «🔄 Link nuevo» con confirmación en la misma pantalla: el link que se mandó antes deja de andar. */
export function LinkNuevoSeguimiento({ clienteId, cliente }: { clienteId: string; cliente: string }) {
  const [estado, accion, enviando] = useActionState<EstadoSeguimientoAccion, FormData>(linkNuevoSeguimiento, { error: null });
  const [confirmando, setConfirmando] = useState(false);
  // Hecho: queda el aviso (otro «Link nuevo» recién al volver a abrir la ficha).
  if (estado.listo) return <Aviso>Listo, hay un link nuevo. Mandáselo con «Mandar seguimiento».</Aviso>;
  if (confirmando) {
    return (
      <form
        action={accion}
        aria-label="Hacer un link nuevo de seguimiento"
        className="flex flex-col gap-3 rounded-control bg-advertencia-suave p-4 text-advertencia-tinta"
      >
        <input type="hidden" name="cliente_id" value={clienteId} />
        <p className="text-base font-semibold break-words">¿Hacer un link nuevo para {cliente}?</p>
        <p className="text-base">El link que le mandaste antes deja de andar: si lo abre, va a ver «Este link ya no está disponible». Después mandale el nuevo.</p>
        {estado.error && (
          <p role="alert" className="text-sm font-medium text-peligro">
            {estado.error}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-end">
          <Boton type="submit" variante="principal" enviando={enviando} textoEnviando="Haciendo link nuevo…">
            Hacer link nuevo
          </Boton>
          <Boton variante="secundario" onClick={() => setConfirmando(false)} disabled={enviando}>
            No
          </Boton>
        </div>
      </form>
    );
  }
  return (
    <Boton variante="texto" tamano="compacto" className="-ml-3 self-start" onClick={() => setConfirmando(true)}>
      <span aria-hidden="true">🔄</span> Link nuevo
    </Boton>
  );
}
