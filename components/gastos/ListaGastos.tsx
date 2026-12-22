"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { anularGasto, corregirCotizacionGasto, revisarGasto } from "@/app/(app)/gastos/actions";
import { Chip, estiloCampo, type TonoChip } from "@/components/ui";
import type { FilaGasto } from "@/lib/datos-gastos";
import { codigoViaje, formatearFecha, formatearPlata } from "@/lib/formato";
import { emojiTipo, formatearKm, formatearLitros, NOMBRE_REVISION, nombreTipo, type Revision } from "@/lib/gastos";
import { formatearEnMoneda } from "@/lib/monedas";

const TONO: Record<Revision, TonoChip> = { pendiente: "advertencia", aprobado: "exito", observado: "peligro" };

function EstadoGasto({ g }: { g: FilaGasto }) {
  if (g.anulado_en) return <Chip>Anulado</Chip>;
  return <Chip tono={TONO[g.revision]}>{NOMBRE_REVISION[g.revision]}</Chip>;
}

const cotizacionTexto = (c: number) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: 6 }).format(c);

/** "5.000 CLP × 1,3": de dónde salen los pesos de un ticket en otra moneda. */
const enMoneda = (g: FilaGasto) =>
  g.moneda !== "ARS" && g.monto_moneda_centavos !== null && g.cotizacion !== null
    ? `${formatearEnMoneda(g.monto_moneda_centavos, g.moneda)} × ${cotizacionTexto(g.cotizacion)}`
    : null;

const detalleDe = (g: FilaGasto) =>
  [g.litros !== null ? formatearLitros(g.litros) : null, g.km_tablero !== null ? formatearKm(g.km_tablero) : null, g.detalle].filter(Boolean).join(" · ");

