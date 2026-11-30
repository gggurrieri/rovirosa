import { Chip, type TonoChip } from "@/components/ui";
import type { EstadoViaje } from "@/lib/viajes";

const ESTADOS: Record<EstadoViaje, { texto: string; tono: TonoChip }> = {
  programado: { texto: "Programado", tono: "neutro" },
  en_retiro: { texto: "En retiro", tono: "advertencia" },
  en_viaje: { texto: "En viaje", tono: "info" },
  entregado: { texto: "Entregado", tono: "exito" },
  cerrado: { texto: "Cerrado", tono: "neutro" },
  reprogramado: { texto: "Reprogramado", tono: "violeta" },
  cancelado: { texto: "Cancelado", tono: "peligro" },
};

export function ChipEstado({ estado }: { estado: EstadoViaje }) {
  const { texto, tono } = ESTADOS[estado] ?? { texto: estado, tono: "neutro" };
  return <Chip tono={tono}>{texto}</Chip>;
}
