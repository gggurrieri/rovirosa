"use client";

import { type InputHTMLAttributes, useLayoutEffect, useRef, useState } from "react";
import { cursorDespuesDeFormatear, formatearMontoEscrito } from "@/lib/formato";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "type" | "inputMode"> & {
  /** Controlado: el texto ya formateado ("1.250.000,50"). */
  value?: string;
  /** No controlado (formularios con `name`): el valor inicial. */
  defaultValue?: string;
  onCambiar?: (texto: string) => void;
};

/**
 * Campo de monto con formato argentino mientras se escribe: punto de miles y coma decimal.
 * Teclado numérico con coma en el celular. Lo que muestra es lo que lee `parsearPlata`.
 */
export function CampoPlata({ value, defaultValue, onCambiar, ...resto }: Props) {
  const [propio, setPropio] = useState(() => formatearMontoEscrito(defaultValue ?? ""));
  const texto = value ?? propio;
  const ref = useRef<HTMLInputElement>(null);
  const cursor = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (cursor.current !== null && ref.current && document.activeElement === ref.current) {
      ref.current.setSelectionRange(cursor.current, cursor.current);
    }
    cursor.current = null;
  });

  return (
    <input
      {...resto}
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={texto}
      onChange={(e) => {
        const crudo = e.target.value;
        const nuevo = formatearMontoEscrito(crudo, texto);
        cursor.current = cursorDespuesDeFormatear(crudo, e.target.selectionStart ?? crudo.length, nuevo);
        if (value === undefined) setPropio(nuevo);
        onCambiar?.(nuevo);
      }}
    />
  );
}
