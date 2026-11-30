/** Pantalla o lista sin datos: dice qué pasa y qué hacer. */
export function EstadoVacio({ icono, texto, accion }: { icono?: string; texto: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-tarjeta bg-superficie p-6 text-center shadow-tarjeta">
      {icono && (
        <p className="text-4xl" aria-hidden="true">
          {icono}
        </p>
      )}
      <p className="text-base text-tinta-2">{texto}</p>
      {accion}
    </div>
  );
}
