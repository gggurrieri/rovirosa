import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FormularioBloqueo } from "../../../bloquear/FormularioBloqueo";
import { obtenerBloqueo } from "@/lib/datos-calendario";

export const metadata: Metadata = { title: "Editar bloqueo · TrakRoad" };

/** Cambiar fechas, motivo o notas de un bloqueo. Qué se bloquea no cambia: para eso se anula y se carga otro. */
export default async function EditarBloqueo({ params }: PageProps<"/calendario/bloqueos/[id]/editar">) {
  await exigirApp();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const b = await obtenerBloqueo(id);
  if (!b) notFound();
  if (b.anulado_en) redirect(`/calendario/bloqueos/${b.id}`);
  return (
    <div className="flex flex-col gap-4 lg:max-w-xl">
      <Link href={`/calendario/bloqueos/${b.id}`} className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
        ← Bloqueo
      </Link>
      <h1 className="text-2xl font-bold">Editar bloqueo · {b.quien}</h1>
      <p className="text-base text-slate-600">
        Cambiá las fechas, el motivo o las notas. Si te equivocaste de unidad o de chofer, anulalo y cargá otro.
      </p>
      <FormularioBloqueo unidades={[]} choferes={[]} que="" desde={b.desde} bloqueo={b} />
    </div>
  );
}
