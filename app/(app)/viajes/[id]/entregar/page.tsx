import { exigirFuncion } from "@/lib/datos-funciones";
import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormularioEntrega } from "@/components/entrega/FormularioEntrega";
import type { AutoAEntregar } from "@/lib/constancias";
import { obtenerSesion } from "@/lib/datos";
import { codigoViaje } from "@/lib/formato";
import { crearClienteServidor } from "@/lib/supabase/server";
import { entregarDesdeApp } from "./actions";

export const metadata: Metadata = { title: "Entregar con firma · TrakRoad" };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Entregar con firma desde la app (el dueño con la camioneta, o administración en la oficina). */
export default async function EntregarConFirma({ params }: PageProps<"/viajes/[id]/entregar">) {
  await exigirApp();
  await exigirFuncion("constancia");
  const { id } = await params;
  if (!ES_UUID.test(id)) notFound();
  const supabase = await crearClienteServidor();
  const [{ perfil }, { data: autos }, { data: viaje }] = await Promise.all([
    obtenerSesion(),
    supabase.rpc("autos_para_entregar_app", { p_viaje_id: id }),
    supabase.from("viajes").select("numero, origen, destino, estado").eq("id", id).maybeSingle(),
  ]);
  if (!autos || !viaje) notFound();

  async function registrar(d: Parameters<typeof entregarDesdeApp>[1]) {
    "use server";
    return entregarDesdeApp(id, d);
  }

  return (
    <div className="flex flex-col gap-4 lg:max-w-2xl">
      <Link href={`/viajes/${id}`} className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
        ← Viaje {codigoViaje(viaje.numero)}
      </Link>
      <h1 className="text-2xl font-bold break-words">
        Entregar con firma · {viaje.origen} → {viaje.destino}
      </h1>
      {viaje.estado === "cerrado" || viaje.estado === "cancelado" ? (
        <p className="rounded-2xl bg-superficie p-5 text-base text-tinta-3 shadow-sm">El viaje está {viaje.estado}: ya no se registran entregas.</p>
      ) : (
        <FormularioEntrega autos={autos as AutoAEntregar[]} empresa={perfil?.empresa ?? ""} registrar={registrar} viajeId={id} remitente={perfil?.nombre ?? null} />
      )}
    </div>
  );
}
