"use client";

import { useActionState, useState } from "react";
import { anularLinkChofer, type EstadoLink, linkChofer } from "./entregar/actions";

/** Link del chofer (entregas con firma y gastos): se arma y se manda por WhatsApp; se puede anular. */
export function LinkChofer({ viajeId }: { viajeId: string }) {
  const [estado, pedir, pidiendo] = useActionState<EstadoLink, FormData>(linkChofer, { error: null });
  const [anulado, anular, anulando] = useActionState<EstadoLink, FormData>(anularLinkChofer, { error: null });
  const [copiado, setCopiado] = useState(false);
  const [visto, setVisto] = useState<string | null>(null);
  const vigente = !!estado.link && visto !== "anulado";

  return (
    <div className="flex flex-col gap-2">
      <form action={pedir}>
        <input type="hidden" name="viaje_id" value={viajeId} />
        <button
          type="submit"
          disabled={pidiendo}
          onClick={() => setVisto(null)}
          className="flex h-12 w-full items-center justify-center rounded-xl border border-borde-campo px-5 text-base font-medium text-slate-800 active:bg-slate-50 disabled:opacity-60"
        >
          {pidiendo ? "Armando el link…" : "📲 Link del chofer (entregas y gastos)"}
        </button>
      </form>
      {estado.error && (
        <p role="alert" className="text-sm text-red-700">
          {estado.error}
        </p>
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
          <form action={anular} onSubmit={() => setVisto("anulado")}>
            <input type="hidden" name="viaje_id" value={viajeId} />
            <button type="submit" disabled={anulando} className="min-h-11 w-full text-sm font-medium text-red-700">
              Anular link (por ejemplo, si cambia el chofer)
            </button>
          </form>
        </div>
      )}
      {visto === "anulado" && !anulando && !anulado.error && <p role="status" className="text-sm text-slate-700">Link anulado: ya no sirve.</p>}
      {anulado.error && (
        <p role="alert" className="text-sm text-red-700">
          {anulado.error}
        </p>
      )}
    </div>
  );
}
