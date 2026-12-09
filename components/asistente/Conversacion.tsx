"use client";

import { useEffect, useRef, useState } from "react";
import { Aviso, Boton, Chip, estiloCampo, Tarjeta } from "@/components/ui";
import { responder, type Respuesta } from "@/lib/asistente-prototipo";
import { TEXTO_DICTADO, useDictado } from "./useDictado";

const ESPERA_MS = 1200; // simula lo que tardaría la versión real en buscar

type Estado = { pregunta: string; respuesta: Respuesta | null; voto: "si" | "no" | null; confirmado?: boolean };

/**
 * Conversación del prototipo del asistente: pregunta escrita o dictada, sugerencias, respuesta de
 * ejemplo, 👍/👎 y últimas preguntas. Se usa en /diseno/asistente y en el panel flotante.
 * `enPanel`: el campo va abajo y lo demás se desplaza. `activo` en false apaga el micrófono.
 */
export function Conversacion({
  sugerencias,
  enPanel = false,
  activo = true,
  campoRef,
}: {
  sugerencias: readonly string[];
  enPanel?: boolean;
  activo?: boolean;
  campoRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const [texto, setTexto] = useState("");
  const [actual, setActual] = useState<Estado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [ultimas, setUltimas] = useState<string[]>([]);
  const [nota, setNota] = useState<string | null>(null);
  const propio = useRef<HTMLInputElement>(null);
  const campo = campoRef ?? propio;
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function preguntar(pregunta: string) {
    const limpia = pregunta.trim();
    if (!limpia || buscando) return;
    setTexto("");
    setNota(null);
    setBuscando(true);
    setActual({ pregunta: limpia, respuesta: null, voto: null });
    setUltimas((u) => [limpia, ...u.filter((x) => x !== limpia)].slice(0, 5));
    campo.current?.blur();
    espera.current = setTimeout(() => {
      setActual({ pregunta: limpia, respuesta: responder(limpia), voto: null });
      setBuscando(false);
    }, ESPERA_MS);
  }
  useEffect(() => () => clearTimeout(espera.current), []);

  const dictado = useDictado(setTexto, preguntar);
  const { detener } = dictado;
  useEffect(() => {
    if (!activo) detener();
  }, [activo, detener]);

  const enPrototipo = (que: string) =>
    setNota(
      que === "Cambiar algo"
        ? "En la versión real le decís qué cambiar, por ejemplo «mejor el martes» o «con el Mosquito 1»."
        : `En la versión real, «${que}» te lleva a esa pantalla.`,
    );
  const escuchando = dictado.estado === "escuchando";
  const avisoDictado = TEXTO_DICTADO[dictado.estado];

  const formulario = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        dictado.detener();
        preguntar(texto);
      }}
      className="flex flex-col gap-2"
    >
      <label htmlFor={enPanel ? "pregunta-panel" : "pregunta"} className={enPanel ? "sr-only" : "text-base font-semibold"}>
        ¿Qué querés saber?
      </label>
      <div className="flex gap-2">
        <input
          ref={campo}
          id={enPanel ? "pregunta-panel" : "pregunta"}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            if (dictado.estado !== "listo" && !escuchando) dictado.reiniciar();
          }}
          placeholder="Escribí o dictá"
          enterKeyHint="send"
          autoComplete="off"
          maxLength={200}
          className={`${estiloCampo} min-w-0 flex-1`}
        />
        {dictado.disponible && (
          <button
            type="button"
            onClick={() => (escuchando ? dictado.parar() : dictado.empezar())}
            aria-label={escuchando ? "Dejar de escuchar" : "Dictar pregunta"}
            aria-pressed={escuchando}
            disabled={buscando}
            className={`min-h-campo min-w-campo shrink-0 rounded-control border text-xl disabled:opacity-60 ${
              escuchando ? "animate-pulse border-peligro bg-peligro-suave" : "border-borde-campo bg-superficie"
            }`}
          >
            🎤
          </button>
        )}
        <Boton type="submit" disabled={buscando || !texto.trim()}>
          Preguntar
        </Boton>
      </div>
      <p className={`text-sm ${avisoDictado && dictado.estado !== "escuchando" ? "text-peligro" : "text-tinta-3"}`} role="status">
        {avisoDictado ?? (dictado.disponible ? "Tocá 🎤 para dictar tu pregunta." : "Para dictar, tocá el micrófono 🎤 del teclado.")}
      </p>
    </form>
  );

  const cuerpo = (
    <>
      {!actual && enPanel && <p className="text-base text-tinta-2">Preguntame algo o pedime que agende un viaje. Tocá un ejemplo o escribí lo tuyo.</p>}
      <div className="flex flex-wrap gap-2" aria-label="Preguntas sugeridas">
        {sugerencias.map((s) => (
          <Boton key={s} variante="secundario" tamano="compacto" onClick={() => preguntar(s)} disabled={buscando || escuchando}>
            {s}
          </Boton>
        ))}
      </div>

      {actual && (
        <Tarjeta relleno="amplio" aria-live="polite" aria-label="Respuesta">
          <p className="text-sm text-tinta-3">«{actual.pregunta}»</p>
          {!actual.respuesta ? (
            <p className="mt-3 animate-pulse text-base text-tinta-2">Buscando en tus viajes y cobros…</p>
          ) : (
            <RespuestaVista
              r={actual.respuesta}
              voto={actual.voto}
              votar={(v) => setActual({ ...actual, voto: v })}
              confirmado={actual.confirmado === true}
              confirmar={() => setActual({ ...actual, confirmado: true })}
              preguntar={preguntar}
              enPrototipo={enPrototipo}
            />
          )}
          {nota && (
            <div className="mt-3">
              <Aviso tono="info">{nota}</Aviso>
            </div>
          )}
        </Tarjeta>
      )}

      {ultimas.length > 1 && (
        <section aria-label="Últimas preguntas" className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold text-tinta-3">Últimas preguntas</h2>
          <ul className="flex flex-col">
            {ultimas.slice(1).map((u) => (
              <li key={u}>
                <button type="button" onClick={() => preguntar(u)} className="min-h-toque w-full text-left text-base text-primario active:underline">
                  {u}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );

  return enPanel ? (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">{cuerpo}</div>
      <div className="border-t border-borde bg-superficie px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{formulario}</div>
    </div>
  ) : (
    <div className="flex flex-col gap-4">
      {formulario}
      {cuerpo}
    </div>
  );
}

function RespuestaVista({
  r,
  voto,
  votar,
  confirmado,
  confirmar,
  preguntar,
  enPrototipo,
}: {
  r: Respuesta;
  voto: "si" | "no" | null;
  votar: (v: "si" | "no") => void;
  confirmado: boolean;
  confirmar: () => void;
  preguntar: (p: string) => void;
  enPrototipo: (que: string) => void;
}) {
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        {r.resumen.map((linea, i) => (
          <p key={linea} className={i === 0 ? "text-lg font-semibold" : "text-base text-tinta-2"}>
            {linea}
          </p>
        ))}
      </div>

      {r.filas && (
        <ul className="flex flex-col divide-y divide-borde">
          {r.filas.map((f) => (
            <li key={f.texto} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-base break-words">{f.texto}</span>
                {f.chip && (
                  <span>
                    <Chip tono={f.chip.tono}>{f.chip.texto}</Chip>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {f.monto && <span className="text-base font-semibold whitespace-nowrap tabular-nums">{f.monto}</span>}
                {f.boton && (
                  <Boton variante="texto" tamano="compacto" onClick={() => enPrototipo(f.boton!)}>
                    {f.boton}
                  </Boton>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {r.opciones && (
        <div className="flex flex-col gap-2">
          {r.opciones.map((o) => (
            <Boton key={o} variante="secundario" ancho onClick={() => preguntar(o)}>
              {o}
            </Boton>
          ))}
        </div>
      )}

      {r.orden && (
        <div className="flex flex-col gap-3">
          <dl className="flex flex-col divide-y divide-borde rounded-control border border-borde">
            {r.orden.detalle.map((d) => (
              <div key={d.etiqueta} className="flex flex-wrap justify-between gap-x-3 px-3 py-2">
                <dt className="text-base text-tinta-2">{d.etiqueta}</dt>
                <dd className="text-base font-semibold">{d.valor}</dd>
              </div>
            ))}
          </dl>
          {confirmado ? (
            <Aviso tono="exito">{r.orden.hecho}</Aviso>
          ) : (
            <div className="flex flex-col gap-2">
              <Boton ancho onClick={confirmar}>
                {r.orden.confirmar}
              </Boton>
              <Boton variante="secundario" ancho onClick={() => enPrototipo("Cambiar algo")}>
                Cambiar algo
              </Boton>
            </div>
          )}
        </div>
      )}

      {r.accion && (
        <Boton ancho onClick={() => enPrototipo(r.accion!)}>
          {r.accion}
        </Boton>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-borde pt-3">
        <p className="text-sm text-tinta-3">{voto ? "¡Gracias! Nos sirve para mejorar." : "¿Te sirvió?"}</p>
        <div className="flex gap-2">
          {(["si", "no"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => votar(v)}
              aria-pressed={voto === v}
              aria-label={v === "si" ? "Me sirvió" : "No me sirvió"}
              className={`min-h-toque min-w-toque rounded-control border text-xl ${voto === v ? "border-primario bg-primario-suave" : "border-borde-campo bg-superficie"}`}
            >
              {v === "si" ? "👍" : "👎"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
