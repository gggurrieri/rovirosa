"use client";

import { useState } from "react";
import { Boton, Deslizar, ErrorFormulario } from "@/components/ui";
import type { AutoAEntregar } from "@/lib/constancias";
import { horaArgentina, textoFaltan } from "@/lib/fotos";
import { pedirUbicacion } from "@/lib/fotos-navegador";
import { useColaFotos } from "./ColaFotos";
import { FotosAuto, useEstadoFotos } from "./FotosAuto";

export type Retirar = (item: string, ubicacion: unknown) => Promise<{ ok: true; conUbicacion?: boolean } | { ok: false; error: string }>;

/** Retiro de cada auto con el link del chofer: fotos guiadas, ubicación y hora. */
export function RetiroAutos({ autos, empresa, obligatorias, retirar }: { autos: AutoAEntregar[]; empresa: string; obligatorias: boolean; retirar: Retirar }) {
  const [hechos, setHechos] = useState<Map<string, { hora: string; conUbicacion: boolean }>>(new Map());
  const [abierto, setAbierto] = useState<string | null>(null);
  const pendientes = autos.filter((a) => !a.entregado && !a.retirado_en && !hechos.has(a.item_id));
  const retirados = autos.filter((a) => a.retirado_en || hechos.has(a.item_id));
  if (pendientes.length === 0 && hechos.size === 0) return null;

  return (
    <section aria-label="Retiro de autos" className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <div>
        <h2 className="text-lg font-semibold">📸 Retiro</h2>
        <p className="text-sm text-tinta-3">
          Al cargar cada auto, sacale las fotos: quedan como prueba de cómo lo recibiste. {retirados.length > 0 && `${retirados.length} de ${retirados.length + pendientes.length} retirados.`}
        </p>
      </div>
      {[...hechos].map(([id, h]) => {
        const a = autos.find((x) => x.item_id === id);
        return (
          <p key={id} role="status" className="rounded-control bg-exito-suave px-3 py-2 text-base text-exito-fuerte">
            ✅ {a?.vehiculo ?? "Auto"} retirado a las {h.hora}
            {h.conUbicacion ? " · con ubicación" : " · sin ubicación"}
          </p>
        );
      })}
      <ul className="flex flex-col gap-3">
        {pendientes.map((a) => (
          <li key={a.item_id}>
            {abierto === a.item_id ? (
              <RetiroDeUnAuto
                auto={a}
                empresa={empresa}
                obligatorias={obligatorias}
                retirar={retirar}
                cerrar={() => setAbierto(null)}
                alTerminar={(h) => {
                  setHechos((m) => new Map(m).set(a.item_id, h));
                  setAbierto(null);
                }}
              />
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 text-base break-words">
                  🚗 {a.vehiculo ?? "Auto"} {a.dominio && <span className="text-sm text-tinta-3">({a.dominio})</span>}
                  <span className="block text-sm text-tinta-3">{a.cliente}</span>
                </p>
                <Boton tamano="compacto" onClick={() => setAbierto(a.item_id)} aria-label={`Retirar ${a.vehiculo ?? "auto"} de ${a.cliente}`}>
                  Retirar
                </Boton>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RetiroDeUnAuto({
  auto,
  empresa,
  obligatorias,
  retirar,
  cerrar,
  alTerminar,
}: {
  auto: AutoAEntregar;
  empresa: string;
  obligatorias: boolean;
  retirar: Retirar;
  cerrar: () => void;
  alTerminar: (h: { hora: string; conUbicacion: boolean }) => void;
}) {
  const { olvidar } = useColaFotos();
  const { faltan, sinMandar } = useEstadoFotos(auto.item_id, "retiro");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const nombre = auto.vehiculo ?? "el auto";
  const bloqueo = obligatorias && faltan.length > 0 ? textoFaltan(faltan) : sinMandar > 0 ? "Esperá que se manden las fotos" : null;

  async function confirmar() {
    setGuardando(true);
    setError(null);
    try {
      const ubicacion = await pedirUbicacion();
      const r = await retirar(auto.item_id, ubicacion);
      if (r.ok) {
        olvidar(auto.item_id, "retiro");
        alTerminar({ hora: horaArgentina(new Date()), conUbicacion: Boolean(r.conUbicacion) });
      } else setError(r.error);
    } catch {
      setError("No se pudo guardar: parece que no hay señal. Las fotos quedan guardadas: probá de nuevo cuando tengas internet.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-borde pt-3">
      <p className="text-base font-semibold break-words">
        Retiro de {nombre} {auto.dominio && <span className="text-sm font-normal text-tinta-3">({auto.dominio})</span>}
      </p>
      <FotosAuto item={auto.item_id} momento="retiro" auto={nombre} obligatorias={obligatorias} />
      {/* Ley 25.326: para qué se pide la ubicación y quién la guarda */}
      <p className="text-sm text-tinta-3">
        Al confirmar, el celular te pide la ubicación de este momento: {empresa} la guarda solo como constancia del retiro. Si no das permiso, se guarda igual, sin ubicación.
      </p>
      <ErrorFormulario error={error} />
      {bloqueo && <p className="text-base font-medium text-tinta-2">{bloqueo}</p>}
      <Deslizar texto="Confirmar retiro" onConfirmar={confirmar} variante="exito" enviando={guardando} textoEnviando="Guardando…" disabled={Boolean(bloqueo)} />
      <Boton onClick={cerrar} variante="texto" className="text-tinta-3">
        Cancelar
      </Boton>
    </div>
  );
}
