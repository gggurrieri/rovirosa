"use client";

/**
 * Interruptor sí/no (role=switch). Toda la fila se toca (mínimo 56 px de alto): título, detalle
 * opcional y la perilla a la derecha. Cambia al instante; quien lo usa decide cuándo guardar.
 */
export function Interruptor({
  titulo,
  detalle,
  activo,
  onCambiar,
  deshabilitado = false,
}: {
  titulo: React.ReactNode;
  detalle?: React.ReactNode;
  activo: boolean;
  onCambiar: (activo: boolean) => void;
  deshabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      disabled={deshabilitado}
      onClick={() => onCambiar(!activo)}
      className="flex min-h-accion w-full items-center justify-between gap-4 py-2 text-left disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primario"
    >
      <span className="min-w-0">
        <span className="block text-base font-semibold text-tinta">{titulo}</span>
        {detalle && <span className="block text-sm text-tinta-3">{detalle}</span>}
      </span>
      <span aria-hidden="true" className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${activo ? "bg-primario" : "bg-borde-campo"}`}>
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${activo ? "left-7" : "left-1"}`} />
      </span>
    </button>
  );
}
