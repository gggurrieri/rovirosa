/** Lugar reservado mientras carga (en vez de un "Cargando…" que salta). */
export function Esqueleto({ filas = 3, alto = "h-28" }: { filas?: number; alto?: string }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Cargando">
      <div className="h-8 w-32 animate-pulse rounded-control bg-slate-200" />
      {Array.from({ length: filas }, (_, n) => (
        <div key={n} className={`${alto} animate-pulse rounded-tarjeta bg-slate-200`} />
      ))}
    </div>
  );
}
