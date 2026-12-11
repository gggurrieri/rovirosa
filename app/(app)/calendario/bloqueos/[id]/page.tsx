import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { COLOR_MOTIVO, NOMBRE_MOTIVO } from "@/lib/calendario";
import { obtenerBloqueo } from "@/lib/datos-calendario";
import { formatearFecha } from "@/lib/formato";
import { MenuMas } from "@/components/MenuMas";
import { FormularioAnular } from "./FormularioAnular";

export const metadata: Metadata = { title: "Bloqueo · TrakRoad" };

export default async function Bloqueo({ params, searchParams }: PageProps<"/calendario/bloqueos/[id]">) {
  await exigirApp();
  const { id } = await params;
  const { anular } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const b = await obtenerBloqueo(id);
  if (!b) notFound();
  return (
    <div className="flex flex-col gap-4 lg:max-w-xl">
      <Link href={`/calendario?desde=${b.desde}`} className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
        ← Calendario
      </Link>
      <section className={`rounded-2xl border-l-8 bg-white p-5 shadow-sm ${COLOR_MOTIVO[b.motivo].borde}`}>
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-2xl font-bold">
            {NOMBRE_MOTIVO[b.motivo]} · {b.quien}
          </h1>
          {!b.anulado_en && (
            <MenuMas etiqueta="Más opciones del bloqueo" className="-mt-1 -mr-2 shrink-0">
              <Link
                href={`/calendario/bloqueos/${b.id}?anular=1`}
                replace
                scroll={false}
                className="flex min-h-toque items-center rounded-lg px-3 text-base font-medium text-peligro hover:bg-peligro-suave"
              >
                Anular bloqueo…
              </Link>
            </MenuMas>
          )}
        </div>
        <p className="mt-1 text-base text-slate-700">
          Del {formatearFecha(b.desde)} al {formatearFecha(b.hasta)}
        </p>
        {b.notas && <p className="mt-2 text-base text-slate-600">{b.notas}</p>}
        {b.anulado_en && <p className="mt-2 text-base font-medium text-red-700">Anulado: {b.anulado_motivo}</p>}
        {!b.anulado_en && (
          <Link
            href={`/calendario/bloqueos/${b.id}/editar`}
            className="mt-4 inline-flex min-h-toque items-center justify-center rounded-xl border border-borde-campo bg-white px-5 text-base font-semibold text-primario active:bg-slate-50"
          >
            ✏️ Cambiar fechas o motivo
          </Link>
        )}
      </section>
      {!b.anulado_en && anular === "1" && <FormularioAnular id={b.id} />}
    </div>
  );
}
