import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Boton, EstadoVacio } from "@/components/ui";
import { FilaPago, MenuPago } from "@/components/cobros/FilaPago";
import { Montos } from "@/components/Montos";
import { buscarPagos, MAXIMO_TOTAL, obtenerClientes, type Pago } from "@/lib/datos-cobros";
import { formatearFecha, formatearPlata } from "@/lib/formato";
import { aplicadoA, type FiltrosPagos as Filtros, filtrosPagosAURL, filtrosPagosDesdeURL, NOMBRE_MEDIO } from "@/lib/pagos-grilla";
import type { Montos as TipoMontos } from "@/lib/tablero";
import { FiltrosPagos } from "./FiltrosPagos";

export const metadata: Metadata = { title: "Todos los pagos · TrakRoad" };

const POR_PAGINA = 50;

export default async function TodosLosPagos({ searchParams }: PageProps<"/cobros/pagos">) {
  await exigirApp();
  const filtros = filtrosPagosDesdeURL(await searchParams);
  const [{ filas, total, totales, totalRecortado, fueraDeRango }, clientes] = await Promise.all([buscarPagos(filtros, POR_PAGINA), obtenerClientes()]);
  const qs = filtrosPagosAURL(filtros, { pagina: 1 });
  const hayFiltros = qs !== "";
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  // Una página que ya no existe lleva a la última (sin pantalla de error).
  if ((fueraDeRango || filtros.pagina > paginas) && total > 0) redirect(`/cobros/pagos?${filtrosPagosAURL(filtros, { pagina: paginas })}`);
  const cliente = filtros.cliente ? clientes.find((c) => c.id === filtros.cliente)?.nombre : null;

  return (
    <div className="flex flex-col gap-4">
      <Link href="/cobros" className="inline-flex min-h-toque items-center self-start text-base font-medium text-sky-700">
        ‹ Cobros
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          Todos los pagos <span className="text-base font-normal text-slate-600">({total})</span>
        </h1>
        {total > 0 ? (
          <a
            href={`/cobros/pagos/exportar${qs ? `?${qs}` : ""}`}
            download
            className="hidden h-11 items-center rounded-lg border border-borde-campo bg-white px-4 text-base font-medium text-slate-800 lg:flex"
          >
            ⬇ Exportar a Excel
          </a>
        ) : (
          <span className="hidden h-11 items-center px-4 text-sm text-slate-600 lg:flex">No hay pagos para exportar</span>
        )}
      </div>

      <FiltrosPagos key={qs} filtros={filtros} clientes={clientes} />

      {filtros.fechasInvertidas && (
        <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900">
          Las fechas estaban al revés: se buscó del {formatearFecha(filtros.desde!)} al {formatearFecha(filtros.hasta!)}.
        </p>
      )}

      {total === 0 ? (
        hayFiltros ? (
          <EstadoVacio
            icono="🔎"
            texto="No hay pagos con esos filtros."
            accion={
              <Boton href="/cobros/pagos" variante="secundario">
                Limpiar filtros
              </Boton>
            }
          />
        ) : (
          <EstadoVacio
            icono="💵"
            texto="Todavía no hay pagos registrados."
            accion={<Boton href="/cobros/nuevo">Registrar pago</Boton>}
          />
        )
      ) : (
        <>
          <ul className="flex flex-col gap-2 lg:hidden">
            {filas.map((p) => (
              <FilaPago key={p.id} pago={p} />
            ))}
          </ul>
          <Tabla filas={filas} />
          <Totales total={total} totales={totales} cliente={cliente ?? null} anulados={filtros.anulados} recortado={totalRecortado} />
          {paginas > 1 && <Paginas filtros={filtros} paginas={paginas} />}
        </>
      )}
    </div>
  );
}

