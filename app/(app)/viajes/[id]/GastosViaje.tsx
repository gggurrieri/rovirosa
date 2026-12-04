import { ListaGastos } from "@/components/gastos/ListaGastos";
import { gastosDelViaje } from "@/lib/datos-gastos";
import { formatearPlata } from "@/lib/formato";
import { formatearLitros, resumirGastos } from "@/lib/gastos";
import { CargarGasto } from "./CargarGasto";

/** Gastos del viaje: total, detalle con revisión, y cargar uno desde la oficina. */
export async function GastosViaje({ viajeId, estado, salida, hoy }: { viajeId: string; estado: string; salida: string; hoy: string }) {
  const gastos = await gastosDelViaje(viajeId);
  const r = resumirGastos(gastos);
  const abierto = estado !== "cerrado" && estado !== "cancelado";
  return (
    <section aria-label="Gastos del viaje" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Gastos ({r.cantidad})</h2>
        {r.cantidad > 0 && <p className="text-base font-semibold tabular-nums">{formatearPlata(r.total_centavos)}</p>}
      </div>
      {r.cantidad > 0 && (
        <p className="text-sm text-tinta-3">
          Combustible {formatearPlata(r.por_tipo.combustible)}
          {r.litros > 0 && ` (${formatearLitros(r.litros)})`} · Peajes {formatearPlata(r.por_tipo.peaje)} · Viáticos {formatearPlata(r.por_tipo.viatico)}
          {r.por_tipo.otro > 0 && ` · Otros ${formatearPlata(r.por_tipo.otro)}`}
          {r.sin_revisar > 0 && ` · ${r.sin_revisar} sin revisar`}
        </p>
      )}
      {gastos.length > 0 ? (
        <ListaGastos gastos={gastos} conViaje={false} />
      ) : (
        <p className="rounded-2xl bg-white p-4 text-base text-slate-600 shadow-sm">
          Todavía no hay gastos. El chofer los carga desde su link (con la foto del ticket), o cargalos acá.
        </p>
      )}
      {abierto && <CargarGasto viajeId={viajeId} salida={salida} hoy={hoy} />}
    </section>
  );
}
