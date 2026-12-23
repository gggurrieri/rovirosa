"use client";

import { useFormStatus } from "react-dom";

/** Botón de envío que se deshabilita y cambia el texto mientras manda (un doble toque no repite). */
export function BotonEnviar({
  texto,
  enviando = "Un momento…",
  className,
  nombre,
  valor,
}: {
  texto: React.ReactNode;
  enviando?: string;
  className: string;
  /** Para formularios con dos botones: cuál se tocó viaja con el formulario. */
  nombre?: string;
  valor?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={nombre} value={valor} disabled={pending} className={`${className} disabled:opacity-60`}>
      {pending ? enviando : texto}
    </button>
  );
}
