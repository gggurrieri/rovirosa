"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CampoPlata } from "@/components/CampoPlata";
import { Boton, estiloCampo } from "@/components/ui";
import { type CostoFijo, mensualDe, nombreMesCorto } from "@/lib/costos-fijos";
import { formatearPlata } from "@/lib/formato";
import { anularCostoFijo, cambiarMontoCostoFijo, darDeBajaCostoFijo } from "./actions";

type Accion = "monto" | "baja" | "anular";

/** Un costo: qué es, cuánto pesa por mes y desde/hasta cuándo. "Cambiar" abre las tres acciones. */
export function FilaCostoFijo({
  costo,
  reemplazo,
  mesActual,
  meses,
}: {
  costo: CostoFijo;
  /** El monto nuevo que ya está cargado para después (si hay). */
  reemplazo: CostoFijo | null;
  mesActual: string;
  meses: { valor: string; texto: string }[];
}) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<Accion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const [monto, setMonto] = useState("");
  const [desde, setDesde] = useState(costo.desde > mesActual ? costo.desde : mesActual);
  const [ultimo, setUltimo] = useState(costo.desde > mesActual ? costo.desde : mesActual);
  const [motivo, setMotivo] = useState("");

  const futuro = costo.desde > mesActual;
  const plata = formatearPlata(costo.monto_centavos, costo.moneda);
  const detalleMonto = costo.frecuencia === "anual" ? `${plata} por año · ${formatearPlata(mensualDe(costo), costo.moneda)} por mes` : `${plata} por mes`;
  const vigencia = futuro
    ? `Nuevo monto desde ${nombreMesCorto(costo.desde)}`
    : costo.hasta
      ? reemplazo
        ? `Hasta ${nombreMesCorto(costo.hasta)}; después cambia`
        : `Hasta ${nombreMesCorto(costo.hasta)} (dado de baja)`
      : `Desde ${nombreMesCorto(costo.desde)}`;

  function ejecutar(f: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    iniciar(async () => {
      const r = await f();
      if (!r.ok) return setError(r.error);
      setAbierta(null);
      router.refresh();
    });
  }

  const mesesDesde = meses.filter((m) => m.valor >= costo.desde);

  return (
    <li className="flex flex-col gap-2 py-3" aria-label={costo.nombre}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold break-words">{costo.nombre}</p>
          <p className="text-sm text-tinta-3">
            {costo.unidad ?? "Toda la empresa"} · {vigencia}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-base font-semibold tabular-nums">{formatearPlata(mensualDe(costo), costo.moneda)}</p>
          <p className="text-xs text-tinta-3">{costo.frecuencia === "anual" ? "por mes (anual)" : "por mes"}</p>
        </div>
      </div>
      {costo.frecuencia === "anual" && <p className="text-sm text-tinta-3">{detalleMonto}</p>}

      {!costo.hasta && (
        <div className="flex flex-wrap gap-x-4">
          {(["monto", "baja", "anular"] as const).map((a) => (
            <button
              key={a}
              type="button"
              aria-expanded={abierta === a}
              onClick={() => {
                setError(null);
                setAbierta(abierta === a ? null : a);
              }}
              className={`inline-flex min-h-toque items-center text-sm font-medium ${a === "anular" ? "text-tinta-2" : "text-primario"}`}
            >
              {{ monto: "Cambiar monto", baja: "Dar de baja", anular: "Anular" }[a]}
            </button>
          ))}
        </div>
      )}

      {abierta === "monto" && (
        <form
          className="flex flex-col gap-2 rounded-control bg-fondo p-3"
          onSubmit={(e) => {
            e.preventDefault();
            ejecutar(() => cambiarMontoCostoFijo(costo.id, monto, desde));
          }}
        >
          <p className="text-sm text-tinta-2">Los meses anteriores quedan con {plata}. Si lo cargaste mal, elegí el mismo mes en que empezó y se corrige.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
              Nuevo monto {costo.frecuencia === "anual" ? "por año" : "por mes"} ({costo.moneda === "USD" ? "US$" : "$"})
              <CampoPlata value={monto} onCambiar={setMonto} placeholder="0" className={`${estiloCampo} tabular-nums`} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
              Desde
              <select value={desde} onChange={(e) => setDesde(e.target.value)} className={estiloCampo}>
                {mesesDesde.map((m) => (
                  <option key={m.valor} value={m.valor}>
                    {m.texto}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Boton type="submit" tamano="compacto" enviando={pendiente} textoEnviando="Guardando…">
            Guardar monto
          </Boton>
        </form>
      )}

      {abierta === "baja" && (
        <form
          className="flex flex-col gap-2 rounded-control bg-fondo p-3"
          onSubmit={(e) => {
            e.preventDefault();
            ejecutar(() => darDeBajaCostoFijo(costo.id, ultimo));
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
            Último mes que se paga (cuenta ese mes, después no)
            <select value={ultimo} onChange={(e) => setUltimo(e.target.value)} className={estiloCampo}>
              {mesesDesde.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.texto}
                </option>
              ))}
            </select>
          </label>
          <Boton type="submit" tamano="compacto" variante="secundario" enviando={pendiente} textoEnviando="Guardando…">
            Dar de baja
          </Boton>
        </form>
      )}

      {abierta === "anular" && (
        <form
          className="flex flex-col gap-2 rounded-control bg-fondo p-3"
          onSubmit={(e) => {
            e.preventDefault();
            ejecutar(() => anularCostoFijo(costo.id, motivo));
          }}
        >
          <p className="text-sm text-tinta-2">
            Solo si lo cargaste por error: deja de contar en todos los meses. Si dejaste de pagarlo, usá &quot;Dar de baja&quot;.
          </p>
          <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
            Motivo
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} className={estiloCampo} placeholder="Por ejemplo, cargado dos veces" />
          </label>
          <Boton type="submit" tamano="compacto" variante="peligro" enviando={pendiente} textoEnviando="Anulando…">
            Anular
          </Boton>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-peligro">
          {error}
        </p>
      )}
    </li>
  );
}
