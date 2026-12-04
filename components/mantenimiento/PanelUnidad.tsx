"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { anularMantenimiento, corregirKm } from "@/app/(app)/mantenimiento/actions";
import { Aviso, Boton, Chip, estiloCampo, type TonoChip } from "@/components/ui";
import { formatearFecha, formatearPlata } from "@/lib/formato";
import { cuandoToca, type Estado, type EstadoControl, NOMBRE_ESTADO } from "@/lib/mantenimiento";
import { FormularioMantenimiento } from "./FormularioMantenimiento";

export const TONO_ESTADO: Record<Estado, TonoChip> = { vencido: "peligro", proximo: "advertencia", ok: "exito", sin_datos: "neutro" };

export type FilaControl = { id: string; nombre: string; regla: string; estado: EstadoControl };
export type FilaHistorial = {
  id: string;
  fecha: string;
  que: string;
  km: number | null;
  monto_centavos: number;
  proveedor: string | null;
  detalle: string | null;
  con_foto: boolean;
  anulado_motivo: string | null;
};

const n = (x: number) => new Intl.NumberFormat("es-AR").format(x);

/** La unidad: km actual (con corrección), estado de cada control con "Registrar", e historial con anular. */
export function PanelUnidad({
  unidadId,
  hoy,
  km,
  controles,
  historial,
  esDueno,
}: {
  unidadId: string;
  hoy: string;
  km: { valor: number; fecha: string; fuente: string; descartadas: number } | null;
  controles: FilaControl[];
  historial: FilaHistorial[];
  esDueno: boolean;
}) {
  const router = useRouter();
  const [registrando, setRegistrando] = useState<null | string>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [textoKm, setTextoKm] = useState("");
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  const correr = (accion: () => Promise<{ ok: true } | { ok: false; error: string }>, alTerminar: () => void) =>
    iniciar(async () => {
      setError(null);
      const r = await accion();
      if (r.ok) {
        alTerminar();
        router.refresh();
      } else setError(r.error);
    });

  if (registrando !== null) {
    return (
      <section aria-label="Registrar mantenimiento" className="rounded-tarjeta bg-superficie p-4 shadow-tarjeta lg:max-w-xl">
        <h2 className="mb-3 text-xl font-bold">Registrar mantenimiento</h2>
        <FormularioMantenimiento
          unidadId={unidadId}
          controles={controles.map((c) => ({ id: c.id, nombre: c.nombre }))}
          controlInicial={registrando || null}
          hoy={hoy}
          kmSugerido={km?.valor ?? null}
          alTerminar={(m) => {
            setRegistrando(null);
            setAviso(m);
          }}
        />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="flex flex-col gap-4">
        {aviso && <Aviso>{aviso}</Aviso>}
        {error && <Aviso tono="error">{error}</Aviso>}

        <section aria-label="Km actuales" className="rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
          <p className="text-sm font-medium text-tinta-3">Km del tablero</p>
          <p className="text-3xl font-bold tabular-nums">{km ? `${n(km.valor)} km` : "Sin datos"}</p>
          <p className="text-sm text-tinta-3">
            {km ? `Al ${formatearFecha(km.fecha)}, por ${km.fuente}` : "Cargalos a mano, o salen solos de los tickets de combustible y los viajes."}
            {km && km.descartadas > 0 && ` · ${km.descartadas} ${km.descartadas === 1 ? "lectura no cerraba y no se usó" : "lecturas no cerraban y no se usaron"}`}
          </p>
          {corrigiendo ? (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                correr(() => corregirKm(unidadId, textoKm), () => setCorrigiendo(false));
              }}
            >
              <input autoFocus inputMode="numeric" value={textoKm} onChange={(e) => setTextoKm(e.target.value)} aria-label="Km que marca el tablero hoy" placeholder="Km de hoy" className={estiloCampo} />
              <Boton type="submit" tamano="compacto" enviando={enviando} textoEnviando="…">
                Guardar
              </Boton>
            </form>
          ) : (
            <button type="button" onClick={() => setCorrigiendo(true)} className="mt-1 flex min-h-11 items-center text-base font-medium text-primario">
              Corregir km
            </button>
          )}
        </section>

        <section aria-label="Plan de mantenimiento" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold">Plan</h2>
            {esDueno && (
              <Link href={`/mantenimiento/${unidadId}/plan`} className="flex min-h-11 items-center text-base font-medium text-primario">
                Editar plan
              </Link>
            )}
          </div>
          {controles.length === 0 ? (
            <p className="rounded-tarjeta bg-superficie p-4 text-base text-tinta-2 shadow-tarjeta">
              {esDueno ? "Todavía no hay controles. Tocá Editar plan: service, VTV, seguro, cubiertas…" : "Todavía no hay controles: los arma el dueño."}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {controles.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                      {c.nombre} <Chip tono={TONO_ESTADO[c.estado.estado]}>{NOMBRE_ESTADO[c.estado.estado]}</Chip>
                    </p>
                    <p className="text-sm text-tinta-3">{c.regla}</p>
                    {c.estado.estado !== "sin_datos" && <p className="text-base text-tinta-2">{cuandoToca(c.estado)}</p>}
                  </div>
                  <Boton tamano="compacto" variante="secundario" onClick={() => setRegistrando(c.id)} aria-label={`Registrar ${c.nombre}`}>
                    Registrar
                  </Boton>
                </li>
              ))}
            </ul>
          )}
          <Boton
            ancho
            onClick={() => {
              setRegistrando("");
              setAviso(null);
            }}
          >
            🔧 Registrar mantenimiento
          </Boton>
        </section>
      </div>

      <section aria-label="Historial" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Historial ({historial.filter((h) => !h.anulado_motivo).length})</h2>
        {historial.length === 0 ? (
          <p className="rounded-tarjeta bg-superficie p-4 text-base text-tinta-3 shadow-tarjeta">Todavía no hay mantenimientos registrados.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-borde rounded-tarjeta bg-superficie px-4 shadow-tarjeta">
            {historial.map((h) => (
              <li key={h.id} className={`flex flex-col gap-1 py-3 ${h.anulado_motivo ? "opacity-60" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`text-base font-semibold ${h.anulado_motivo ? "line-through" : ""}`}>{h.que}</p>
                    <p className="text-sm text-tinta-3">
                      {formatearFecha(h.fecha)}
                      {h.km !== null && ` · ${n(h.km)} km`}
                      {h.proveedor && ` · ${h.proveedor}`}
                      {h.detalle && ` · ${h.detalle}`}
                    </p>
                    {h.anulado_motivo && <p className="text-sm text-tinta-2">Anulado: {h.anulado_motivo}</p>}
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums">{h.monto_centavos > 0 ? formatearPlata(h.monto_centavos) : "—"}</p>
                </div>
                {!h.anulado_motivo && (
                  <div className="flex flex-wrap gap-1">
                    {h.con_foto && (
                      <a href={`/mantenimiento/factura/${h.id}`} target="_blank" rel="noopener" className="flex min-h-11 items-center px-2 text-sm font-semibold text-primario">
                        🧾 Factura
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAnulando(h.id);
                        setMotivo("");
                      }}
                      className="flex min-h-11 items-center px-2 text-sm font-semibold text-peligro"
                      aria-label={`Anular ${h.que} del ${formatearFecha(h.fecha)}`}
                    >
                      Anular
                    </button>
                  </div>
                )}
                {anulando === h.id && (
                  <form
                    className="flex flex-col gap-2 sm:flex-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      correr(() => anularMantenimiento(h.id, unidadId, motivo), () => setAnulando(null));
                    }}
                  >
                    <input autoFocus value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo de la anulación" placeholder="Motivo de la anulación" className={estiloCampo} />
                    <div className="flex gap-2">
                      <Boton type="submit" tamano="compacto" variante="peligro" enviando={enviando} textoEnviando="…">
                        Anular
                      </Boton>
                      <Boton tamano="compacto" variante="texto" onClick={() => setAnulando(null)}>
                        Cancelar
                      </Boton>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
