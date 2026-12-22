"use client";

import { useState, useTransition } from "react";
import { MenuMas } from "@/components/MenuMas";
import { anularConstancia, renovarLinkConstancia } from "./entregar/actions";

/**
 * Una constancia de la lista: sus datos (children), renovar el link si venció y, en el menú ⋯,
 * anularla si se cargó mal (con motivo, confirmando en la misma pantalla).
 */
export function AccionesConstancia({
  viajeId,
  id,
  numero,
  linkVigente,
  anulable,
  children,
}: {
  viajeId: string;
  id: string;
  numero: number;
  linkVigente: boolean;
  anulable: boolean;
  children: React.ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, empezar] = useTransition();

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">{children}</div>
        {anulable && (
          <MenuMas etiqueta={`Más opciones de la constancia N° ${numero}`} className="-mt-2 -mr-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setConfirmando(true);
              }}
              className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-base font-medium text-peligro hover:bg-peligro-suave"
            >
              Anular constancia…
            </button>
          </MenuMas>
        )}
      </div>
      {!linkVigente && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => empezar(async () => setError((await renovarLinkConstancia(viajeId, id)).error))}
          className="flex min-h-toque items-center self-start text-sm font-medium text-primario disabled:opacity-60"
        >
          🔄 Link nuevo para el cliente
        </button>
      )}
      {confirmando && anulable && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const motivo = String(new FormData(e.currentTarget).get("motivo") ?? "");
            empezar(async () => {
              const r = await anularConstancia(viajeId, id, motivo);
              setError(r.error);
              if (!r.error) setConfirmando(false);
            });
          }}
          className="mt-2 flex flex-col gap-3 rounded-tarjeta bg-peligro-suave p-4"
        >
          <p className="text-base font-semibold text-peligro-tinta">¿Anular la constancia N° {numero}?</p>
          <p className="text-base text-peligro-fuerte">Sus autos vuelven a quedar sin entregar. No se borra: queda anulada con el motivo.</p>
          <label className="flex flex-col gap-1">
            <span className="text-base font-medium text-peligro-tinta">¿Por qué se anula?</span>
            <input
              name="motivo"
              required
              maxLength={300}
              autoFocus
              placeholder="Ej.: firmó otra persona por error"
              className="h-12 rounded-control border border-peligro bg-superficie px-3 text-base"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirmando(false)} className="h-12 rounded-control border border-borde-campo bg-superficie text-base font-medium">
              No
            </button>
            <button type="submit" disabled={ocupado} className="h-12 rounded-control bg-peligro text-base font-semibold text-sobre-color disabled:opacity-60">
              {ocupado ? "Anulando…" : "Anular constancia"}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
    </div>
  );
}
