import Link from "next/link";
import { BotonRecordar } from "@/components/BotonRecordar";
import { BotonYaLlame } from "@/components/BotonYaLlame";
import { Montos } from "@/components/Montos";
import { type Etapa, type FilaCobranza, linkLlamada, nombreEtapa } from "@/lib/cobranza";

/** Etiqueta de la etapa que toca: ámbar el 1.º, rojo el 2.º y la llamada. */
export function ChipEtapa({ etapa }: { etapa: Etapa }) {
  if (etapa === 0) return null;
  const color = etapa === 1 ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800";
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${color}`}>{nombreEtapa(etapa)}</span>;
}

const Encabezado = ({ f, color }: { f: FilaCobranza; color: string }) => (
  <>
    <div className="flex items-start justify-between gap-3">
      <Link href={`/clientes/${f.cliente_id}`} className="inline-flex min-h-toque min-w-0 items-center text-base font-semibold break-words">
        {f.nombre}
      </Link>
      <p className={`flex min-h-toque shrink-0 items-center text-right text-base font-bold tabular-nums ${color}`}>
        <Montos montos={f.saldo} />
      </p>
    </div>
    <p className="flex flex-wrap items-center gap-2 text-sm text-tinta-3">
      <ChipEtapa etapa={f.etapa} />
      <span>debe desde hace {f.dias} días</span>
    </p>
  </>
);

/** Recordatorios por WhatsApp que tocan hoy (1.º o 2.º). */
export function ListaParaReclamar({ filas, total, clase = "" }: { filas: FilaCobranza[]; total: number; clase?: string }) {
  if (filas.length === 0) return null;
  return (
    <section aria-label="Para reclamar" className={`flex flex-col gap-2 ${clase}`}>
      <TituloSeccion titulo="Para reclamar" cantidad={total} />
      <ul className="divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta">
        {filas.map((f) => (
          <li key={f.cliente_id} className="p-4">
            <Encabezado f={f} color="text-red-700" />
            <div className="mt-3">
              <BotonRecordar clienteId={f.cliente_id} grande contenido="Recordar por WhatsApp" />
            </div>
          </li>
        ))}
      </ul>
      {total > filas.length && (
        <Link href="/cobros" className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
          Ver los {total} en Cobros →
        </Link>
      )}
    </section>
  );
}

/** Clientes con mucho atraso: mejor una llamada del dueño que otro mensaje. */
export function ListaParaLlamar({ filas, total, clase = "" }: { filas: FilaCobranza[]; total: number; clase?: string }) {
  if (filas.length === 0) return null;
  return (
    <section aria-label="Para que llames vos" className={`flex flex-col gap-2 ${clase}`}>
      <div>
        <TituloSeccion titulo="Para que llames vos" cantidad={total} />
        <p className="text-sm text-tinta-3">Pasó el último plazo y siguen sin pagar. Una llamada tuya suele destrabarlo.</p>
      </div>
      <ul className="divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta">
        {filas.map((f) => {
          const tel = linkLlamada(f.whatsapp);
          return (
            <li key={f.cliente_id} className="p-4">
              <Encabezado f={f} color="text-red-800" />
              <div className="mt-1 flex flex-wrap items-start justify-between gap-x-3">
                {tel ? (
                  <a href={tel} className="flex min-h-11 items-center gap-1 px-2 text-sm font-semibold text-sky-800">
                    Llamar
                  </a>
                ) : (
                  <Link href={`/clientes/${f.cliente_id}#contacto`} className="flex min-h-11 items-center px-2 text-sm font-medium text-sky-800">
                    Cargar el teléfono
                  </Link>
                )}
                <BotonYaLlame clienteId={f.cliente_id} />
              </div>
            </li>
          );
        })}
      </ul>
      {total > filas.length && (
        <Link href="/cobros" className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
          Ver los {total} en Cobros →
        </Link>
      )}
    </section>
  );
}

/** Título de una sección de Inicio: el nombre y, en gris, cuántos hay. */
export function TituloSeccion({ titulo, cantidad, tono }: { titulo: string; cantidad?: number; tono?: "peligro" | "advertencia" }) {
  const color = tono === "peligro" ? "text-peligro-fuerte" : tono === "advertencia" ? "text-advertencia-fuerte" : "text-tinta";
  return (
    <h2 className={`text-lg font-semibold ${color}`}>
      {titulo}
      {cantidad !== undefined && (
        <>
          {" "}
          <span className="font-normal text-tinta-3 tabular-nums">({cantidad})</span>
        </>
      )}
    </h2>
  );
}
