import Link from "next/link";
import { type PrimerosPasos as Datos, siguientePaso } from "@/lib/primeros-pasos";
import { BotonOcultarPasos } from "./BotonOcultarPasos";

/**
 * «Empezá a usar TrakRoad»: los pasos de cada rol, que se tildan solos cuando pasan de verdad.
 * El que sigue se destaca. Al completarlos, la tarjeta felicita y se cierra con un toque.
 */
export function PrimerosPasos({ datos }: { datos: Datos }) {
  const { pasos, hechos, total, completo } = datos;
  const sigue = siguientePaso(datos);

  if (completo) {
    return (
      <section aria-labelledby="titulo-pasos" data-tour="primeros-pasos" className="flex flex-wrap items-center justify-between gap-3 rounded-tarjeta border-l-4 border-exito bg-superficie p-4 shadow-tarjeta">
        <div className="min-w-0">
          <h2 id="titulo-pasos" className="text-lg font-semibold">
            ¡Listo! Ya usás lo principal de TrakRoad
          </h2>
          <p className="text-base text-tinta-3">Hiciste los {total} primeros pasos.</p>
        </div>
        <BotonOcultarPasos texto="Cerrar" />
      </section>
    );
  }

  return (
    <section aria-labelledby="titulo-pasos" data-tour="primeros-pasos" className="flex flex-col gap-3 rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="titulo-pasos" className="text-lg font-semibold">
          Empezá a usar TrakRoad
        </h2>
        <p className="text-base font-semibold text-primario-fuerte tabular-nums">
          {hechos} de {total}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Primeros pasos hechos"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={hechos}
        aria-valuetext={`${hechos} de ${total}`}
        className="h-2 overflow-hidden rounded-full bg-fondo"
      >
        <div className="h-full rounded-full bg-primario" style={{ width: `${Math.round((hechos / total) * 100)}%` }} />
      </div>
      <ol className="grid gap-2 lg:grid-cols-3">
        {pasos.map((p) => {
          const esSiguiente = p.clave === sigue?.clave;
          if (p.hecho) {
            return (
              <li key={p.clave} className="flex min-h-toque items-center gap-3 rounded-control px-3 py-2 text-tinta-3">
                <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-exito text-sm font-bold text-white">
                  ✓
                </span>
                <span className="min-w-0 text-base">
                  {p.titulo}
                  <span className="sr-only"> (hecho)</span>
                </span>
              </li>
            );
          }
          return (
            <li key={p.clave}>
              <Link
                href={p.href}
                className={`flex min-h-toque items-center gap-3 rounded-control border px-3 py-2 active:bg-fondo focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primario ${
                  esSiguiente ? "border-primario bg-primario-suave" : "border-borde"
                }`}
              >
                <span aria-hidden="true" className="size-7 shrink-0 rounded-full border-2 border-borde-campo bg-superficie" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-base font-semibold text-tinta">{p.titulo}</span>
                  <span className="text-sm text-tinta-3">{p.detalle}</span>
                </span>
                <span aria-hidden="true" className="text-tinta-3">
                  ›
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      <div className="flex justify-end">
        <BotonOcultarPasos texto="Ocultar" />
      </div>
    </section>
  );
}
