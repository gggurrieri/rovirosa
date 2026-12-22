import { exigirApp } from "@/lib/guardia";
import { Tour } from "@/components/tour/Tour";
import { PedidosAsistente } from "@/components/asistente/PedidosAsistente";
import { soyAdminPlataforma } from "@/lib/datos-plataforma";
import type { Metadata } from "next";
import Link from "next/link";
import { Boton, EstadoVacio, estiloCampo } from "@/components/ui";
import { ChipEstado } from "@/components/ChipEstado";
import { Montos } from "@/components/Montos";
import { obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { misFunciones } from "@/lib/datos-funciones";
import { buscarViajes, opcionesFiltros } from "@/lib/datos-grilla";
import { codigoViaje, formatearFecha, formatearPlata } from "@/lib/formato";
import { type FilaGrilla, type FiltrosViajes as Filtros, filtrosAURL, filtrosDesdeURL, NOMBRE_COBRO, type Orden } from "@/lib/grilla";
import { textoSinIdentificar } from "@/lib/identificacion-auto";
import type { Montos as TipoMontos } from "@/lib/tablero";
import { FiltrosViajes } from "./FiltrosViajes";

export const metadata: Metadata = { title: "Viajes · TrakRoad" };

const POR_PAGINA = 50;

const montos = (ars: number, usd: number): TipoMontos => (usd > 0 ? { ARS: ars, USD: usd } : { ARS: ars });

const COLOR_COBRO: Record<FilaGrilla["cobro"], string> = {
  pendiente: "text-peligro",
  parcial: "text-advertencia",
  pagado: "text-exito",
  vencido: "font-semibold text-peligro",
  cancelado: "text-tinta-3",
  sin_autos: "text-tinta-3",
};

export default async function Viajes({ searchParams }: PageProps<"/viajes">) {
  await exigirApp();
  const leidos = filtrosDesdeURL(await searchParams);
  // «Constancia sin mandar» solo para quien ve la operación con la entrega con firma prendida; si no, se ignora.
  const [{ perfil }, funciones] = leidos.falta === "constancia" ? await Promise.all([obtenerSesion(), misFunciones()]) : [{ perfil: null }, null];
  const filtros = leidos.falta === "constancia" && !(puedeVerOperacion(perfil) && funciones?.has("constancia")) ? { ...leidos, falta: null } : leidos;
  const [resultado, opciones, soporte] = await Promise.all([buscarViajes(filtros, POR_PAGINA), opcionesFiltros(), soyAdminPlataforma()]);
  const { total, totales, filas } = resultado;
  const qs = filtrosAURL(filtros);
  const hayFiltros = filtrosAURL(filtros, { orden: "fecha_salida", dir: "desc", pagina: 1 }) !== "";
  const cliente = filtros.cliente ? opciones.clientes.find((c) => c.id === filtros.cliente)?.nombre : null;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  // Solo «Falta patente o chasis» o «Constancia sin mandar» (más, a lo sumo, el orden): si no hay ninguno, es una buena noticia.
  const soloFalta = filtros.falta !== null && filtrosAURL(filtros, { orden: "fecha_salida", dir: "desc", pagina: 1, falta: null }) === "";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full items-center justify-between gap-3 lg:w-auto">
          <h1 className="text-2xl font-bold">
            Viajes <span className="text-base font-normal text-tinta-3">({total})</span>
          </h1>
          <Tour id="viajes" />
        </div>
        <div className="flex w-full gap-3 lg:w-auto">
          {total > 0 ? (
            <a
              href={`/viajes/exportar${qs ? `?${qs}` : ""}`}
              download
              data-tour="exportar"
              className="hidden h-11 items-center rounded-lg border border-borde-campo bg-superficie px-4 text-base font-medium text-tinta lg:flex"
            >
              ⬇ Exportar a Excel
            </a>
          ) : (
            <span className="hidden h-11 items-center px-4 text-sm text-tinta-3 lg:flex">No hay viajes para exportar</span>
          )}
          <Link
            href="/viajes/nuevo"
            data-tour="nuevo-viaje"
            className="flex h-14 flex-1 items-center justify-center rounded-xl bg-primario px-6 text-lg font-semibold text-white active:bg-primario-fuerte lg:h-11 lg:flex-none lg:rounded-lg lg:text-base"
          >
            Nuevo viaje
          </Link>
        </div>
      </div>

      {/* Celular: buscar un auto por patente o chasis, o un viaje por código, sin salir de Viajes (en la compu está en el menú lateral). */}
      <form action="/buscar" method="get" role="search" className="flex gap-2 lg:hidden">
        <input
          name="q"
          type="search"
          aria-label="Buscar por patente, chasis o código de viaje"
          placeholder="Patente, chasis o código"
          maxLength={60}
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          className={`${estiloCampo} min-w-0 flex-1 placeholder:normal-case`}
        />
        <button type="submit" className="min-h-campo shrink-0 rounded-control border border-borde-campo bg-superficie px-4 text-base font-medium text-tinta active:bg-fondo">
          Buscar
        </button>
      </form>

      {/* Prototipo del asistente: lo que el dueño reservó y falta completar (solo soporte). */}
      {soporte && <PedidosAsistente />}

      <FiltrosViajes key={qs} filtros={filtros} unidades={opciones.unidades} clientes={opciones.clientes} />

      {filtros.fechasInvertidas && (
        <p role="status" className="rounded-xl bg-advertencia-suave px-4 py-3 text-base text-advertencia-fuerte">
          Las fechas estaban al revés: se buscó del {formatearFecha(filtros.desde!)} al {formatearFecha(filtros.hasta!)}.
        </p>
      )}

      {total === 0 ? (
        soloFalta ? (
          <EstadoVacio
            icono="✅"
            texto={filtros.falta === "constancia" ? "No quedan constancias sin mandar." : "Todos los autos tienen patente o chasis."}
            accion={
              <Boton href="/viajes" variante="secundario">
                Ver todos los viajes
              </Boton>
            }
          />
        ) : hayFiltros ? (
          <EstadoVacio
            icono="🔎"
            texto="No hay viajes con esos filtros."
            accion={
              <Boton href="/viajes" variante="secundario">
                Limpiar filtros
              </Boton>
            }
          />
        ) : (
          <EstadoVacio icono="🚚" texto="Todavía no hay viajes cargados. Cargá el primero y aparece acá." accion={<Boton href="/viajes/nuevo">Nuevo viaje</Boton>} />
        )
      ) : (
        <>
          <Tarjetas filas={filas} />
          <Tabla filas={filas} filtros={filtros} cliente={cliente ?? null} />
          <Totales total={total} totales={totales} cliente={cliente ?? null} />
          {paginas > 1 && <Paginas filtros={filtros} paginas={paginas} />}
        </>
      )}
    </div>
  );
}

