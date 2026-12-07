import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EditorPlan } from "@/components/mantenimiento/EditorPlan";
import { EncabezadoPagina } from "@/components/ui";
import { obtenerSesion } from "@/lib/datos";
import { datosMantenimiento } from "@/lib/datos-mantenimiento";
import { hoyEnArgentina } from "@/lib/formato";
import { plantillasPara } from "@/lib/mantenimiento";

export const metadata: Metadata = { title: "Plan de mantenimiento · TrakRoad" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El plan de mantenimiento de una unidad: lo arma el dueño (la base también lo exige). */
export default async function PlanUnidad({ params }: PageProps<"/mantenimiento/[unidad]/plan">) {
  await exigirApp();
  const { unidad: unidadId } = await params;
  if (!UUID.test(unidadId)) notFound();
  const [d, { perfil }] = await Promise.all([datosMantenimiento(unidadId), obtenerSesion()]);
  const unidad = d.unidades[0];
  if (!unidad) notFound();
  const volver = { href: `/mantenimiento/${unidad.id}`, texto: unidad.nombre };

  if (perfil?.rol !== "dueno") {
    return (
      <div className="flex flex-col gap-4 lg:max-w-xl">
        <EncabezadoPagina volver={volver} titulo="Plan de mantenimiento" />
        <p className="rounded-tarjeta bg-superficie p-5 text-base text-tinta-2 shadow-tarjeta">El plan lo arma el dueño. Vos podés registrar lo que se hizo desde la unidad.</p>
        <Link href={volver.href} className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
          Volver a {unidad.nombre}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoPagina volver={volver} titulo="Plan de mantenimiento" />
      <p className="max-w-xl text-base text-tinta-2">Qué hay que hacerle a {unidad.nombre} y cada cuánto. La app avisa en Inicio cuando se acerca o se pasa.</p>
      <EditorPlan
        unidadId={unidad.id}
        controles={d.controles}
        plantillas={plantillasPara(
          d.controles.map((c) => c.nombre),
          unidad.intervalo_service_km,
        )}
        hoy={hoyEnArgentina()}
      />
    </div>
  );
}
