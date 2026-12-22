export type TonoChip = "neutro" | "info" | "exito" | "advertencia" | "peligro" | "violeta";

const TONOS: Record<TonoChip, string> = {
  neutro: "bg-apagado text-tinta-2",
  info: "bg-primario-suave text-primario-fuerte",
  exito: "bg-exito-suave text-exito-fuerte",
  advertencia: "bg-advertencia-suave text-advertencia-fuerte",
  peligro: "bg-peligro-suave text-peligro-fuerte",
  violeta: "bg-violeta-suave text-violeta-tinta",
};

/** Etiqueta de estado (viaje, cobro, etapa). Solo informa: no se toca. */
export function Chip({ tono = "neutro", children }: { tono?: TonoChip; children: React.ReactNode }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${TONOS[tono]}`}>{children}</span>;
}
