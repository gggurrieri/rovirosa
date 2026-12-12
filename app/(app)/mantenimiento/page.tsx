import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { TONO_ESTADO } from "@/components/mantenimiento/PanelUnidad";
import { Chip, EncabezadoPagina } from "@/components/ui";
import { datosMantenimiento } from "@/lib/datos-mantenimiento";
import { formatearPlata, hoyEnArgentina } from "@/lib/formato";
import { cuandoToca, estadoControl, kmActual, NOMBRE_ESTADO } from "@/lib/mantenimiento";
import { Tour } from "@/components/tour/Tour";

export const metadata: Metadata = { title: "Mantenimiento · TrakRoad" };

const ORDEN = { vencido: 0, proximo: 1, sin_datos: 2, ok: 3 } as const;

/** Las unidades con su km, lo más urgente de su plan y lo gastado en el año. */
export default async function Mantenimiento() {
  await exigirApp();
  const hoy = hoyEnArgentina();
  const d = await datosMantenimiento();
  const anio = hoy.slice(0, 4);

  const unidades = d.unidades.map((u) => {
    const km = kmActual(d.lecturas.filter((l) => l.unidad_id === u.id));
    const controles = d.controles
      .filter((c) => c.unidad_id === u.id && c.activo)
      .map((c) => ({ c, e: estadoControl(c, d.mantenimientos, km?.km ?? null, hoy) }))
      .sort((a, b) => ORDEN[a.e.estado] - ORDEN[b.e.estado]);
    const gastado = d.mantenimientos.filter((m) => m.unidad_id === u.id && !m.anulado_en && m.fecha.startsWith(anio)).reduce((s, m) => s + m.monto_centavos, 0);
    return { u, km, controles, gastado };
  });

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoPagina titulo="Mantenimiento" acciones={<Tour id="mantenimiento" />} />
      <p className="max-w-3xl text-base text-tinta-2">Service, vencimientos y reparaciones de cada unidad. Los km salen solos de los tickets de combustible y de los viajes.</p>
      {unidades.length === 0 ? (
        <p className="rounded-tarjeta bg-superficie p-4 text-base text-tinta-3 shadow-tarjeta">No hay unidades activas.</p>
      ) : (
        <ul data-tour="unidades-mantenimiento" className="grid gap-3 lg:grid-cols-2">
          {unidades.map(({ u, km, controles, gastado }) => {
            const urgente = controles[0];
            const avisos = controles.filter((x) => x.e.estado === "vencido" || x.e.estado === "proximo").length;
            return (
              <li key={u.id}>
                <Link
                  href={`/mantenimiento/${u.id}`}
                  className={`flex flex-col gap-1 rounded-tarjeta bg-superficie p-4 shadow-tarjeta active:bg-slate-50 ${urgente?.e.estado === "vencido" ? "border-l-4 border-peligro" : ""}`}
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-lg font-semibold break-words">{u.nombre}</span>
                    {urgente && avisos > 0 && (
                      <span data-tour="aviso-mantenimiento">
                        <Chip tono={TONO_ESTADO[urgente.e.estado]}>{avisos === 1 ? `1 aviso` : `${avisos} avisos`}</Chip>
                      </span>
                    )}
                  </span>
                  <span className="text-base text-tinta-2 tabular-nums">{km ? `${new Intl.NumberFormat("es-AR").format(km.km)} km` : "Km sin datos"}</span>
                  {urgente ? (
                    <span className="text-sm text-tinta-3">
                      {urgente.c.nombre}: {urgente.e.estado === "sin_datos" ? NOMBRE_ESTADO.sin_datos.toLowerCase() : cuandoToca(urgente.e)}
                    </span>
                  ) : (
                    <span className="text-sm text-tinta-3">Sin plan todavía</span>
                  )}
                  {gastado > 0 && <span className="text-sm text-tinta-3">Gastado en {anio}: {formatearPlata(gastado)}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
