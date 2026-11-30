"use client";

import { useActionState, useState } from "react";
import { type EstadoAccion, guardarDatosCobro } from "@/app/(app)/clientes/actions";
import type { Plazos } from "@/lib/cobranza";
import { armarMensaje, MENSAJE_FIRME_POR_DEFECTO, MENSAJE_POR_DEFECTO } from "@/lib/recordatorio";

const EJEMPLO = [{ vehiculo: "Audi R8", origen: "Buenos Aires", destino: "Rosario", fecha_entrega: "2026-11-11", moneda: "ARS" as const, saldo: 140000000 }];

const CAMPO_DIAS = "h-12 w-20 rounded-lg border border-borde-campo bg-white px-3 text-center text-lg tabular-nums";

export function FormularioDatosCobro({
  empresa,
  datos,
  mensaje,
  mensaje2,
  plazos,
}: {
  empresa: string;
  datos: string;
  mensaje: string;
  mensaje2: string;
  plazos: Plazos;
}) {
  const [estado, accion, enviando] = useActionState<EstadoAccion, FormData>(guardarDatosCobro, { error: null });
  const [d, setD] = useState(datos);
  const [m, setM] = useState(mensaje);
  const [m2, setM2] = useState(mensaje2);
  const [verFirme, setVerFirme] = useState(false);
  const vista = armarMensaje({ cliente: "Juan Pérez", empresa, autos: EJEMPLO, datosCobro: d, plantilla: verFirme ? m2 : m, etapa: verFirme ? 2 : 1 });

  return (
    <form action={accion} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-base font-semibold text-slate-700">Datos para transferir</span>
        <span className="text-sm text-slate-600">Van al final de cada recordatorio. Por ejemplo: alias, CBU y titular.</span>
        <textarea
          name="datos_cobro"
          value={d}
          onChange={(e) => setD(e.target.value)}
          maxLength={500}
          rows={4}
          placeholder={"Alias: tu.alias.cobros\nCBU: 0000000000000000000000\nTitular: Nombre y apellido"}
          className="rounded-lg border border-borde-campo bg-white px-3 py-2 text-base"
        />
      </label>

      <fieldset className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <legend className="px-1 text-base font-semibold text-slate-700">Cuándo recordar</legend>
        <p className="text-sm text-slate-600">Días desde la entrega más vieja que el cliente no pagó.</p>
        {(
          [
            ["dias1", "1.er recordatorio (amable)", plazos.dias1],
            ["dias2", "2.º recordatorio (más firme)", plazos.dias2],
            ["dias3", "Aviso para que llames vos", plazos.dias3],
          ] as const
        ).map(([nombre, texto, valor]) => (
          <label key={nombre} className="flex items-center justify-between gap-3">
            <span className="text-base text-slate-700">{texto}</span>
            <span className="flex items-center gap-2 text-base text-slate-600">
              pasados
              <input name={nombre} type="number" inputMode="numeric" min={0} max={365} step={1} required defaultValue={valor} className={CAMPO_DIAS} />
              días
            </span>
          </label>
        ))}
      </fieldset>

      <details className="rounded-xl bg-white p-4 shadow-sm" open={mensaje !== "" || mensaje2 !== ""}>
        <summary className="cursor-pointer text-base font-medium text-slate-700">Cambiar el texto de los mensajes (opcional)</summary>
        <p className="mt-2 text-sm text-slate-600">
          Usá estas marcas y la app las completa: <code>{"{cliente}"}</code>, <code>{"{empresa}"}</code>, <code>{"{total}"}</code>, <code>{"{detalle}"}</code> y{" "}
          <code>{"{datos}"}</code>. Vacío, se usa el mensaje de siempre.
        </p>
        <label className="mt-3 flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700">1.er recordatorio</span>
          <textarea name="mensaje" value={m} onChange={(e) => setM(e.target.value)} onFocus={() => setVerFirme(false)} maxLength={1000} rows={4} placeholder={MENSAJE_POR_DEFECTO} className="w-full rounded-lg border border-borde-campo bg-white px-3 py-2 text-base" />
        </label>
        <label className="mt-3 flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-700">2.º recordatorio</span>
          <textarea name="mensaje_2" value={m2} onChange={(e) => setM2(e.target.value)} onFocus={() => setVerFirme(true)} maxLength={1000} rows={4} placeholder={MENSAJE_FIRME_POR_DEFECTO} className="w-full rounded-lg border border-borde-campo bg-white px-3 py-2 text-base" />
        </label>
      </details>

      <section aria-label="Vista previa" className="rounded-2xl bg-emerald-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-emerald-900">Así le llega al cliente:</p>
          <div role="group" aria-label="Qué recordatorio ver" className="flex gap-1 rounded-lg bg-white p-1 text-sm">
            {([false, true] as const).map((firme) => (
              <button
                key={String(firme)}
                type="button"
                aria-pressed={verFirme === firme}
                onClick={() => setVerFirme(firme)}
                className={`min-h-9 rounded-md px-3 font-medium ${verFirme === firme ? "bg-emerald-700 text-white" : "text-emerald-900"}`}
              >
                {firme ? "2.º" : "1.º"}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-base wrap-anywhere whitespace-pre-line text-slate-800">{vista}</p>
      </section>
      {estado.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
          {estado.error}
        </p>
      )}
      <button type="submit" disabled={enviando} className="h-14 rounded-xl bg-sky-700 text-lg font-semibold text-white active:bg-sky-800 disabled:opacity-60">
        {enviando ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}
