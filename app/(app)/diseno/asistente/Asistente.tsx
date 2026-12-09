"use client";

import { useRef, useState } from "react";
import { Aviso, Boton, Chip, estiloCampo, Tarjeta } from "@/components/ui";
import { responder, SUGERENCIAS, type Respuesta } from "@/lib/asistente-prototipo";

const ESPERA_MS = 1200; // simula lo que tardaría la versión real en buscar

type Estado = { pregunta: string; respuesta: Respuesta | null; voto: "si" | "no" | null };

/** Pantalla del prototipo: pregunta, sugerencias, respuesta de ejemplo, 👍/👎 y últimas preguntas. */
export function Asistente() {
  const [texto, setTexto] = useState("");
  const [actual, setActual] = useState<Estado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [ultimas, setUltimas] = useState<string[]>([]);
  const [nota, setNota] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  function preguntar(pregunta: string) {
    const limpia = pregunta.trim();
    if (!limpia || buscando) return;
    setTexto("");
    setNota(null);
    setBuscando(true);
    setActual({ pregunta: limpia, respuesta: null, voto: null });
    setUltimas((u) => [limpia, ...u.filter((x) => x !== limpia)].slice(0, 5));
    campo.current?.blur();
    setTimeout(() => {
      setActual({ pregunta: limpia, respuesta: responder(limpia), voto: null });
      setBuscando(false);
    }, ESPERA_MS);
  }

  const enPrototipo = (que: string) => setNota(`En la versión real, «${que}» te lleva a esa pantalla.`);

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          preguntar(texto);
        }}
        className="flex flex-col gap-2"
      >
        <label htmlFor="pregunta" className="text-base font-semibold">
          ¿Qué querés saber?
        </label>
        <div className="flex gap-2">
          <input
            ref={campo}
            id="pregunta"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escribí o dictá"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={200}
            className={`${estiloCampo} min-w-0 flex-1`}
          />
          <Boton type="submit" disabled={buscando || !texto.trim()}>
            Preguntar
          </Boton>
        </div>
        <p className="text-sm text-tinta-3">Para dictar, tocá el micrófono 🎤 del teclado.</p>
      </form>

      <div className="flex flex-wrap gap-2" aria-label="Preguntas sugeridas">
        {SUGERENCIAS.map((s) => (
          <Boton key={s} variante="secundario" tamano="compacto" onClick={() => preguntar(s)} disabled={buscando}>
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
    </div>
  );
}

function RespuestaVista({
  r,
  voto,
  votar,
  preguntar,
  enPrototipo,
}: {
  r: Respuesta;
  voto: "si" | "no" | null;
  votar: (v: "si" | "no") => void;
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
                {f.monto && <span className="text-base font-semibold tabular-nums">{f.monto}</span>}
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
