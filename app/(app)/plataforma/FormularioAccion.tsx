"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Boton, type TamanoBoton, type VarianteBoton } from "@/components/ui";
import type { ResultadoAccion } from "./acciones";

/**
 * Un botón del backoffice que cambia algo: muestra el error de la base (si no se pudo) y, si pasaron
 * más de 15 minutos desde el Face ID, ofrece volver a identificarse y vuelve a la misma pantalla.
 */
export function FormularioAccion({
  accion,
  ocultos,
  texto,
  etiqueta,
  variante = "secundario",
  tamano = "compacto",
  volver,
  children,
  className = "",
  exito,
}: {
  accion: (previo: ResultadoAccion, datos: FormData) => Promise<ResultadoAccion>;
  ocultos: Record<string, string>;
  texto: string;
  etiqueta?: string;
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  /** A dónde volver después de identificarse con Face ID. */
  volver: string;
  children?: React.ReactNode;
  className?: string;
  /** Texto a mostrar cuando sale bien (si no, la pantalla se actualiza sola). */
  exito?: string;
}) {
  const [r, enviar, enviando] = useActionState(accion, { error: null });
  return (
    <form action={enviar} className={className}>
      {Object.entries(ocultos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <Boton type="submit" variante={variante} tamano={tamano} enviando={enviando} aria-label={etiqueta}>
        {texto}
      </Boton>
      {r.ok && exito && (
        <p role="status" className="text-sm font-medium break-words text-exito-fuerte">
          {r.aviso ?? exito}
        </p>
      )}
      {r.error && (
        <p role="alert" className="text-sm font-medium break-words text-peligro">
          {r.error}{" "}
          {r.reautenticar && (
            <Link href={`/desbloquear?volver=${encodeURIComponent(volver)}`} className="underline">
              Identificarme con Face ID
            </Link>
          )}
        </p>
      )}
    </form>
  );
}