/** Aprobar, observar con nota, anular con motivo y ver el ticket. */
function AccionesGasto({ g }: { g: FilaGasto }) {
  const [pidiendo, setPidiendo] = useState<null | "observar" | "anular" | "cotizacion">(null);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  const correr = (accion: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    iniciar(async () => {
      setError(null);
      const r = await accion();
      if (r.ok) {
        setPidiendo(null);
        setTexto("");
      } else setError(r.error);
    });

  const nombre = `${nombreTipo(g.tipo).toLowerCase()} de ${formatearPlata(g.monto_centavos)} del ${formatearFecha(g.fecha)}`;
  // Con borde y fondo para que se lean como botones (sin borde parecían texto suelto).
  const boton =
    "inline-flex min-h-11 items-center rounded-control border border-borde-campo bg-superficie px-3 text-sm font-semibold transition-colors hover:bg-fondo active:bg-fondo disabled:opacity-50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primario";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1">
        {g.con_foto ? (
          <a href={`/gastos/${g.id}/ticket`} target="_blank" rel="noopener" className={`${boton} text-primario`} aria-label={`Ver ticket: ${nombre}`}>
            🧾 Ticket
          </a>
        ) : (
          <span className="px-3 text-sm text-tinta-3">Sin foto</span>
        )}
        {!g.anulado_en && (
          <>
            {g.revision !== "aprobado" && (
              <button type="button" disabled={enviando} onClick={() => correr(() => revisarGasto(g.id, "aprobado"))} className={`${boton} text-exito-fuerte`} aria-label={`Aprobar ${nombre}`}>
                ✓ Aprobar
              </button>
            )}
            {g.revision !== "observado" && (
              <button type="button" disabled={enviando} onClick={() => setPidiendo("observar")} className={`${boton} text-advertencia-fuerte`} aria-label={`Observar ${nombre}`}>
                Observar
              </button>
            )}
            {g.revision !== "pendiente" && (
              <button type="button" disabled={enviando} onClick={() => correr(() => revisarGasto(g.id, "pendiente"))} className={`${boton} text-tinta-3`} aria-label={`Volver a sin revisar: ${nombre}`}>
                Deshacer
              </button>
            )}
            {g.moneda !== "ARS" && (
              <button
                type="button"
                disabled={enviando}
                onClick={() => {
                  setPidiendo("cotizacion");
                  setTexto(g.cotizacion !== null ? cotizacionTexto(g.cotizacion) : "");
                }}
                className={`${boton} text-primario`}
                aria-label={`Corregir cotización: ${nombre}`}
              >
                Cotización
              </button>
            )}
            <button type="button" disabled={enviando} onClick={() => setPidiendo("anular")} className={`${boton} text-peligro`} aria-label={`Anular ${nombre}`}>
              Anular
            </button>
          </>
        )}
      </div>
      {pidiendo && (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            correr(() =>
              pidiendo === "observar" ? revisarGasto(g.id, "observado", texto) : pidiendo === "cotizacion" ? corregirCotizacionGasto(g.id, texto) : anularGasto(g.id, texto),
            );
          }}
        >
          <input
            autoFocus
            value={texto}
            maxLength={300}
            onChange={(e) => setTexto(e.target.value)}
            inputMode={pidiendo === "cotizacion" ? "decimal" : undefined}
            placeholder={
              pidiendo === "observar" ? "¿Qué hay que revisar? (ej.: falta el ticket)" : pidiendo === "cotizacion" ? `Pesos por 1 ${g.moneda} (ej.: 1,3)` : "Motivo de la anulación"
            }
            aria-label={pidiendo === "observar" ? "Qué hay que revisar del gasto" : pidiendo === "cotizacion" ? `Pesos por 1 ${g.moneda}` : "Motivo de la anulación"}
            className={estiloCampo}
          />
          <div className="flex gap-2">
            <button type="submit" disabled={enviando} className="inline-flex min-h-11 items-center rounded-control bg-primario px-3 text-sm font-semibold text-white active:bg-primario-fuerte disabled:opacity-50">
              {pidiendo === "observar" ? "Guardar nota" : pidiendo === "cotizacion" ? "Guardar cotización" : "Anular gasto"}
            </button>
            <button type="button" onClick={() => setPidiendo(null)} className={`${boton} text-tinta-3`}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-peligro">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Gastos con su revisión. En la compu, una grilla; en el celular, tarjetas.
 * `conViaje`: muestra el número de viaje y la ruta (en la pantalla Gastos; en el viaje, no hace falta).
 */
export function ListaGastos({ gastos, conViaje = true }: { gastos: FilaGasto[]; conViaje?: boolean }) {
  return (
    <>
      {/* Compu: grilla */}
      <div className="hidden overflow-x-auto rounded-tarjeta bg-superficie shadow-tarjeta lg:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-borde text-tinta-3">
            <tr>
              <th className="px-3 py-2 font-medium">Fecha</th>
              {conViaje && <th className="px-3 py-2 font-medium">Viaje</th>}
              <th className="px-3 py-2 font-medium">Unidad · Chofer</th>
              <th className="px-3 py-2 font-medium">Gasto</th>
              <th className="px-3 py-2 text-right font-medium">Monto</th>
              <th className="px-3 py-2 font-medium">Estado</th>
              <th className="px-3 py-2 font-medium">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {gastos.map((g) => (
              <tr key={g.id} className={`align-top ${g.anulado_en ? "text-tinta-3 line-through decoration-tinta-3/50" : ""}`}>
                <td className="px-3 py-3 whitespace-nowrap">{formatearFecha(g.fecha)}</td>
                {conViaje && (
                  <td className="px-3 py-3">
                    <Link href={`/viajes/${g.viaje_id}`} className="font-medium text-primario">
                      {codigoViaje(g.viaje_numero)}
                    </Link>
                    <span className="block text-tinta-3">
                      {g.origen} → {g.destino}
                    </span>
                  </td>
                )}
                <td className="px-3 py-3">
                  {g.unidad ?? "Sin unidad"}
                  <span className="block text-tinta-3">{g.chofer ?? "Sin chofer"}</span>
                </td>
                <td className="px-3 py-3">
                  <span className="font-medium">
                    {emojiTipo(g.tipo)} {nombreTipo(g.tipo)}
                  </span>
                  {detalleDe(g) && <span className="block text-tinta-3">{detalleDe(g)}</span>}
                  <span className="block text-xs text-tinta-3">Cargó: {g.cargado_por}</span>
                </td>
                <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                  {formatearPlata(g.monto_centavos)}
                  {enMoneda(g) && <span className="block text-xs font-normal text-tinta-3">{enMoneda(g)}</span>}
                </td>
                <td className="px-3 py-3">
                  <EstadoGasto g={g} />
                  {(g.revision_nota || g.anulado_motivo) && (
                    <span className="mt-1 block max-w-48 text-xs text-tinta-3 no-underline">{g.anulado_motivo ?? g.revision_nota}</span>
                  )}
                </td>
                <td className="px-3 py-2 no-underline">
                  <AccionesGasto g={g} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Celular: tarjetas */}
      <ul className="flex flex-col gap-3 lg:hidden">
        {gastos.map((g) => (
          <li key={g.id} className={`flex flex-col gap-2 rounded-tarjeta bg-superficie p-4 shadow-tarjeta ${g.anulado_en ? "opacity-70" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-semibold text-tinta">
                  {emojiTipo(g.tipo)} {nombreTipo(g.tipo)} · {formatearPlata(g.monto_centavos)}
                </p>
                <p className="text-sm text-tinta-3">
                  {formatearFecha(g.fecha)}
                  {conViaje && ` · Viaje ${codigoViaje(g.viaje_numero)}`}
                  {g.chofer && ` · ${g.chofer}`}
                </p>
                {enMoneda(g) && <p className="text-sm text-tinta-3">{enMoneda(g)}</p>}
                {detalleDe(g) && <p className="text-sm text-tinta-3">{detalleDe(g)}</p>}
              </div>
              <EstadoGasto g={g} />
            </div>
            {(g.revision_nota || g.anulado_motivo) && <p className="text-sm text-tinta-2">{g.anulado_motivo ?? g.revision_nota}</p>}
            <AccionesGasto g={g} />
          </li>
        ))}
      </ul>
    </>
  );
}
