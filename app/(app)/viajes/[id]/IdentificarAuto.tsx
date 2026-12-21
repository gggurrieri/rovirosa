"use client";

import { useActionState, useEffect, useState } from "react";
import { CamposIdentificacion } from "@/components/CamposIdentificacion";
import { Aviso, Boton, ErrorFormulario, estiloCampo } from "@/components/ui";
import { mensajeRepetido, textoIdentificacion } from "@/lib/identificacion-auto";
import { type EstadoIdentificar, identificarAuto } from "../actions";

const inicial: EstadoIdentificar = { error: null };

/** Abrir el formulario de un auto desde otra parte de la pantalla (por ejemplo, «Otras opciones»). */
export const EVENTO_CARGAR = "trakroad:cargar-identificacion";
export function pedirCargarIdentificacion(vehiculoId: string) {
  window.dispatchEvent(new CustomEvent(EVENTO_CARGAR, { detail: vehiculoId }));
}

/**
 * Patente y N.º de chasis de un auto, en el detalle del viaje (en cualquier estado). Un toque abre
 * el formulario en línea; vaciar un campo borra el dato mal cargado (queda en el historial).
 * Solo se manda lo que se tocó, con lo que vio la pantalla: si otro lo cambió mientras tanto, la
 * base lo rechaza. Si el auto ya tiene una constancia firmada, cambiar o borrar un dato que estaba
 * pide motivo (aparece el campo cuando la base lo pide).
 * Si otro auto de la empresa ya tiene esa patente o chasis, avisa sin bloquear.
 * Pendiente (sin datos y todavía sin entregar): en vez del enlace discreto, un aviso con «Cargar ahora».
 */
export function IdentificarAuto({
  viajeId,
  vehiculoId,
  nombre,
  dominio,
  chasis,
  pendiente = false,
  textoPendiente = "Falta patente o chasis",
}: {
  viajeId: string;
  vehiculoId: string;
  nombre: string;
  dominio: string | null;
  chasis: string | null;
  /** Sin patente ni chasis y sin entregar: se ve el aviso (sin eso no se puede entregar). */
  pendiente?: boolean;
  textoPendiente?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [valores, setValores] = useState({ dominio: dominio ?? "", chasis: chasis ?? "" });
  const [motivo, setMotivo] = useState("");
  const [estado, accion, enviando] = useActionState(async (anterior: EstadoIdentificar, datos: FormData) => {
    const r = await identificarAuto(anterior, datos);
    if (r.ok) setAbierto(false);
    return r;
  }, inicial);
  const texto = textoIdentificacion(dominio, chasis);

  const abrir = () => {
    setValores({ dominio: dominio ?? "", chasis: chasis ?? "" });
    setMotivo("");
    setAbierto(true);
  };

  // «Cargar ahora» desde «Otras opciones»: abre este formulario (un toque) y lo trae a la vista.
  useEffect(() => {
    const alPedir = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== vehiculoId) return;
      setValores({ dominio: dominio ?? "", chasis: chasis ?? "" });
      setMotivo("");
      setAbierto(true);
    };
    window.addEventListener(EVENTO_CARGAR, alPedir);
    return () => window.removeEventListener(EVENTO_CARGAR, alPedir);
  }, [vehiculoId, dominio, chasis]);

  return (
    <div className="mt-1 flex flex-col gap-2">
      {!abierto && pendiente && !texto && (
        <Aviso
          tono="advertencia"
          accion={
            <Boton type="button" tamano="compacto" onClick={abrir} aria-label={`Cargar patente o chasis de ${nombre}`}>
              Cargar ahora
            </Boton>
          }
        >
          {textoPendiente}
        </Aviso>
      )}
      {!abierto && !(pendiente && !texto) && (
        <div className="flex flex-wrap items-center gap-x-3">
          {texto && <p className="text-sm font-medium break-all text-tinta-2">{texto}</p>}
          <button
            type="button"
            onClick={abrir}
            aria-label={`${texto ? "Editar patente o chasis" : "Agregar patente o chasis"} de ${nombre}`}
            className="inline-flex min-h-toque items-center text-sm font-medium text-primario"
          >
            {texto ? "Editar" : "Agregar patente o chasis"}
          </button>
        </div>
      )}
      {abierto && (
        <form action={accion} className="flex flex-col gap-2 rounded-control border border-borde bg-fondo p-3">
          <input type="hidden" name="viaje_id" value={viajeId} />
          <input type="hidden" name="vehiculo_id" value={vehiculoId} />
          <input type="hidden" name="dominio" value={valores.dominio} />
          <input type="hidden" name="chasis" value={valores.chasis} />
          <input type="hidden" name="dominio_original" value={dominio ?? ""} />
          <input type="hidden" name="chasis_original" value={chasis ?? ""} />
          <CamposIdentificacion
            numero={nombre}
            dominio={valores.dominio}
            chasis={valores.chasis}
            onCambiar={(c) => setValores((v) => ({ ...v, ...c }))}
          />
          {texto && <p className="text-xs text-tinta-3">Para borrar un dato mal cargado, dejá el campo vacío.</p>}
          {(estado.pideMotivo || motivo !== "") && (
            <label className="flex flex-col gap-1">
              <span className="text-sm text-tinta-2">Motivo del cambio</span>
              <input
                name="motivo"
                aria-label={`Motivo del cambio de patente o chasis de ${nombre}`}
                placeholder="Ej.: estaba mal tipeada"
                value={motivo}
                maxLength={300}
                onChange={(e) => setMotivo(e.target.value)}
                className={estiloCampo}
              />
            </label>
          )}
          <ErrorFormulario error={estado.error} />
          <div className="flex flex-wrap items-center gap-2">
            <Boton type="submit" tamano="compacto" enviando={enviando}>
              Guardar
            </Boton>
            <Boton type="button" variante="texto" tamano="compacto" onClick={() => setAbierto(false)}>
              Cancelar
            </Boton>
          </div>
        </form>
      )}
      {!abierto && estado.ok && (estado.repetidos ?? []).map((r) => (
        <p key={r.id} role="status" className="rounded-lg bg-advertencia-suave px-3 py-2 text-sm text-advertencia-fuerte">
          {mensajeRepetido(r)}
        </p>
      ))}
    </div>
  );
}
