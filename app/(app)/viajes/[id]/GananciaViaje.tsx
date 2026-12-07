import Link from "next/link";
import { gananciaDeViajes, ajustesGanancia } from "@/lib/datos-ganancia";
import { formatearPlata } from "@/lib/formato";
import { formatearMargen, textoCostoChofer, textoMotivos } from "@/lib/ganancia";

/** Cuánto dejó el viaje: precio de los autos − gastos − chofer. Provisoria si faltan datos. */
export async function GananciaViaje({ viajeId, esDueno }: { viajeId: string; esDueno: boolean }) {
  const ajustes = await ajustesGanancia();
  const [g] = await gananciaDeViajes({ viajeId }, ajustes);
  if (!g) return null;
  // Sin entregar, el número es casi todo precio (todavía no hay gastos): mostrarlo como ganancia engaña.
  const sinEntregar = g.motivos.includes("sin_entregar");
  const motivo = textoMotivos(
    g.motivos.filter((m) => m !== "sin_entregar"),
    { pendientes: g.gastos_pendientes, observados: g.gastos_observados },
  );
  const perdida = g.ganancia < 0;
  const filas: [string, number][] = [
    ["Combustible", g.gastos.combustible],
    ...([
      ["Peajes", g.gastos.peaje],
      ["Viáticos", g.gastos.viatico],
      ["Otros gastos", g.gastos.otro],
    ] as [string, number][]).filter(([, v]) => v > 0),
  ];

  return (
    <section aria-label="Ganancia del viaje" className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">{g.confiable || sinEntregar ? "Ganancia del viaje" : "Ganancia provisoria"}</h2>
      {sinEntregar ? (
        <p className="text-base text-slate-600">Se calcula cuando se entregue, con los gastos del viaje ya cargados. Por ahora:</p>
      ) : (
        <>
          <p className={`text-3xl font-bold wrap-anywhere tabular-nums ${perdida ? "text-red-700" : "text-slate-900"}`}>{formatearPlata(g.ganancia)}</p>
          <p className="text-sm text-slate-600">
            Margen: <span className="font-semibold tabular-nums">{formatearMargen(g.margen)}</span> del precio
          </p>
        </>
      )}
      {motivo && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">⚠️ {motivo}</p>}

      <dl className="mt-3 flex flex-col gap-1 text-base">
        <Fila nombre="Precio de los autos" valor={formatearPlata(g.ingresos)} />
        {g.ingresos_usd > 0 && (
          <p className="text-sm text-slate-600">
            Incluye {formatearPlata(g.ingresos_usd, "USD")}
            {ajustes.cotizacionUsd ? ` a la cotización de hoy (${formatearPlata(Math.round(ajustes.cotizacionUsd * 100))})` : " que no se suman: falta la cotización del dólar"}
          </p>
        )}
        {filas.map(([n, v]) => (
          <Fila key={n} nombre={n} valor={`− ${formatearPlata(v)}`} />
        ))}
        <Fila nombre="Chofer" valor={`− ${formatearPlata(g.chofer_costo)}`} />
        <p className="text-sm text-slate-600">
          {g.chofer_id === null && ajustes.chofer.modo !== "ninguno" ? "Sin chofer asignado: no se descuenta." : textoCostoChofer(ajustes.chofer)}
          {esDueno && (
            <>
              {" · "}
              <Link href="/configuracion/empresa#chofer" className="inline-flex min-h-toque items-center font-medium text-sky-700 underline underline-offset-4">
                Cambiar
              </Link>
            </>
          )}
        </p>
        {!sinEntregar && (
          <div className="mt-1 border-t border-slate-200 pt-2">
            <Fila nombre={perdida ? "Pérdida" : "Ganancia"} valor={formatearPlata(g.ganancia)} fuerte />
          </div>
        )}
      </dl>
      <p className="mt-2 text-sm text-slate-600">No incluye mantenimiento de la unidad (se descuenta por mes en Métricas) ni lo que falta cobrar.</p>
    </section>
  );
}

function Fila({ nombre, valor, fuerte }: { nombre: string; valor: string; fuerte?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${fuerte ? "font-bold" : ""}`}>
      <dt className={fuerte ? "" : "text-slate-700"}>{nombre}</dt>
      <dd className="tabular-nums">{valor}</dd>
    </div>
  );
}
