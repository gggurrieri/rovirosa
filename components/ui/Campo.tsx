import { useId } from "react";

/** Estilo único de los campos (input, select, textarea): 48 px, borde con 3:1 de contraste y foco visible. */
export const estiloCampo =
  "min-h-campo w-full rounded-control border border-borde-campo bg-superficie px-3 text-base text-tinta outline-none placeholder:text-tinta-3 focus:border-primario focus:ring-2 focus:ring-primario/30 disabled:bg-fondo disabled:text-tinta-3";
export const estiloTextarea = `${estiloCampo} py-2`;

/**
 * Etiqueta + campo + ayuda + error. El campo va como hijo y recibe el id por `idCampo`
 * (render prop), así la etiqueta y los mensajes quedan asociados para lectores de pantalla.
 */
export function Campo({
  etiqueta,
  ayuda,
  error,
  children,
}: {
  etiqueta: string;
  ayuda?: React.ReactNode;
  error?: string | null;
  children: (a11y: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const idAyuda = ayuda ? `${id}-ayuda` : undefined;
  const idError = error ? `${id}-error` : undefined;
  const describe = [idAyuda, idError].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-base font-medium text-tinta-2">
        {etiqueta}
      </label>
      {ayuda && (
        <p id={idAyuda} className="text-sm text-tinta-3">
          {ayuda}
        </p>
      )}
      {children({ id, "aria-describedby": describe, "aria-invalid": error ? true : undefined })}
      {error && (
        <p id={idError} role="alert" className="text-sm font-medium text-peligro">
          {error}
        </p>
      )}
    </div>
  );
}
