import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PanelUnidad } from "@/components/mantenimiento/PanelUnidad";
import { EncabezadoPagina } from "@/components/ui";
import { obtenerSesion } from "@/lib/datos";
import { datosMantenimiento } from "@/lib/datos-mantenimiento";
import { formatearPlata, hoyEnArgentina } from "@/lib/formato";
import { costoPorKm, estadoControl, kmActual, NOMBRE_FUENTE_KM, reglaControl } from "@/lib/mantenimiento";

export const metadata: Metadata = { title: "Mantenimiento · TrakRoad" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Una unidad: km, plan con su estado, registrar un mantenimiento e historial con costos. */
export default async function MantenimientoUnidad({ params }: PageProps<"/mantenimiento/[unidad]">) {
  await exigirApp();
  const { unidad: unidadId } = await params;
  if (!UUID.test(unidadId)) notFound();
  const hoy = hoyEnArgentina();
  const [d, { perfil }] = await Promise.all([datosMantenimiento(unidadId), obtenerSesion()]);
  const unidad = d.unidades[0];
  if (!unidad) notFound();

  const km = kmActual(d.lecturas);
  const controles = d.controles
    .filter((c) => c.activo)
    .map((c) => ({ id: c.id, nombre: c.nombre, regla: reglaControl(c), estado: estadoControl(c, d.mantenimientos, km?.km ?? null, hoy) }));
  const nombreControl = new Map(d.controles.map((c) => [c.id, c.nombre]));
  const historial = d.mantenimientos.map((m) => ({
    id: m.id,
    fecha: m.fecha,
    que: m.control_id ? (nombreControl.get(m.control_id) ?? "Mantenimiento") : (m.detalle ?? "Reparación"),
    km: m.km,
    monto_centavos: m.monto_centavos,
    proveedor: m.proveedor,
    detalle: m.control_id ? m.detalle : null,
    con_foto: m.con_foto,
    anulado_motivo: m.anulado_motivo,
  }));

  // Costo de los últimos 12 meses y, si se sabe, por km recorrido en ese tiempo
  const desde = `${Number(hoy.slice(0, 4)) - 1}${hoy.slice(4)}`;
  const validos = d.mantenimientos.filter((m) => !m.anulado_en && m.fecha > desde);
  const total = validos.reduce((s, m) => s + m.monto_centavos, 0);
  const kmAntes = kmActual(d.lecturas.filter((l) => l.fecha <= desde));
  const porKm = km && kmAntes ? costoPorKm(total, km.km - kmAntes.km) : null;

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoPagina volver={{ href: "/mantenimiento", texto: "Mantenimiento" }} titulo={unidad.nombre} />
      {total > 0 && (
        <p className="text-base text-tinta-2">
          Últimos 12 meses: <strong className="tabular-nums">{formatearPlata(total)}</strong> en {validos.length} {validos.length === 1 ? "mantenimiento" : "mantenimientos"}
          {porKm !== null && ` · ${formatearPlata(porKm)} por km`}
        </p>
      )}
      <PanelUnidad
        unidadId={unidad.id}
        hoy={hoy}
        km={km ? { valor: km.km, fecha: km.fecha, fuente: NOMBRE_FUENTE_KM[km.fuente], descartadas: km.descartadas } : null}
        controles={controles}
        historial={historial}
        esDueno={perfil?.rol === "dueno"}
      />
    </div>
  );
}
