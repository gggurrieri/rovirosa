"use client";

import { useEffect, useRef, useState } from "react";
import { Aviso, Boton, Chip } from "@/components/ui";
import { responder, type Respuesta } from "@/lib/asistente-prototipo";
import { TEXTO_DICTADO, useDictado } from "./useDictado";

const ESPERA_MS = 1200; // simula lo que tardaría la versión real en buscar

type MensajeAsistente = { id: number; de: "asistente"; respuesta: Respuesta; hora: string; voto: "si" | "no" | null; confirmado: boolean; nota: string | null };
type Mensaje = { id: number; de: "yo"; texto: string; hora: string } | MensajeAsistente;

const formatoHora = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" });
const ahora = () => formatoHora.format(new Date());

/**
 * Conversación del prototipo del asistente, como un chat de WhatsApp: lo del dueño a la derecha,
 * las respuestas a la izquierda, y abajo un campo redondeado con un solo botón que es micrófono
 * cuando está vacío y "enviar" cuando hay texto. Se usa en /diseno/asistente y en el panel
 * flotante. `activo` en false apaga el micrófono.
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
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [buscando, setBuscando] = useState(false);
  const propio = useRef<HTMLInputElement>(null);
  const campo = campoRef ?? propio;
  const lista = useRef<HTMLDivElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const siguiente = useRef(1);

  function preguntar(pregunta: string) {
    const limpia = pregunta.trim();
    if (!limpia || buscando) return;
    setTexto("");
    setBuscando(true);
    setMensajes((m) => [...m, { id: siguiente.current++, de: "yo", texto: limpia, hora: ahora() }]);
    campo.current?.blur();
    espera.current = setTimeout(() => {
      const id = siguiente.current++;
      setMensajes((m) => [...m, { id, de: "asistente", respuesta: responder(limpia), hora: ahora(), voto: null, confirmado: false, nota: null }]);
      setBuscando(false);
    }, ESPERA_MS);
  }
  useEffect(() => () => clearTimeout(espera.current), []);

  // Siempre se ve lo último, como en un chat.
  useEffect(() => {
    const l = lista.current;
    if (l) l.scrollTop = l.scrollHeight;
  }, [mensajes, buscando]);

  const dictado = useDictado(setTexto, preguntar);
  const { detener } = dictado;
  useEffect(() => {
    if (!activo) detener();
  }, [activo, detener]);

  function cambiar(id: number, cambio: Partial<MensajeAsistente>) {
    setMensajes((m) => m.map((x) => (x.id === id && x.de === "asistente" ? { ...x, ...cambio } : x)));
  }
  const notaPrototipo = (que: string) =>
    que === "Cambiar algo"
      ? "En la versión real le decís qué cambiar, por ejemplo «mejor el martes» o «con el Mosquito 1»."
      : `En la versión real, «${que}» te lleva a esa pantalla.`;

  const escuchando = dictado.estado === "escuchando";
  const avisoDictado = TEXTO_DICTADO[dictado.estado];
  const hayTexto = texto.trim() !== "";
  const idCampo = enPanel ? "pregunta-panel" : "pregunta";

  return (
    <div
      className={`flex min-h-0 flex-col bg-chat ${enPanel ? "flex-1" : "h-[calc(100dvh-16rem)] min-h-[30rem] overflow-hidden rounded-tarjeta border border-borde"}`}
    >
      <div ref={lista} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-4">
        <Burbuja de="asistente">
          <p className="text-base">¡Hola! Preguntame por tus viajes, cobros y gastos, o pedime que agende un viaje.</p>
        </Burbuja>

        {mensajes.map((m) =>
          m.de === "yo" ? (
            <Burbuja key={m.id} de="yo" hora={m.hora}>
              <p className="text-base break-words">{m.texto}</p>
            </Burbuja>
          ) : (
            <Burbuja key={m.id} de="asistente" hora={m.hora} ancha>
              <section aria-label="Respuesta">
                <RespuestaVista
                  r={m.respuesta}
                  voto={m.voto}
                  votar={(v) => cambiar(m.id, { voto: v })}
                  confirmado={m.confirmado}
                  confirmar={() => cambiar(m.id, { confirmado: true })}
                  preguntar={preguntar}
                  enPrototipo={(que) => cambiar(m.id, { nota: notaPrototipo(que) })}
                  ocupado={buscando}
                />
                {m.nota && (
                  <div className="mt-3">
                    <Aviso tono="info">{m.nota}</Aviso>
                  </div>
                )}
              </section>
            </Burbuja>
          ),
        )}

        {buscando && (
          <Burbuja de="asistente">
            <p className="flex items-center gap-1.5 py-2" role="status">
              <span className="sr-only">Buscando en tus viajes y cobros…</span>
              {[0, 150, 300].map((d) => (
                <span key={d} aria-hidden="true" className="h-2 w-2 animate-bounce rounded-full bg-tinta-3" style={{ animationDelay: `${d}ms` }} />
              ))}
            </p>
          </Burbuja>
        )}
      </div>

      <div className={`flex flex-col gap-2 pt-2 ${enPanel ? "pb-[calc(0.5rem+env(safe-area-inset-bottom))]" : "pb-3"}`}>
        <div className="flex gap-2 overflow-x-auto px-3 pb-1" aria-label="Preguntas sugeridas">
          {sugerencias.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => preguntar(s)}
              disabled={buscando || escuchando}
              className="min-h-toque shrink-0 rounded-full border border-borde-campo bg-superficie px-3 text-sm text-tinta active:bg-fondo disabled:opacity-60"
            >
              {s}
            </button>
          ))}
        </div>

        {avisoDictado && (
          <p className={`px-4 text-sm ${escuchando ? "text-tinta-2" : "text-peligro"}`} role="status">
            {avisoDictado}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            dictado.detener();
            preguntar(texto);
          }}
          className="flex items-end gap-2 px-3"
        >
          <label htmlFor={idCampo} className="sr-only">
            ¿Qué querés saber?
          </label>
          <input
            ref={campo}
            id={idCampo}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              if (dictado.estado !== "listo" && !escuchando) dictado.reiniciar();
            }}
            placeholder={escuchando ? "Te escucho…" : "Mensaje"}
            enterKeyHint="send"
            autoComplete="off"
            maxLength={200}
            className="min-h-12 min-w-0 flex-1 rounded-full border border-borde bg-superficie px-4 text-base text-tinta shadow-sm outline-none placeholder:text-tinta-3 focus:border-primario focus:ring-2 focus:ring-primario/30"
          />
          {hayTexto || !dictado.disponible ? (
            <button
              type="submit"
              aria-label="Enviar"
              disabled={buscando || !hayTexto}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primario text-white shadow-sm active:bg-primario-fuerte disabled:opacity-50"
            >
              <IconoEnviar />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (escuchando ? dictado.parar() : dictado.empezar())}
              aria-label={escuchando ? "Dejar de escuchar" : "Dictar"}
              aria-pressed={escuchando}
              disabled={buscando}
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white shadow-sm disabled:opacity-50 ${
                escuchando ? "animate-pulse bg-peligro" : "bg-primario active:bg-primario-fuerte"
              }`}
            >
              {escuchando ? <IconoParar /> : <IconoMicrofono />}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

/** Globo del chat: lo propio a la derecha con cola abajo a la derecha; lo del asistente a la izquierda. */
function Burbuja({ de, hora, ancha = false, children }: { de: "yo" | "asistente"; hora?: string; ancha?: boolean; children: React.ReactNode }) {
  const yo = de === "yo";
  return (
    <div className={`flex ${yo ? "justify-end" : "justify-start"}`}>
      <div
        className={`min-w-0 max-w-[88%] rounded-2xl px-3 pt-2 pb-1 text-tinta shadow-sm ${yo ? "rounded-br-sm bg-burbuja-yo" : "rounded-bl-sm bg-superficie"} ${
          ancha ? "w-full lg:max-w-[95%]" : ""
        }`}
      >
        {children}
        {hora && <p className="mt-1 text-right text-xs text-tinta-3 tabular-nums">{hora}</p>}
      </div>
    </div>
  );
}

