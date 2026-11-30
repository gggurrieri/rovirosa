/** Pares título → valor (precio, cobrado, saldo…). En filas o en grilla de columnas. */
export function ListaDatos({ datos, columnas = 0 }: { datos: { titulo: React.ReactNode; valor: React.ReactNode; destacado?: boolean }[]; columnas?: 0 | 2 | 3 }) {
  const grilla = columnas ? `grid gap-3 ${columnas === 2 ? "grid-cols-2" : "grid-cols-3"}` : "flex flex-col divide-y divide-borde";
  return (
    <dl className={grilla}>
      {datos.map((d, i) => (
        <div key={i} className={columnas ? "min-w-0" : "flex items-baseline justify-between gap-3 py-2"}>
          <dt className="text-sm text-tinta-3">{d.titulo}</dt>
          <dd className={`tabular-nums ${d.destacado ? "text-lg font-bold" : "text-base font-medium"}`}>{d.valor}</dd>
        </div>
      ))}
    </dl>
  );
}
