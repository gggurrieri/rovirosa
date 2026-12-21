import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { ChipEstado } from "@/components/ChipEstado";
import { EstadoVacio, estiloCampo } from "@/components/ui";
import { type AutoEncontrado, buscarAutos, MAXIMO_RESULTADOS } from "@/lib/datos-buscar";
import { formatearFecha } from "@/lib/formato";
import { formatearPatente } from "@/lib/identificacion-auto";

export const metadata: Metadata = { title: "Buscar auto · TrakRoad" };

/**
 * Buscar un auto por patente o N.º de chasis (Rodrigo contesta «¿dónde está mi auto?» en segundos).
 * Un formulario GET: sin estado en el cliente, la búsqueda queda en la dirección (?q=) y el
 * botón «atrás» vuelve a los resultados. La base normaliza y filtra por empresa.
 */
export default async function Buscar({ searchParams }: PageProps<"/buscar">) {
  await exigirApp();
  const { q } = await searchParams;
  const texto = (typeof q === "string" ? q : "").trim().slice(0, 60);
  const resultado = texto ? await buscarAutos(texto) : null;

  return (
    <div className="flex flex-col gap-5 lg:max-w-3xl">
      <h1 className="text-2xl font-bold text-tinta">Buscar auto</h1>

      <form action="/buscar" method="get" role="search" className="flex flex-col gap-2">
        <label htmlFor="buscar-auto" className="text-base font-semibold text-tinta-2">
          Patente o N.º de chasis
        </label>
        <div className="flex gap-2">
          <input
            id="buscar-auto"
            name="q"
            type="search"
            defaultValue={texto}
            placeholder="AB 123 CD o los últimos 6 del chasis"
            maxLength={60}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            autoFocus={!texto}
            className={`${estiloCampo} h-14 min-w-0 flex-1 text-lg uppercase placeholder:text-base placeholder:normal-case`}
          />
          <button type="submit" className="h-14 shrink-0 rounded-control bg-primario px-5 text-lg font-semibold text-white active:bg-primario-fuerte">
            Buscar
          </button>
        </div>
      </form>

      {resultado && !resultado.ok && (
        <p role="alert" className="rounded-control bg-peligro-suave px-4 py-3 text-base text-peligro-fuerte">
          {resultado.error}
        </p>
      )}

      {resultado?.ok && resultado.autos.length === 0 && (
        <EstadoVacio
          icono="🔎"
          texto={
            <>
              <span className="block font-semibold text-tinta">No encontramos ningún auto con «{texto}».</span>
              <span className="mt-2 block text-sm text-tinta-3">
                Los autos cargados antes de esta versión no tienen patente: buscá el viaje en Viajes y agregásela desde el detalle.
              </span>
            </>
          }
        />
      )}

      {resultado?.ok && resultado.autos.length > 0 && (
        <section aria-label="Autos encontrados" className="flex flex-col gap-3">
          <p className="text-sm text-tinta-3">
            {resultado.autos.length === 1 ? "1 auto" : `${resultado.autos.length} autos`}
            {resultado.hayMas && `: mostramos los primeros ${MAXIMO_RESULTADOS}. Escribí más letras o números para achicar la búsqueda.`}
          </p>
          <ul className="flex flex-col gap-3">
            {resultado.autos.map((a) => (
              <TarjetaAuto key={a.id} auto={a} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function TarjetaAuto({ auto: a }: { auto: AutoEncontrado }) {
  const nombre = [a.marca, a.modelo, a.anio].filter(Boolean).join(" ");
  return (
    <li className="rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      <h2 className="text-lg font-semibold break-words text-tinta">
        {nombre}
        {a.dominio && <span className="whitespace-nowrap"> · {formatearPatente(a.dominio)}</span>}
      </h2>
      {a.chasis && <p className="text-sm break-all text-tinta-3">N.º de chasis {a.chasis}</p>}
      <Link
        href={`/clientes/${a.cliente.id}`}
        className="inline-flex min-h-toque items-center text-base font-medium break-words text-tinta underline decoration-borde underline-offset-4"
      >
        {a.cliente.nombre}
      </Link>

      {a.viajes.length === 0 ? (
        <p className="mt-1 text-sm text-tinta-3">Todavía no viajó.</p>
      ) : (
        <ul aria-label={`Viajes de ${nombre}`} className="mt-2 flex flex-col divide-y divide-borde border-t border-borde">
          {a.viajes.map((v) => (
            <li key={v.item_id} className="flex flex-col gap-1 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-tinta-3">
                  <span className="font-semibold text-tinta-2">#{v.numero}</span> · {formatearFecha(v.fecha_salida)}
                </p>
                <ChipEstado estado={v.estado} />
              </div>
              <p className="text-base font-medium break-words text-tinta">
                {v.origen} → {v.destino}
              </p>
              {v.fecha_entrega && <p className="text-sm text-tinta-2">Entregado el {formatearFecha(v.fecha_entrega)}</p>}
              {v.cancelado && v.estado !== "cancelado" && <p className="text-sm text-tinta-2">Se bajó de este viaje</p>}
              <div className="flex flex-wrap gap-x-5">
                <Link href={`/viajes/${v.viaje_id}`} className="inline-flex min-h-toque items-center text-base font-medium text-primario">
                  Ver viaje #{v.numero} →
                </Link>
                {v.constancia !== null && (
                  <Link
                    href={`/viajes/${v.viaje_id}/constancias/${v.constancia}`}
                    className="inline-flex min-h-toque items-center text-base font-medium text-primario"
                  >
                    Ver constancia
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
