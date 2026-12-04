"use client";

import { useState } from "react";
import { Aviso, Boton } from "@/components/ui";
import { formatearFecha, formatearPlata } from "@/lib/formato";
import { emojiTipo, formatearLitros, nombreTipo, resumirGastos, type TipoGasto } from "@/lib/gastos";
import type { DatosGasto, ResultadoGasto } from "@/lib/gastos-servidor";
import { FormularioGasto, type GastoGuardado, montoDelTicket } from "./FormularioGasto";

export type GastoChofer = {
  id: string;
  tipo: TipoGasto;
  fecha: string;
  monto_centavos: number;
  litros: number | string | null;
  km_tablero: number | null;
  detalle: string | null;
  con_foto: boolean;
  moneda?: string;
  monto_moneda_centavos?: number | string | null;
};

/** Gastos del viaje en el link del chofer: cargar (combustible, peajes, viáticos) y ver lo cargado. */
export function GastosChofer({
  gastos: iniciales,
  hoy,
  salida,
  registrar,
  anular,
  claveBorrador,
  monedas = [],
}: {
  gastos: GastoChofer[];
  hoy: string;
  salida: string;
  registrar: (d: DatosGasto) => Promise<ResultadoGasto>;
  anular: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  claveBorrador: string;
  monedas?: string[];
}) {
  const [gastos, setGastos] = useState(iniciales);
  const [abierto, setAbierto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [anulando, setAnulando] = useState<string | null>(null);
  const resumen = resumirGastos(gastos.map((g) => ({ ...g, revision: "pendiente" as const, anulado_en: null })));

  function guardado(g: GastoGuardado) {
    setGastos((x) => [{ ...g }, ...x.filter((y) => y.id !== g.id)]);
    setAbierto(false);
    setAviso(`${emojiTipo(g.tipo)} ${nombreTipo(g.tipo)} de ${montoDelTicket(g)} guardado.`);
  }

  async function quitar(id: string) {
    if (!window.confirm("¿Anular este gasto? Usalo solo si lo cargaste por error.")) return;
    setAnulando(id);
    setError(null);
    try {
      const r = await anular(id);
      if (r.ok) {
        setGastos((x) => x.filter((g) => g.id !== id));
        setAviso("Gasto anulado.");
      } else setError(r.error);
    } catch {
      setError("No se pudo anular (¿sin señal?). Probá de nuevo.");
    } finally {
      setAnulando(null);
    }
  }

  return (
    <section aria-labelledby="titulo-gastos" className="flex flex-col gap-3 rounded-2xl bg-superficie p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="titulo-gastos" className="text-xl font-bold text-tinta">
          Gastos del viaje
        </h2>
        {resumen.cantidad > 0 && <p className="text-base font-semibold text-tinta-2">{formatearPlata(resumen.total_centavos)}</p>}
      </div>
      {aviso && !abierto && <Aviso tono="exito">{aviso}</Aviso>}
      {error && <Aviso tono="error">{error}</Aviso>}

      {abierto ? (
        <FormularioGasto hoy={hoy} salida={salida} registrar={registrar} alGuardar={guardado} cancelar={() => setAbierto(false)} claveBorrador={claveBorrador} monedas={monedas} />
      ) : (
        <Boton
          tamano="accion"
          ancho
          onClick={() => {
            setAbierto(true);
            setAviso(null);
          }}
        >
          ⛽ Cargar gasto
        </Boton>
      )}

      {gastos.length === 0 ? (
        !abierto && <p className="text-base text-tinta-3">Combustible, peajes y viáticos: cargalos acá con la foto del ticket.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-borde">
          {gastos.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-base font-semibold text-tinta">
                  {emojiTipo(g.tipo)} {nombreTipo(g.tipo)} · {montoDelTicket(g)}
                </p>
                <p className="text-sm text-tinta-3">
                  {formatearFecha(g.fecha)}
                  {g.litros !== null && ` · ${formatearLitros(g.litros)}`}
                  {g.detalle && ` · ${g.detalle}`}
                  {!g.con_foto && " · sin foto"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void quitar(g.id)}
                disabled={anulando === g.id}
                aria-label={`Anular ${nombreTipo(g.tipo).toLowerCase()} de ${montoDelTicket(g)}`}
                className="flex min-h-11 shrink-0 items-center px-2 text-sm font-medium text-tinta-3 disabled:opacity-50"
              >
                {anulando === g.id ? "Anulando…" : "Anular"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
