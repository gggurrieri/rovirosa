"use client";

import { useEffect, useRef, useState } from "react";
import { confirmarPropuesta, descartarPropuesta, deshacerPropuesta, type ResultadoPropuesta } from "@/app/(app)/diseno/asistente/acciones";
import { Aviso, Boton } from "@/components/ui";
import type { Respuesta } from "@/lib/asistente-prototipo";
import { type EstadoViaje, NOMBRE_ESTADO } from "@/lib/viajes";

type Estado = "pendiente" | "confirmando" | "error" | "hecho" | "deshaciendo" | "deshecho" | "descartada";

const nombre = (e: string) => NOMBRE_ESTADO[e as EstadoViaje] ?? e;
const SIN_CONEXION: ResultadoPropuesta = { ok: false, error: "No pudimos guardar. Revisá la conexión y probá de nuevo." };

/**
 * La propuesta del asistente: el cambio armado por código, con «Confirmar» grande para el celular.
 * Nada cambia hasta el toque; después queda «Deshacer» (como en Inicio) mientras se pueda.
 */
export function TarjetaPropuesta({ p }: { p: NonNullable<Respuesta["propuesta"]> }) {
  const [estado, setEstado] = useState<Estado>("pendiente");
  const [error, setError] = useState<string | null>(null);
  const [deshacible, setDeshacible] = useState(p.deshacible);
  const aviso = useRef<HTMLDivElement>(null);
  // Al actuar, el botón tocado desaparece: el foco y la vista pasan al aviso (y a «Deshacer», que sigue).
  useEffect(() => {
    if (estado === "pendiente" || estado === "confirmando" || estado === "deshaciendo") return;
    aviso.current?.focus({ preventScroll: true });
    aviso.current?.parentElement?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [estado]);

  async function confirmar() {
    setEstado("confirmando");
    setError(null);
    const r = await confirmarPropuesta(p.id).catch(() => SIN_CONEXION);
    if (r.ok) setEstado("hecho");
    else {
      setError(r.error);
      setEstado("error");
    }
  }

  async function deshacer() {
    setEstado("deshaciendo");
    setError(null);
    const r = await deshacerPropuesta(p.id).catch(() => SIN_CONEXION);
    if (r.ok) setEstado("deshecho");
    else {
      // Pasó el tiempo o el viaje cambió: no se ofrece de nuevo, se hace desde el viaje.
      setError(r.error);
      setDeshacible(false);
      setEstado("hecho");
    }
  }

  // Con error al confirmar se puede reintentar: el doble toque devuelve «ya» y la base vuelve a controlar.
  const esperando = estado === "pendiente" || estado === "confirmando" || estado === "error";
  const hecho = estado === "hecho" || estado === "deshaciendo";
  return (
    <div className="flex flex-col gap-3">
      <dl className="flex flex-col divide-y divide-borde rounded-control border border-borde">
        <Dato etiqueta="Viaje" valor={`${p.codigo} · ${p.ruta}`} />
        <Dato etiqueta="Sale" valor={p.salida} />
        <Dato etiqueta="Pasa de" valor={`${nombre(p.desde)} a ${nombre(p.hacia)}`} />
      </dl>

      <div ref={aviso} tabIndex={-1} aria-live="polite" className="flex flex-col gap-2 outline-none empty:hidden">
        {hecho && (
          <Aviso tono="exito">
            Listo: el {p.codigo} pasó a {nombre(p.hacia)}.{deshacible && " Podés deshacerlo durante 15 minutos."}
          </Aviso>
        )}
        {estado === "deshecho" && <Aviso tono="info">Lo dejé como estaba: {nombre(p.desde)}.</Aviso>}
        {estado === "descartada" && <p className="text-base text-tinta-2">Listo, no cambié nada.</p>}
        {/* Aviso de error ya se anuncia (role=alert). */}
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>

      {esperando && (
        <div className="flex flex-col gap-2">
          <Boton ancho tamano="accion" onClick={confirmar} disabled={estado === "confirmando"}>
            {estado === "confirmando" ? "Guardando…" : estado === "error" ? "Probar de nuevo" : "Confirmar"}
          </Boton>
          <Boton
            variante="secundario"
            ancho
            disabled={estado === "confirmando"}
            onClick={() => {
              setError(null);
              setEstado("descartada");
              descartarPropuesta(p.id).catch(() => {});
            }}
          >
            No, dejalo como está
          </Boton>
        </div>
      )}

      {hecho && deshacible && (
        <Boton variante="secundario" ancho onClick={deshacer} disabled={estado === "deshaciendo"}>
          {estado === "deshaciendo" ? "Deshaciendo…" : "Deshacer"}
        </Boton>
      )}

      {!esperando && estado !== "descartada" && (
        <Boton href={p.href} variante="texto" ancho>
          Ver el {p.codigo}
        </Boton>
      )}
    </div>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3 px-3 py-2">
      <dt className="text-base text-tinta-2">{etiqueta}</dt>
      <dd className="text-base font-semibold break-words">{valor}</dd>
    </div>
  );
}
