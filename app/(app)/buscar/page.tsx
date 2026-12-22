import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { ChipEstado } from "@/components/ChipEstado";
import { EstadoVacio, estiloCampo } from "@/components/ui";
import { type AutoEncontrado, buscarAutos, buscarViajesPorCodigo, MAXIMO_RESULTADOS, type ViajeEncontrado } from "@/lib/datos-buscar";
import { codigoViaje, formatearFecha } from "@/lib/formato";
import { esBusquedaValida, formatearPatente } from "@/lib/identificacion-auto";
import { numeroDeCodigo } from "@/lib/viajes";

export const metadata: Metadata = { title: "Buscar · TrakRoad" };

/**
 * Buscar un auto por patente o N.º de chasis (Rodrigo contesta «¿dónde está mi auto?» en segundos),
 * o un viaje por su código (V-0012, v12, #12 o el número de antes de la numeración por empresa).
 * Un formulario GET: sin estado en el cliente, la búsqueda queda en la dirección (?q=) y el
 * botón «atrás» vuelve a los resultados. La base normaliza y filtra por empresa.
 */
export default async function Buscar({ searchParams }: PageProps<"/buscar">) {
  await exigirApp();
  const { q } = await searchParams;
  const texto = (typeof q === "string" ? q : "").trim().slice(0, 60);
  // «#12» es solo un viaje (un chasis no lleva #). «V-12», «V12345» o «12» pueden ser también un
  // auto (el final de un chasis): se buscan las dos cosas. Un número corto («7») busca solo el
  // viaje: como auto pediría al menos 2 letras o números.
  const codigo = numeroDeCodigo(texto);
  const soloViaje = codigo !== null && (texto.includes("#") || !esBusquedaValida(texto));
  const [viajes, autos] = texto ? await Promise.all([buscarViajesPorCodigo(texto), soloViaje ? null : buscarAutos(texto)]) : [null, null];
  const viajesEncontrados = viajes?.ok ? viajes.viajes : [];
  const hayViajes = viajesEncontrados.length > 0;
  const resultado = autos ?? (viajes && !viajes.ok ? viajes : texto ? { ok: true as const, autos: [], hayMas: false } : null);
  // Código sin viaje: se dice si no hay nada, o si se escribió con V aunque aparezcan autos (con un
  // número solo, «987», los autos encontrados alcanzan). Sin autos tampoco: los dos mensajes cortos.
  const sinViaje = codigo !== null && viajes?.ok === true && !hayViajes;
  const sinAutos = resultado?.ok === true && resultado.autos.length === 0;

  return (
    <div className="flex flex-col gap-5 lg:max-w-3xl">
      <h1 className="text-2xl font-bold text-tinta">Buscar</h1>

      <form action="/buscar" method="get" role="search" className="flex flex-col gap-2">
        <label htmlFor="buscar-auto" className="text-base font-semibold text-tinta-2">
          Patente, N.º de chasis o código de viaje
        </label>
        <div className="flex gap-2">
          <input
            id="buscar-auto"
            name="q"
            type="search"
            defaultValue={texto}
            placeholder="AB 123 CD, …392124 o V-0012"
            maxLength={60}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            autoFocus={!texto}
            className={`${estiloCampo} h-14 min-w-0 flex-1 text-lg uppercase placeholder:text-base placeholder:normal-case`}
          />
          <button type="submit" className="h-14 shrink-0 rounded-control bg-primario px-5 text-lg font-semibold text-sobre-color active:bg-primario-fuerte">
            Buscar
          </button>
        </div>
      </form>

      {hayViajes && (
        <section aria-labelledby="viajes-encontrados" className="flex flex-col gap-3">
          <h2 id="viajes-encontrados" className="text-lg font-semibold text-tinta">
            {viajesEncontrados.length === 1 ? "Viaje" : "Viajes"}
          </h2>
          <ul className="flex flex-col gap-3">
            {viajesEncontrados.map((v) => (
              <TarjetaViaje key={v.id} viaje={v} />
            ))}
          </ul>
        </section>
      )}

      {sinViaje && (sinAutos || /^\s*(?:viaje\s*)?v/i.test(texto)) && (
        <EstadoVacio
          icono="🔎"
          texto={
            <>
              <span className="block font-semibold text-tinta">No hay ningún viaje {codigoViaje(codigo.numero)}.</span>
              {!soloViaje && sinAutos && <span className="mt-2 block font-semibold text-tinta">No encontramos ningún auto con «{texto}».</span>}
            </>
          }
        />
      )}

      {resultado && !resultado.ok && !hayViajes && (
        <p role="alert" className="rounded-control bg-peligro-suave px-4 py-3 text-base text-peligro-fuerte">
          {resultado.error}
        </p>
      )}

      {sinAutos && !hayViajes && !sinViaje && (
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

function TarjetaViaje({ viaje: v }: { viaje: ViajeEncontrado }) {
  return (
    <li className="relative rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-tinta-3">
          {/* El link se estira sobre toda la tarjeta: un toque en cualquier parte abre el viaje */}
          <Link href={`/viajes/${v.id}`} className="font-semibold text-tinta-2 after:absolute after:inset-0">
            {codigoViaje(v.numero)}
          </Link>
          {v.antes !== null && <span> · antes #{v.antes}</span>} · {formatearFecha(v.fecha_salida)}
        </p>
        <ChipEstado estado={v.estado} />
      </div>
      <p className="mt-1 text-base font-medium break-words text-tinta">
        {v.origen} → {v.destino}
      </p>
      <p className="mt-1 inline-flex min-h-toque items-center text-base font-medium text-primario">Ver viaje {codigoViaje(v.numero)} →</p>
    </li>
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
                  <span className="font-semibold text-tinta-2">{codigoViaje(v.numero)}</span> · {formatearFecha(v.fecha_salida)}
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
                  Ver viaje {codigoViaje(v.numero)} →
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
