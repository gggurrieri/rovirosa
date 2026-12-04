import Link from "next/link";
import { Chip, type TonoChip } from "@/components/ui";
import { formatearDesvio, type ResumenGrupo, type Semaforo } from "@/lib/combustible";
import { formatearPlata } from "@/lib/formato";
import { formatearLitros } from "@/lib/gastos";

const TONO: Record<Semaforo, TonoChip> = { verde: "exito", amarillo: "advertencia", rojo: "peligro" };

function Desvio({ g }: { g: ResumenGrupo }) {
  if (g.desvio === null || !g.semaforo) return <span className="text-sm text-tinta-3">Sin comparar</span>;
  return <Chip tono={TONO[g.semaforo]}>{formatearDesvio(g.desvio)}</Chip>;
}

/**
 * Combustible del período por unidad o por chofer: litros, pesos y desvío contra lo esperado
 * (solo viajes terminados y con consumo cargado). El peor desvío, arriba.
 */
export function ResumenCombustible({
  titulo,
  grupos,
  consumoReal,
  esDueno,
}: {
  titulo: string;
  grupos: ResumenGrupo[];
  /** Litros cada 100 km medidos con el tablero (solo por unidad). */
  consumoReal?: Map<string, { litros_cada_100km: number; km: number; tramos: number }>;
  esDueno: boolean;
}) {
  const sinComparar = grupos.every((g) => g.comparados === 0);
  const detalle = (g: ResumenGrupo) => {
    const real = g.clave ? consumoReal?.get(g.clave) : undefined;
    return [
      `${g.viajes} viaje${g.viajes === 1 ? "" : "s"}`,
      g.comparados !== g.viajes ? `${g.comparados} comparado${g.comparados === 1 ? "" : "s"}` : null,
      real ? `${real.litros_cada_100km.toLocaleString("es-AR")} L/100 km medidos en ${real.km.toLocaleString("es-AR")} km` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <section aria-label={titulo} className="flex flex-col gap-2 rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
      <h2 className="text-lg font-semibold">{titulo}</h2>
      <ul className="flex flex-col divide-y divide-borde">
        {grupos.map((g) => (
          <li key={g.clave ?? "sin"} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="font-medium text-tinta">{g.nombre}</p>
              <p className="text-sm text-tinta-3">{detalle(g)}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <p className="text-sm font-semibold tabular-nums">
                {formatearLitros(g.litros)} · {formatearPlata(g.pesos)}
              </p>
              <Desvio g={g} />
            </div>
          </li>
        ))}
      </ul>
      {sinComparar && (
        <p className="text-sm text-tinta-3">
          Para comparar contra lo esperado hacen falta viajes terminados y el consumo de cada unidad.{" "}
          {esDueno && (
            <Link href="/configuracion/combustible" className="font-semibold text-primario">
              Cargar consumo →
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
