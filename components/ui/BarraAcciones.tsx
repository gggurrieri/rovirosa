/**
 * Acciones de un formulario largo. En el celular queda fija arriba de la barra de navegación
 * ; en la computadora va en línea (o fija abajo, con `fija`).
 */
export function BarraAcciones({ children, resumen, fija = false }: { children: React.ReactNode; resumen?: React.ReactNode; fija?: boolean }) {
  // fija: también en la computadora queda pegada abajo (formularios largos como "Nuevo viaje")
  return (
    <div
      data-barra-acciones
      className={`sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col gap-2 border-t border-borde bg-superficie/95 px-4 py-3 shadow-barra backdrop-blur lg:mx-0 lg:flex-row lg:items-center lg:justify-end lg:rounded-tarjeta lg:border-0 lg:px-5 ${fija ? "lg:bottom-4" : "lg:static lg:shadow-tarjeta"}`}
    >
      {resumen && <div className="min-w-0 text-base text-tinta-2 lg:mr-auto">{resumen}</div>}
      <div className="flex flex-col gap-2 lg:flex-row">{children}</div>
    </div>
  );
}