/** Celular: una tarjeta por viaje. */
function Tarjetas({ filas }: { filas: FilaGrilla[] }) {
  return (
    <ul className="flex flex-col gap-3 lg:hidden" data-tour="lista-viajes">
      {filas.map((v) => {
        const debe = v.saldo_ars + v.saldo_usd > 0;
        return (
          <li key={v.id}>
            <Link href={`/viajes/${v.id}`} className="block rounded-2xl bg-superficie p-4 shadow-sm active:bg-fondo">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-tinta-3">
                  <span className="font-semibold text-tinta-2">{codigoViaje(v.numero)}</span> · {formatearFecha(v.fecha_salida)}
                </p>
                <ChipEstado estado={v.estado} />
              </div>
              <p className="mt-2 text-lg font-semibold break-words">
                {v.origen} → {v.destino}
              </p>
              <div className="mt-2 flex items-end justify-between gap-3">
                <p className="text-base text-tinta-3">
                  {v.unidad ?? "Sin unidad"}
                  {v.estado === "en_viaje" && v.entregados > 0 && ` · ${v.entregados} de ${v.autos} entregados`}
                  {v.sin_identificar > 0 && <span className="block text-sm font-medium text-advertencia-fuerte">⚠️ {v.sin_identificar} sin patente ni chasis</span>}
                </p>
                <div className="text-right">
                  <p className="text-xs text-tinta-3">Saldo</p>
                  <p className={`text-base font-semibold tabular-nums ${debe ? "text-peligro" : "text-exito"}`}>
                    <Montos montos={montos(v.saldo_ars, v.saldo_usd)} />
                  </p>
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const COLUMNAS: { orden: Orden | null; texto: string; clases?: string; numerica?: boolean }[] = [
  { orden: "numero", texto: "Código", numerica: true },
  { orden: "fecha_salida", texto: "Salida" },
  { orden: "ruta", texto: "Ruta" },
  { orden: "unidad", texto: "Unidad" },
  { orden: "autos", texto: "Autos", numerica: true },
  { orden: "estado", texto: "Estado" },
  { orden: null, texto: "Cobro" },
  { orden: "facturado", texto: "Facturado", numerica: true },
  { orden: "saldo", texto: "Saldo", numerica: true },
];

/** Computadora: tabla con orden por columna. Toda la fila abre el detalle. */
function Tabla({ filas, filtros, cliente }: { filas: FilaGrilla[]; filtros: Filtros; cliente: string | null }) {
  return (
    <div className="hidden overflow-x-auto rounded-2xl bg-superficie shadow-sm lg:block" data-tour="lista-viajes">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-borde text-tinta-3">
          <tr>
            {COLUMNAS.map((c) => {
              const activa = c.orden !== null && filtros.orden === c.orden;
              const dir = activa ? (filtros.dir === "asc" ? "desc" : "asc") : c.numerica || c.orden === "fecha_salida" ? "desc" : "asc";
              return (
                <th
                  key={c.texto}
                  scope="col"
                  aria-sort={activa ? (filtros.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={`px-3 py-3 font-medium whitespace-nowrap ${c.numerica ? "text-right" : ""} ${c.clases ?? ""}`}
                >
                  {c.orden ? (
                    <Link href={`/viajes?${filtrosAURL(filtros, { orden: c.orden, dir, pagina: 1 })}`} className="hover:text-primario">
                      {c.texto}
                      {(c.texto === "Facturado" || c.texto === "Saldo") && cliente ? " *" : ""}
                      {activa && (filtros.dir === "asc" ? " ▲" : " ▼")}
                    </Link>
                  ) : (
                    c.texto
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {filas.map((v) => (
            <tr key={v.id} className="relative border-b border-borde last:border-0 hover:bg-primario-suave">
              <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                {/* El link se estira sobre toda la fila: un clic en cualquier parte abre el viaje. */}
                <Link href={`/viajes/${v.id}`} className="after:absolute after:inset-0" aria-label={`Viaje ${codigoViaje(v.numero)}`}>
                  {codigoViaje(v.numero)}
                </Link>
              </td>
              <td className="px-3 py-3 whitespace-nowrap tabular-nums">{formatearFecha(v.fecha_salida)}</td>
              <td className="min-w-44 px-3 py-3">
                {v.origen} → {v.destino}
                {/* Los clientes van debajo de la ruta: como columna aparte la tabla no entra en la pantalla */}
                {v.clientes && <span className="block w-0 min-w-full truncate text-sm text-tinta-3" title={v.clientes}>{v.clientes}</span>}
              </td>
              <td className="px-3 py-3 whitespace-nowrap">
                {v.unidad ?? "—"}
                {v.chofer && <span className="block text-sm text-tinta-3">{v.chofer}</span>}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {v.autos}
                {v.sin_identificar > 0 && (
                  <span className="block text-xs whitespace-nowrap text-advertencia-fuerte" title={textoSinIdentificar(v.sin_identificar)}>
                    <span aria-hidden="true">⚠️ {v.sin_identificar}</span>
                    <span className="sr-only">{textoSinIdentificar(v.sin_identificar)}</span>
                  </span>
                )}
              </td>
              <td className="px-3 py-3 whitespace-nowrap">
                <ChipEstado estado={v.estado} />
                {v.estado === "en_viaje" && v.entregados > 0 && (
                  <span className="ml-1 text-xs text-tinta-3">
                    {v.entregados}/{v.autos} entregados
                  </span>
                )}
              </td>
              <td className={`px-3 py-3 whitespace-nowrap ${COLOR_COBRO[v.cobro]}`}>{NOMBRE_COBRO[v.cobro]}</td>
              <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                <Montos montos={montos(v.facturado_ars, v.facturado_usd)} />
              </td>
              <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                <Montos montos={montos(v.saldo_ars, v.saldo_usd)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Totales = { facturado_ars: number; saldo_ars: number; facturado_usd: number; saldo_usd: number };

function Totales({ total, totales, cliente }: { total: number; totales: Totales; cliente: string | null }) {
  return (
    <section aria-label="Totales" className="flex flex-col gap-1 rounded-2xl bg-borde/40 p-4 text-base">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="font-semibold">
          {total} {total === 1 ? "viaje" : "viajes"}
        </p>
        <p>
          Facturado <strong className="tabular-nums">{formatearPlata(totales.facturado_ars)}</strong>
          {totales.facturado_usd > 0 && <strong className="ml-2 tabular-nums">{formatearPlata(totales.facturado_usd, "USD")}</strong>}
        </p>
        <p>
          Saldo <strong className="tabular-nums">{formatearPlata(totales.saldo_ars)}</strong>
          {totales.saldo_usd > 0 && <strong className="ml-2 tabular-nums">{formatearPlata(totales.saldo_usd, "USD")}</strong>}
        </p>
      </div>
      {cliente && <p className="text-sm text-tinta-3">* Facturado y saldo de los autos de {cliente}.</p>}
    </section>
  );
}

function Paginas({ filtros, paginas }: { filtros: Filtros; paginas: number }) {
  const enlace = (pagina: number) => `/viajes?${filtrosAURL(filtros, { pagina })}`;
  return (
    <nav aria-label="Páginas" className="flex items-center justify-center gap-4 text-base">
      {filtros.pagina > 1 ? (
        <Link href={enlace(filtros.pagina - 1)} className="font-medium text-primario">
          ‹ Anterior
        </Link>
      ) : (
        <span className="text-tinta-3">‹ Anterior</span>
      )}
      <span>
        Página {filtros.pagina} de {paginas}
      </span>
      {filtros.pagina < paginas ? (
        <Link href={enlace(filtros.pagina + 1)} className="font-medium text-primario">
          Siguiente ›
        </Link>
      ) : (
        <span className="text-tinta-3">Siguiente ›</span>
      )}
    </nav>
  );
}
