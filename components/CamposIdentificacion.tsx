"use client";

import { useId, useState } from "react";
import { estiloCampo } from "@/components/ui";
import { AYUDA_PATENTE, avisoChasis, avisoPatente, DESPUES, DETALLE_DESPUES, formatearPatente } from "@/lib/identificacion-auto";

/**
 * Patente y N.º de chasis de un auto (Nuevo viaje, Editar viaje → agregar auto y detalle del viaje).
 * Hace falta uno de los dos; en Nuevo viaje, si todavía no se tienen, se marca «Lo completo después»
 * (prop `despues`; el detalle del viaje no la pasa). En la interfaz nunca se dice «VIN».
 * Una patente que no parece argentina o un chasis que no tiene 17 solo avisan (otro país, auto de colección).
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
  despues,
}: {
  numero: number | string;
  dominio: string;
  chasis: string;
  onCambiar: (cambios: { dominio?: string; chasis?: string }) => void;
  /** Al salir de un campo (para buscar si ese auto ya está cargado). */
  onSalir?: () => void;
  patenteFija?: string | null;
  chasisFijo?: string | null;
  /** «Lo completo después»: aparece solo con los dos campos vacíos y si el auto no trae patente ni chasis. */
  despues?: { marcado: boolean; onCambiar: (v: boolean) => void };
}) {
  const idAyuda = useId();
  const [salioChasis, setSalioChasis] = useState(false);
  const aviso = patenteFija ? null : avisoPatente(dominio);
  const avisoLargo = chasisFijo || !salioChasis ? null : avisoChasis(chasis);
  const yaIdentificado = Boolean(patenteFija || chasisFijo);
  const vacios = dominio.trim() === "" && chasis.trim() === "";
  const conDespues = despues && !yaIdentificado && vacios;
  const propiedades = {
    autoCapitalize: "characters",
    autoCorrect: "off",
    autoComplete: "off",
    spellCheck: false,
    className: `${estiloCampo} uppercase placeholder:normal-case`,
  } as const;
  // Al escribir algo, «Lo completo después» desaparece y vuelve a false (si se borra, reaparece sin marcar).
  const cambiar = (c: { dominio?: string; chasis?: string }) => {
    onCambiar(c);
    if (despues?.marcado && `${c.dominio ?? dominio}${c.chasis ?? chasis}`.trim() !== "") despues.onCambiar(false);
  };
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
              aria-describedby={yaIdentificado ? undefined : idAyuda}
              placeholder="AB 123 CD"
              value={dominio}
              maxLength={40}
              onChange={(e) => cambiar({ dominio: e.target.value })}
              onBlur={onSalir}
              {...propiedades}
            />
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
              aria-describedby={yaIdentificado ? undefined : idAyuda}
              placeholder="17 letras y números"
              value={chasis}
              maxLength={60}
              onChange={(e) => cambiar({ chasis: e.target.value })}
              onFocus={() => setSalioChasis(false)}
              onBlur={() => {
                setSalioChasis(true);
                onSalir?.();
              }}
              {...propiedades}
            />
          </label>
        )}
      </div>
      {!yaIdentificado && (
        <p id={idAyuda} className="text-xs text-tinta-3">
          {AYUDA_PATENTE}
        </p>
      )}
      {conDespues && (
        <label className="flex min-h-toque cursor-pointer items-start gap-3 py-1">
          <input
            type="checkbox"
            checked={despues.marcado}
            onChange={(e) => despues.onCambiar(e.target.checked)}
            className="mt-0.5 h-6 w-6 shrink-0 accent-primario"
          />
          <span className="flex flex-col">
            <span className="text-base font-medium text-tinta">{DESPUES}</span>
            <span className="text-sm text-tinta-3">{DETALLE_DESPUES}</span>
          </span>
        </label>
      )}
      {aviso && (
        <p role="status" className="rounded-lg bg-advertencia-suave px-3 py-2 text-sm text-advertencia-fuerte">
          {aviso}
        </p>
      )}
      {avisoLargo && (
        <p role="status" className="rounded-lg bg-advertencia-suave px-3 py-2 text-sm text-advertencia-fuerte">
          {avisoLargo}
        </p>
      )}
    </div>
  );
}
