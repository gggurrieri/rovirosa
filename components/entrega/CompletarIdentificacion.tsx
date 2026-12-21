"use client";

import { useId } from "react";
import { estiloCampo } from "@/components/ui";
import {
  AYUDA_CHASIS_RUTA,
  CHEQUEAR_CHASIS,
  CHEQUEAR_CHASIS_ENMASCARADO,
  agruparChasis,
  esChasisEnmascarado,
  estaIdentificado,
  formatearPatente,
} from "@/lib/identificacion-auto";

export type IdentificacionEscrita = { dominio: string; chasis: string };

/**
 * Patente o N.º de chasis en la ruta (retiro y entrega con firma, link del chofer y app).
 * Si el auto ya tiene alguno, solo se muestra para chequearlo contra la plaquita (sin campos).
 * Si no tiene ninguno, pide el chasis primero (un 0 km no tiene patente) con la ayuda de dónde
 * encontrarlo. No reemplaza a CamposIdentificacion (la oficina): está pensado para el celular.
 */
export function CompletarIdentificacion({
  auto,
  dominio,
  chasis,
  valor,
  onCambiar,
}: {
  /** Nombre del auto (para los lectores de pantalla). */
  auto: string;
  /** Lo que ya tiene cargado (el chofer ve el chasis enmascarado, «…234567»). */
  dominio: string | null;
  chasis?: string | null;
  valor: IdentificacionEscrita;
  onCambiar: (v: IdentificacionEscrita) => void;
}) {
  const id = useId();
  if (estaIdentificado({ dominio, chasis })) {
    return (
      <div className="flex flex-col gap-0.5 text-base">
        {dominio && (
          <p>
            Patente <span className="font-mono font-semibold">{formatearPatente(dominio)}</span>
          </p>
        )}
        {chasis && (
          <>
            <p className="break-all">
              N.º de chasis <span className="font-mono font-semibold">{agruparChasis(chasis)}</span>
            </p>
            <p className="text-sm text-tinta-3">{esChasisEnmascarado(chasis) ? CHEQUEAR_CHASIS_ENMASCARADO : CHEQUEAR_CHASIS}</p>
          </>
        )}
      </div>
    );
  }
  const propiedades = {
    autoCapitalize: "characters",
    autoCorrect: "off",
    autoComplete: "off",
    spellCheck: false,
    // Con el teclado abierto, que el campo quede a la vista
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.currentTarget.scrollIntoView({ block: "center", behavior: "smooth" }),
  } as const;
  return (
    <div className="flex flex-col gap-3 rounded-control bg-advertencia-suave p-3">
      <label className="flex flex-col gap-1">
        <span className="text-base font-medium text-tinta">N.º de chasis</span>
        <input
          {...propiedades}
          aria-label={`N.º de chasis de ${auto}`}
          aria-describedby={`${id}-ayuda`}
          value={valor.chasis}
          onChange={(e) => onCambiar({ ...valor, chasis: e.target.value })}
          enterKeyHint="next"
          maxLength={60}
          className={`${estiloCampo} font-mono text-lg uppercase`}
        />
        <span id={`${id}-ayuda`} className="text-sm text-tinta-2">
          {AYUDA_CHASIS_RUTA}
        </span>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-base font-medium text-tinta">Patente (si tiene)</span>
        <input
          {...propiedades}
          aria-label={`Patente de ${auto}`}
          value={valor.dominio}
          onChange={(e) => onCambiar({ ...valor, dominio: e.target.value })}
          enterKeyHint="done"
          maxLength={40}
          className={`${estiloCampo} font-mono text-lg uppercase`}
        />
      </label>
    </div>
  );
}