function IconoMicrofono() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function IconoEnviar() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.4 20.4 21 12 3.4 3.6l-.1 6.5L15 12 3.3 13.9z" fill="currentColor" />
    </svg>
  );
}

function IconoParar() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />
    </svg>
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
  ocupado,
}: {
  r: Respuesta;
  voto: "si" | "no" | null;
  votar: (v: "si" | "no") => void;
  confirmado: boolean;
  confirmar: () => void;
  preguntar: (p: string) => void;
  enPrototipo: (que: string) => void;
  ocupado: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        {r.resumen.map((linea, i) => (
          <p key={linea} className={i === 0 ? "text-base font-semibold" : "text-base text-tinta-2"}>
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
            <Boton key={o} variante="secundario" ancho onClick={() => preguntar(o)} disabled={ocupado}>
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

      <div className="flex items-center justify-between gap-3 border-t border-borde pt-1">
        <p className="text-sm text-tinta-3">{voto ? "¡Gracias! Nos sirve para mejorar." : "¿Te sirvió?"}</p>
        <div className="flex">
          {(["si", "no"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => votar(v)}
              aria-pressed={voto === v}
              aria-label={v === "si" ? "Me sirvió" : "No me sirvió"}
              className={`min-h-toque min-w-toque rounded-full text-lg ${voto === v ? "bg-primario-suave" : ""}`}
            >
              {v === "si" ? "👍" : "👎"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
