"use client";

import { useActionState, useState } from "react";
import { MenuMas } from "@/components/MenuMas";
import { anularLinkChofer, type EstadoLink, linkChofer } from "./entregar/actions";

/**
 * Link del chofer (entregas con firma y gastos): se arma y se manda por WhatsApp. Anularlo es poco
 * frecuente y no tiene vuelta atrás, así que va en el menú ⋯ y pide confirmar.
 */
export function LinkChofer({ viajeId, hayLink }: { viajeId: string; hayLink: boolean }) {
  const [estado, pedir, pidiendo] = useActionState<EstadoLink, FormData>(linkChofer, { error: null });
  const [anulado, anular, anulando] = useActionState<EstadoLink, FormData>(anularLinkChofer, { error: null });
  const [copiado, setCopiado] = useState(false);
  const [visto, setVisto] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const vigente = !!estado.link && visto !== "anulado";
  // Hay un link que anular: el que ya existía (si no se anuló acá) o el que se acaba de armar.
  const anulable = (visto !== "anulado" || !!anulado.error) && (hayLink || !!estado.link);

  return (
    <div className="flex flex-col gap-2">
      <div data-tour="link-chofer" className="flex items-center gap-1">
        <form action={pedir} className="flex-1">
          <input type="hidden" name="viaje_id" value={viajeId} />
          <button
            type="submit"
            disabled={pidiendo}
            onClick={() => {
              setVisto(null);
              setConfirmando(false);
            }}
            className="flex h-12 w-full items-center justify-center rounded-xl border border-borde-campo px-5 text-base font-medium text-slate-800 active:bg-slate-50 disabled:opacity-60"
          >
            {pidiendo ? "Armando el link…" : "📲 Link del chofer (entregas y gastos)"}
          </button>
        </form>
        {anulable && (
          <MenuMas etiqueta="Más opciones del link del chofer">
            <button
              type="button"
              onClick={() => setConfirmando(true)}
              className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-base font-medium text-red-700 hover:bg-red-50"
            >
              Anular link del chofer…
            </button>
          </MenuMas>
        )}
      </div>
      {estado.error && (
        <p role="alert" className="text-sm text-red-700">
          {estado.error}
        </p>
      )}
      {confirmando && anulable && (
        <form
          action={anular}
          onSubmit={() => {
            setVisto("anulado");
            setConfirmando(false);
          }}
          className="flex flex-col gap-3 rounded-2xl bg-red-50 p-4"
        >
          <input type="hidden" name="viaje_id" value={viajeId} />
          <p className="text-base font-semibold text-red-950">¿Anular el link del chofer?</p>
          <p className="text-base text-red-900">
            Deja de servir para entregar y cargar gastos (por ejemplo, si cambia el chofer). Después podés armar uno nuevo.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmando(false)}
              className="h-12 rounded-xl border border-borde-campo bg-white text-base font-medium"
            >
              No
            </button>
            <button type="submit" disabled={anulando} className="h-12 rounded-xl bg-red-700 text-base font-semibold text-white disabled:opacity-60">
              {anulando ? "Anulando…" : "Anular link"}
            </button>
          </div>
        </form>
      )}
      {vigente && estado.link && (
        <div className="flex flex-col gap-2 rounded-xl bg-slate-50 p-3">
          <p className="text-sm text-slate-600">Sirve hasta 3 días después de la llegada. No muestra precios ni cobros.</p>
          <a href={estado.whatsapp} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center justify-center rounded-xl bg-emerald-700 text-base font-semibold text-white">
            Mandar por WhatsApp
          </a>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(estado.link ?? "");
                setCopiado(true);
              } catch {}
            }}
            className="min-h-11 text-sm font-medium text-sky-700"
          >
            {copiado ? "✅ Link copiado" : "Copiar link"}
          </button>
        </div>
      )}
      {visto === "anulado" && !anulando && !anulado.error && <p role="status" className="text-sm text-slate-700">Link anulado: ya no sirve. Si hace falta, armá uno nuevo.</p>}
      {anulado.error && (
        <p role="alert" className="text-sm text-red-700">
          {anulado.error}
        </p>
      )}
    </div>
  );
}
