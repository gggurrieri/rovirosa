import Link from "next/link";
import { Chip, type TonoChip } from "@/components/ui";
import { type Comparacion, formatearDesvio, NOMBRE_FUENTE, type Semaforo } from "@/lib/combustible";
import { formatearLitros } from "@/lib/gastos";

const TONO: Record<Semaforo, TonoChip> = { verde: "exito", amarillo: "advertencia", rojo: "peligro" };
const ACENTO: Record<Semaforo, string> = { verde: "border-exito", amarillo: "border-advertencia", rojo: "border-peligro" };
const TEXTO: Record<Semaforo, string> = { verde: "Dentro de lo esperado", amarillo: "Un poco más de lo esperado", rojo: "Mucho más de lo esperado" };

/**
 * Combustible del viaje: litros esperados contra los de los tickets.
 * Sin con qué comparar, dice qué falta (nunca muestra un porcentaje inventado).
 */
export function TarjetaCombustible({ c, esDueno }: { c: Comparacion; esDueno: boolean }) {
  const cargarConsumo = esDueno ? (
    <Link href="/configuracion/combustible" className="font-semibold text-primario">
      Cargá cuánto gasta esta unidad →
    </Link>
  ) : (
    "Pedile al dueño que cargue cuánto gasta esta unidad (Configuración → Combustible)."
  );

  let cuerpo: React.ReactNode;
  let acento = "border-borde";
  switch (c.estado) {
    case "en_curso":
      cuerpo = <p>{c.litros > 0 ? `${formatearLitros(c.litros)} cargados hasta ahora.` : "Todavía no hay cargas."} Se compara cuando el viaje termina (falta la vuelta).</p>;
      break;
    case "sin_cargas":
      acento = "border-advertencia";
      cuerpo = (
        <p>
          No hay tickets de combustible en este viaje{c.esperado ? ` (se esperaban ${formatearLitros(c.esperado)})` : ""}. ¿Faltan cargar?
        </p>
      );
      break;
    case "sin_esperado":
      cuerpo = (
        <p>
          {formatearLitros(c.litros)} cargados. {c.sinUnidad ? "El viaje no tiene unidad: no se puede comparar." : <>Sin consumo esperado para comparar. {cargarConsumo}</>}
        </p>
      );
      break;
    case "cargas_sin_litros":
      acento = "border-advertencia";
      cuerpo = (
        <p>
          {c.sinLitros === 1 ? "Hay 1 carga" : `Hay ${c.sinLitros} cargas`} sin litros: no se puede comparar. Completá los litros del ticket (o anulala y cargala de nuevo).
        </p>
      );
      break;
    case "comparado":
      acento = ACENTO[c.semaforo];
      cuerpo = (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div>
              <dt className="text-sm text-tinta-3">Esperado</dt>
              <dd className="text-lg font-bold tabular-nums">{formatearLitros(c.esperado)}</dd>
            </div>
            <div>
              <dt className="text-sm text-tinta-3">Cargado</dt>
              <dd className="text-lg font-bold tabular-nums">{formatearLitros(c.litros)}</dd>
            </div>
            <div>
              <dt className="text-sm text-tinta-3">Desvío</dt>
              <dd className="text-lg font-bold tabular-nums">{formatearDesvio(c.desvio)}</dd>
            </div>
          </dl>
          <p className="text-sm text-tinta-3">Esperado según {NOMBRE_FUENTE[c.fuente]}.</p>
          {c.faltanTickets && <p className="text-sm font-medium text-advertencia-fuerte">Es mucho menos de lo esperado: revisá si faltan tickets por cargar.</p>}
        </>
      );
      break;
  }

  return (
    <section aria-label="Combustible del viaje" className={`flex flex-col gap-2 rounded-tarjeta border-l-4 bg-superficie p-4 text-base text-tinta-2 shadow-tarjeta ${acento}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-tinta">⛽ Combustible</h3>
        {c.estado === "comparado" && <Chip tono={TONO[c.semaforo]}>{TEXTO[c.semaforo]}</Chip>}
      </div>
      {cuerpo}
    </section>
  );
}
