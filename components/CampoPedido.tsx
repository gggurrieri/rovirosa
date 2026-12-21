"use client";

import { useState } from "react";

const MARGENES = [0, 1, 2, 3, 7, 15];

/**
 * "Fecha que pidió el cliente" de un auto, con su margen. Arranca cerrado para no sumar
 * toques a la carga rápida; se abre solo si el auto ya tiene una fecha.
 */
export function CampoPedido({
  numero,
  fecha,
  flexibilidad,
  onCambiar,
}: {
  numero: number | string;
  fecha: string;
  flexibilidad: number;
  onCambiar: (cambios: { fecha_deseada: string; flexibilidad: number }) => void;
}) {
  const [abierto, setAbierto] = useState(fecha !== "");
  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="flex min-h-11 items-center self-start text-sm font-medium text-primario">
        + Fecha que pidió el cliente (opcional)
      </button>
    );
  }
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm text-tinta-3">Fecha que pidió el cliente (opcional)</legend>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label={`Fecha que pidió el cliente, auto ${numero}`}
          value={fecha}
          onChange={(e) => onCambiar({ fecha_deseada: e.target.value, flexibilidad })}
          className="h-12 rounded-lg border border-borde-campo bg-superficie px-3 text-base"
        />
        {fecha !== "" && (
          <button
            type="button"
            onClick={() => onCambiar({ fecha_deseada: "", flexibilidad: 0 })}
            className="flex min-h-11 items-center px-2 text-sm font-medium text-tinta-3"
          >
            Sacar la fecha
          </button>
        )}
      </div>
      {fecha !== "" && (
        <div role="radiogroup" aria-label={`Margen de la fecha, auto ${numero}`} className="flex flex-wrap gap-2">
          {[...new Set([...MARGENES, flexibilidad])].sort((a, b) => a - b).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={flexibilidad === m}
              onClick={() => onCambiar({ fecha_deseada: fecha, flexibilidad: m })}
              className={`min-h-11 rounded-lg border px-3 text-sm font-medium ${
                flexibilidad === m ? "border-primario bg-primario-suave text-primario-fuerte" : "border-borde-campo bg-superficie text-tinta"
              }`}
            >
              {m === 0 ? "Día exacto" : `±${m} ${m === 1 ? "día" : "días"}`}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
