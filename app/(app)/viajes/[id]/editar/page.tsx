import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChipEstado } from "@/components/ChipEstado";
import { codigoViaje } from "@/lib/formato";
import { obtenerOpcionesViaje, obtenerVersionViaje, obtenerViaje, viajeOriginal } from "@/lib/datos-viajes";
import { hayCalculoAutomatico } from "@/lib/ors";
import { FormularioEdicion } from "./FormularioEdicion";

export const metadata: Metadata = { title: "Editar viaje · TrakRoad" };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditarViaje({ params, searchParams }: PageProps<"/viajes/[id]/editar">) {
  await exigirApp();
  const { id } = await params;
  const sp = await searchParams;
  if (!ES_UUID.test(id)) notFound();
  // La versión se lee junto con el viaje: si alguien lo cambia mientras se edita,
  // al guardar la base lo detecta y no se pisa nada.
  const [viaje, version, opciones] = await Promise.all([obtenerViaje(id), obtenerVersionViaje(id), obtenerOpcionesViaje()]);
  if (!viaje) notFound();
  // «Cargar autos» desde una reserva de lugar: el cliente (si es de la empresa) y cuántos renglones
  const cargar = typeof sp.cargar === "string" && opciones.clientes.some((c) => c.id === sp.cargar) ? sp.cargar : null;
  const autos = Math.min(9, Math.max(1, Number(sp.autos) || 1));

  return (
    <div className="flex flex-col gap-4 lg:max-w-3xl">
      <Link href={`/viajes/${id}`} className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
        ← Viaje {codigoViaje(viaje.numero)}
      </Link>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Editar viaje {codigoViaje(viaje.numero)}</h1>
        <ChipEstado estado={viaje.estado} />
      </div>
      <FormularioEdicion
        key={version}
        viajeId={id}
        numero={viaje.numero}
        version={version}
        original={viajeOriginal(viaje)}
        opciones={opciones}
        lugaresUsados={[...new Set([...opciones.tarifas, ...opciones.agenda].flatMap((x) => [x.origen, x.destino]))]}
        conServicio={hayCalculoAutomatico()}
        precargar={cargar ? { cliente_id: cargar, autos } : null}
      />
    </div>
  );
}
