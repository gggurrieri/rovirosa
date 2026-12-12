import { exigirFuncion, misFunciones } from "@/lib/datos-funciones";
import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { ListaGastos } from "@/components/gastos/ListaGastos";
import { ResumenCombustible } from "@/components/gastos/ResumenCombustible";
import { EstadoVacio, estiloCampo } from "@/components/ui";
import { consumoPorTablero, resumirPorGrupo } from "@/lib/combustible";
import { obtenerSesion } from "@/lib/datos";
import { combustibleDeViajes, umbralesCombustible } from "@/lib/datos-combustible";
import { leerGastos, opcionesFiltrosGastos } from "@/lib/datos-gastos";
import { formatearFecha, formatearPlata, hoyEnArgentina } from "@/lib/formato";
import { filtrosGastosAURL, filtrosGastosDesdeURL, formatearLitros, NOMBRE_REVISION, resumirGastos, TIPOS_GASTO } from "@/lib/gastos";
import { Tour } from "@/components/tour/Tour";

export const metadata: Metadata = { title: "Gastos · TrakRoad" };

/** Gastos de los viajes: controlar, aprobar u observar, y exportar a Excel. */
export default async function Gastos({ searchParams }: PageProps<"/gastos">) {
  await exigirApp();
  await exigirFuncion("gastos");
  const filtros = filtrosGastosDesdeURL(await searchParams, hoyEnArgentina());
  const conCombustible = filtros.tipo === null || filtros.tipo === "combustible";
  const [gastos, opciones, viajes, umbrales, { perfil }, funciones] = await Promise.all([
    leerGastos(filtros),
    opcionesFiltrosGastos(),
    conCombustible ? combustibleDeViajes({ desde: filtros.desde, hasta: filtros.hasta }) : Promise.resolve([]),
    umbralesCombustible(),
    obtenerSesion(),
    misFunciones(),
  ]);
  const r = resumirGastos(gastos);
  // Combustible esperado contra real: viajes que salieron en el período (con los filtros de unidad y chofer)
  const viajesFiltrados = viajes.filter(
    (v) => (!filtros.unidad || v.unidad_id === filtros.unidad) && (!filtros.chofer || v.chofer_id === filtros.chofer) && (v.cargas > 0 || v.estado === "entregado" || v.estado === "cerrado"),
  );
  const consumoReal = consumoPorTablero(gastos.filter((g) => g.tipo === "combustible" && !g.anulado_en));
  const esDueno = perfil?.rol === "dueno";
  const qs = filtrosGastosAURL(filtros);
  const campoChico = `${estiloCampo} lg:w-auto`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full items-center justify-between gap-3 lg:w-auto lg:justify-start">
          <h1 className="text-2xl font-bold">Gastos</h1>
          <Tour id="gastos" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {funciones.has("ganancia") && (
          <Link href="/gastos/costos-fijos" className="flex h-11 items-center rounded-lg border border-borde-campo bg-white px-4 text-base font-medium text-slate-800">
            📌 Costos fijos
          </Link>
        )}
        <Link href="/gastos/cotizaciones" className="flex h-11 items-center rounded-lg border border-borde-campo bg-white px-4 text-base font-medium text-slate-800">
          💱 Cotizaciones
        </Link>
        {gastos.length > 0 && (
          <a
            href={`/gastos/exportar?${qs}`}
            download
            className="hidden h-11 items-center rounded-lg border border-borde-campo bg-white px-4 text-base font-medium text-slate-800 lg:flex"
          >
            ⬇ Exportar a Excel
          </a>
        )}
        </div>
      </div>

      <form method="get" className="grid grid-cols-2 gap-3 rounded-tarjeta bg-superficie p-4 shadow-tarjeta lg:flex lg:flex-wrap lg:items-end">
        <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
          Desde
          <input type="date" name="desde" defaultValue={filtros.desde} className={campoChico} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
          Hasta
          <input type="date" name="hasta" defaultValue={filtros.hasta} className={campoChico} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
          Unidad
          <select name="unidad" defaultValue={filtros.unidad ?? ""} className={campoChico}>
            <option value="">Todas</option>
            {opciones.unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
          Chofer
          <select name="chofer" defaultValue={filtros.chofer ?? ""} className={campoChico}>
            <option value="">Todos</option>
            {opciones.choferes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
          Tipo
          <select name="tipo" defaultValue={filtros.tipo ?? ""} className={campoChico}>
            <option value="">Todos</option>
            {TIPOS_GASTO.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-tinta-2">
          Revisión
          <select name="revision" defaultValue={filtros.revision ?? ""} className={campoChico}>
            <option value="">Todas</option>
            {Object.entries(NOMBRE_REVISION).map(([valor, nombre]) => (
              <option key={valor} value={valor}>
                {nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 flex min-h-11 items-center gap-2 text-base text-tinta-2 lg:col-span-1">
          <input type="checkbox" name="anulados" value="1" defaultChecked={filtros.anulados} className="h-6 w-6 accent-primario" />
          Ver anulados
        </label>
        <div className="col-span-2 flex gap-2 lg:col-span-1">
          <button type="submit" className="min-h-11 flex-1 rounded-lg bg-primario px-5 text-base font-semibold text-white lg:flex-none">
            Filtrar
          </button>
          <Link href="/gastos" className="flex min-h-11 items-center px-3 text-base font-medium text-tinta-3">
            Limpiar
          </Link>
        </div>
      </form>

      <section aria-label="Resumen de gastos" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Dato titulo="Total" valor={formatearPlata(r.total_centavos)} detalle={`${r.cantidad} gasto${r.cantidad === 1 ? "" : "s"}`} />
        <Dato titulo="Combustible" valor={formatearPlata(r.por_tipo.combustible)} detalle={r.litros > 0 ? formatearLitros(r.litros) : "Sin litros cargados"} />
        <Dato titulo="Peajes y viáticos" valor={formatearPlata(r.por_tipo.peaje + r.por_tipo.viatico)} detalle={`Otros: ${formatearPlata(r.por_tipo.otro)}`} />
        <Dato titulo="Sin revisar" valor={String(r.sin_revisar)} detalle={r.observados ? `${r.observados} observado${r.observados === 1 ? "" : "s"}` : "Ninguno observado"} alerta={r.sin_revisar > 0} />
        <Dato titulo="Sin foto del ticket" valor={String(r.sin_foto)} detalle="Pedí el comprobante" alerta={r.sin_foto > 0} />
      </section>

      {viajesFiltrados.length > 0 && (
        <div data-tour={funciones.has("combustible") ? "combustible" : undefined} className="grid gap-3 lg:grid-cols-2">
          <ResumenCombustible titulo="⛽ Combustible por unidad" grupos={resumirPorGrupo(viajesFiltrados, "unidad", umbrales)} consumoReal={consumoReal} esDueno={esDueno} />
          <ResumenCombustible titulo="⛽ Combustible por chofer" grupos={resumirPorGrupo(viajesFiltrados, "chofer", umbrales)} esDueno={esDueno} />
        </div>
      )}

      {gastos.length === 0 ? (
        <EstadoVacio
          icono="🧾"
          texto={`No hay gastos del ${formatearFecha(filtros.desde)} al ${formatearFecha(filtros.hasta)} con estos filtros. Los choferes los cargan desde el link del viaje, y la oficina desde cada viaje.`}
        />
      ) : (
        <div data-tour="lista-gastos">
          <ListaGastos gastos={gastos} />
        </div>
      )}
    </div>
  );
}

function Dato({ titulo, valor, detalle, alerta = false }: { titulo: string; valor: string; detalle: string; alerta?: boolean }) {
  return (
    <div className="rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      <p className="text-sm font-medium text-tinta-3">{titulo}</p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${alerta ? "text-advertencia-fuerte" : "text-tinta"}`}>{valor}</p>
      <p className="text-sm text-tinta-3">{detalle}</p>
    </div>
  );
}
