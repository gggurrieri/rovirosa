"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { type Anticipo, MOTIVOS_CANCELACION, type TipoCancelacion, textoAnticipo, validarCancelacion } from "@/lib/entregas";
import type { Moneda } from "@/lib/formato";
import type { EstadoViaje } from "@/lib/viajes";
import { cancelarViaje, type EstadoFormulario } from "../actions";

const estadoInicial: EstadoFormulario = { error: null };

/**
 * Cancelar un viaje que todavía no salió. Si ya tiene pagos, se elige qué pasa con
 * lo cobrado: queda como seña (cobrado) o a favor del cliente para otro viaje. El motivo se elige
 * con un toque (para contar después por qué se caen viajes); «Otro» pide escribirlo.
 * Se abre desde el menú ⋯ del viaje (?cancelar=1); «No» vuelve al viaje sin tocar nada.
 */
export function CancelarViaje({
  viajeId,
  estado,
  cobrado,
  clientes,
}: {
  viajeId: string;
  estado: EstadoViaje;
  cobrado: Partial<Record<Moneda, number>>;
  clientes: string;
}) {
  const [resultado, accion, enviando] = useActionState(cancelarViaje, estadoInicial);
  const [anticipo, setAnticipo] = useState<Anticipo | null>(null);
  const [tipo, setTipo] = useState<TipoCancelacion | null>(null);
  const [motivo, setMotivo] = useState("");
  const tienePagos = Object.keys(cobrado).length > 0;
  const error = validarCancelacion({ tienePagos, anticipo, tipo, motivo });
  const esOtro = tipo === "otro";

  return (
    <form id="cancelar" action={accion} className="flex flex-col gap-3 rounded-xl bg-red-50 p-4">
      <input type="hidden" name="viaje_id" value={viajeId} />
      <input type="hidden" name="desde" value={estado} />
      <input type="hidden" name="anticipo" value={anticipo ?? ""} />
      <input type="hidden" name="tipo" value={tipo ?? ""} />
      <p className="text-base font-semibold text-red-950">¿Cancelar el viaje?</p>
      <p className="text-base text-red-900">Sus autos dejan de figurar en lo que te deben. No se puede deshacer.</p>

      {tienePagos && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-base font-medium text-red-950">Ya se cobró parte del viaje. ¿Qué pasa con esa plata?</legend>
          {(["sena", "a_favor"] as const).map((opcion) => (
            <label
              key={opcion}
              className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-red-200 bg-white px-3 py-3 has-[:checked]:border-sky-700 has-[:checked]:bg-sky-50"
            >
              <input type="radio" name="opcion" checked={anticipo === opcion} onChange={() => setAnticipo(opcion)} className="mt-1 h-5 w-5 accent-sky-700" />
              <span className="flex flex-col">
                <span className="text-base font-semibold">{opcion === "sena" ? "Queda como seña" : "Queda a favor del cliente"}</span>
                <span className="text-sm text-slate-600">{textoAnticipo(opcion, cobrado, clientes)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-base font-medium text-red-950">¿Por qué se cancela?</legend>
        <div className="grid gap-2 lg:grid-cols-2">
          {MOTIVOS_CANCELACION.map((m) => (
            <label
              key={m.tipo}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-red-200 bg-white px-3 has-[:checked]:border-sky-700 has-[:checked]:bg-sky-50"
            >
              <input type="radio" name="opcion_motivo" checked={tipo === m.tipo} onChange={() => setTipo(m.tipo)} className="h-5 w-5 shrink-0 accent-sky-700" />
              <span className="text-base font-medium">{m.nombre}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {tipo && (
        <label className="flex flex-col gap-1">
          <span className="text-sm text-red-950">{esOtro ? "Contá el motivo (obligatorio)" : "Detalle (opcional)"}</span>
          <input
            name="motivo"
            value={motivo}
            maxLength={300}
            required={esOtro}
            autoFocus={esOtro}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder={esOtro ? "Ej.: se rompió el carro" : "Ej.: pidió un 20 % menos"}
            aria-describedby="ayuda-motivo"
            className="h-12 rounded-lg border border-red-200 bg-white px-3 text-base"
          />
          <span id="ayuda-motivo" className="text-sm text-red-900">
            No pongas DNI, teléfonos ni otros datos de personas.
          </span>
        </label>
      )}

      {resultado.error && (
        <p role="alert" className="rounded-xl bg-white px-4 py-3 text-base text-red-800">
          {resultado.error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Link
          href={`/viajes/${viajeId}`}
          replace
          scroll={false}
          className="flex h-12 items-center justify-center rounded-xl border border-borde-campo bg-white text-base font-medium"
        >
          No
        </Link>
        <button type="submit" disabled={enviando || error !== null} className="h-12 rounded-xl bg-red-700 text-base font-semibold text-white disabled:bg-red-300">
          {enviando ? "Cancelando…" : "Sí, cancelar"}
        </button>
      </div>
    </form>
  );
}
