/** Mientras se arma la página del seguimiento: el encabezado y 5 tarjetas en gris (autos y próximas salidas). */
export default function Cargando() {
  return (
    <main data-cargando-pantalla className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-10" aria-busy="true" aria-label="Cargando">
      <div className="flex flex-col gap-2">
        <div className="h-5 w-28 animate-pulse rounded-control bg-apagado" />
        <div className="h-8 w-64 animate-pulse rounded-control bg-apagado" />
        <div className="h-4 w-48 animate-pulse rounded-control bg-apagado" />
      </div>
      {[0, 1, 2, 3, 4].map((n) => (
        <div key={n} className="h-36 animate-pulse rounded-tarjeta bg-apagado" />
      ))}
    </main>
  );
}