/** Computadora: una fila por pago. Las acciones van en el ⋯ de cada fila. */
function Tabla({ filas }: { filas: Pago[] }) {
  return (
    <div className="hidden rounded-2xl bg-white shadow-sm lg:block">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 text-slate-600">
          <tr>
            <th scope="col" className="px-3 py-3 font-medium">Fecha</th>
            <th scope="col" className="px-3 py-3 font-medium">Cliente</th>
            <th scope="col" className="px-3 py-3 font-medium">Aplicado a</th>
            <th scope="col" className="px-3 py-3 font-medium">Medio</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Monto</th>
            <th scope="col" className="px-3 py-3 font-medium">Comprobante</th>
            <th scope="col" className="w-12 px-1 py-3">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map((p) => {
            const anulado = p.anulado_en !== null;
            return (
              <tr key={p.id} data-pago={p.id} className={`border-b border-slate-100 last:border-0 ${anulado ? "text-slate-600" : ""}`}>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">{formatearFecha(p.fecha)}</td>
                <td className="max-w-56 px-3 py-2">
                  <span className="block truncate font-medium" title={p.cliente_nombre}>
                    {p.cliente_nombre}
                  </span>
                  {p.titular && <span className="block truncate text-xs text-tinta-3">Titular: {p.titular}</span>}
                </td>
                <td className="px-3 py-2">
                  {anulado ? <span className="font-medium text-red-700">Anulado: {p.anulado_motivo}</span> : aplicadoA(p) || "—"}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{NOMBRE_MEDIO[p.medio] ?? p.medio}</td>
                <td className={`px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums ${anulado ? "line-through" : ""}`}>
                  {formatearPlata(p.monto_centavos, p.moneda)}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {p.comprobante_path ? (
                    <a href={`/cobros/pagos/${p.id}/comprobante`} target="_blank" rel="noopener" className="font-medium text-sky-700">
                      📎 Ver
                    </a>
                  ) : anulado ? (
                    "—"
                  ) : (
                    <Link href={`/cobros/pagos/${p.id}/adjuntar`} className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
                      Falta
                    </Link>
                  )}
                </td>
                <td className="px-1 py-1">{!anulado && <MenuPago pago={p} conMandar />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Totales({
  total,
  totales,
  cliente,
  anulados,
  recortado,
}: {
  total: number;
  totales: TipoMontos;
  cliente: string | null;
  anulados: boolean;
  recortado: boolean;
}) {
  return (
    <section aria-label="Totales" className="flex flex-col gap-1 rounded-2xl bg-slate-200/60 p-4 text-base">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="font-semibold">
          {total} {total === 1 ? "pago" : "pagos"}
          {cliente && <span className="font-normal"> de {cliente}</span>}
        </p>
        <p>
          Cobrado{" "}
          <strong className="tabular-nums">
            <Montos montos={totales} enLinea />
          </strong>
        </p>
      </div>
      {anulados && <p className="text-sm text-slate-600">Los pagos anulados se muestran pero no suman.</p>}
      {recortado && (
        <p className="text-sm text-slate-600">Son muchos pagos: el total suma los {MAXIMO_TOTAL.toLocaleString("es-AR")} más nuevos. Acotá las fechas para verlo exacto.</p>
      )}
    </section>
  );
}

function Paginas({ filtros, paginas }: { filtros: Filtros; paginas: number }) {
  const enlace = (pagina: number) => `/cobros/pagos?${filtrosPagosAURL(filtros, { pagina })}`;
  return (
    <nav aria-label="Páginas" className="flex items-center justify-center gap-4 text-base">
      {filtros.pagina > 1 ? (
        <Link href={enlace(filtros.pagina - 1)} className="inline-flex min-h-toque items-center font-medium text-sky-700">
          ‹ Anterior
        </Link>
      ) : (
        <span aria-disabled="true" className="text-slate-600">‹ Anterior</span>
      )}
      <span>
        Página {filtros.pagina} de {paginas}
      </span>
      {filtros.pagina < paginas ? (
        <Link href={enlace(filtros.pagina + 1)} className="inline-flex min-h-toque items-center font-medium text-sky-700">
          Siguiente ›
        </Link>
      ) : (
        <span aria-disabled="true" className="text-slate-600">Siguiente ›</span>
      )}
    </nav>
  );
}
