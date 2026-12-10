import { ListaGastos } from "@/components/gastos/ListaGastos";
import { TarjetaCombustible } from "@/components/gastos/TarjetaCombustible";
import { compararCombustible } from "@/lib/combustible";
import { combustibleDeViajes, umbralesCombustible } from "@/lib/datos-combustible";
import { gastosDelViaje } from "@/lib/datos-gastos";
import { monedasConCotizacion } from "@/lib/datos-mantenimiento";
import { formatearPlata } from "@/lib/formato";
import { formatearLitros, resumirGastos } from "@/lib/gastos";
import { CargarGasto } from "./CargarGasto";

/** Gastos del viaje: total, detalle con revisión, y cargar uno desde la oficina. */
export async function GastosViaje({
  viajeId,
  estado,
  salida,
  hoy,
  esDueno,
  conCombustible,
}: {
  viajeId: string;
  estado: string;
  salida: string;
  hoy: string;
  esDueno: boolean;
  /** Combustible esperado contra real: se esconde si la empresa lo tiene apagado. */
  conCombustible: boolean;
}) {
  const [gastos, [combustible], umbrales, monedas] = await Promise.all([gastosDelViaje(viajeId), combustibleDeViajes({ viajeId }), umbralesCombustible(), monedasConCotizacion()]);
  const r = resumirGastos(gastos);
  const abierto = estado !== "cerrado" && estado !== "cancelado";
  const comparacion = combustible ? compararCombustible(combustible, umbrales) : null;
  // Un viaje sin salir y sin cargas no necesita la tarjeta
  const conTarjeta = conCombustible && comparacion && !(comparacion.estado === "en_curso" && comparacion.litros === 0 && ["programado", "reprogramado"].includes(estado));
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
      {conTarjeta && <TarjetaCombustible c={comparacion} esDueno={esDueno} />}
      {gastos.length > 0 ? (
        <ListaGastos gastos={gastos} conViaje={false} />
      ) : (
        <p className="rounded-2xl bg-white p-4 text-base text-slate-600 shadow-sm">
          Todavía no hay gastos. El chofer los carga desde su link (con la foto del ticket), o cargalos acá.
        </p>
      )}
      {abierto && <CargarGasto viajeId={viajeId} salida={salida} hoy={hoy} monedas={monedas} />}
    </section>
  );
}
