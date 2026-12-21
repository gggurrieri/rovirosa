"use client";

import { useId } from "react";
import { estiloCampo } from "@/components/ui";
import { AYUDA_PATENTE, avisoPatente, formatearPatente } from "@/lib/identificacion-auto";

/**
 * Patente y N.º de chasis de un auto (Nuevo viaje, Editar viaje → agregar auto y detalle del viaje).
 * Opcionales: no suman pasos a la carga rápida. En la interfaz nunca se dice «VIN».
 * Una patente que no parece argentina solo avisa (puede ser de otro país).
 * Con un auto ya cargado, lo que ya tiene se muestra como texto (patenteFija / chasisFijo) y solo
 * se puede completar lo que falta.
 */
export function CamposIdentificacion({
  numero,
  dominio,
  chasis,
  onCambiar,
  onSalir,
  patenteFija = null,
  chasisFijo = null,
}: {
  numero: number | string;
  dominio: string;
  chasis: string;
  onCambiar: (cambios: { dominio?: string; chasis?: string }) => void;
  /** Al salir de un campo (para buscar si ese auto ya está cargado). */
  onSalir?: () => void;
  patenteFija?: string | null;
  chasisFijo?: string | null;
}) {
  const idAyuda = useId();
  const aviso = patenteFija ? null : avisoPatente(dominio);
  const propiedades = {
    autoCapitalize: "characters",
    autoCorrect: "off",
    autoComplete: "off",
    spellCheck: false,
    onBlur: onSalir,
    className: `${estiloCampo} uppercase placeholder:normal-case`,
  } as const;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        {patenteFija ? (
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-sm text-tinta-3">Patente</span>
            <p className="py-2 text-base font-medium break-all text-tinta">{formatearPatente(patenteFija)}</p>
          </div>
        ) : (
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm text-tinta-3">Patente</span>
            <input
              aria-label={`Patente del auto ${numero}`}
              aria-describedby={idAyuda}
              placeholder="Opcional"
              value={dominio}
              maxLength={40}
              onChange={(e) => onCambiar({ dominio: e.target.value })}
              {...propiedades}
            />
            <span id={idAyuda} className="text-xs text-tinta-3">
              {AYUDA_PATENTE}
            </span>
          </label>
        )}
        {chasisFijo ? (
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-sm text-tinta-3">N.º de chasis</span>
            <p className="py-2 text-base font-medium break-all text-tinta">{chasisFijo}</p>
          </div>
        ) : (
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm text-tinta-3">N.º de chasis</span>
            <input
              aria-label={`N.º de chasis del auto ${numero}`}
              placeholder="Opcional"
              value={chasis}
              maxLength={60}
              onChange={(e) => onCambiar({ chasis: e.target.value })}
              {...propiedades}
            />
          </label>
        )}
      </div>
      {aviso && (
        <p role="status" className="rounded-lg bg-advertencia-suave px-3 py-2 text-sm text-advertencia-fuerte">
          {aviso}
        </p>
      )}
    </div>
  );
}
