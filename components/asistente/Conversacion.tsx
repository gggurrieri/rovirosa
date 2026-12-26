"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { guardarPregunta, preguntarAsistente, registrarConsulta, votarConsulta } from "@/app/(app)/diseno/asistente/acciones";
import { Aviso, Boton, Chip } from "@/components/ui";
import { guardarPedido } from "@/lib/asistente-pedidos";
import { AVISO_BETA, AVISO_CORTO_BETA, AVISO_CORTO_IA, AVISO_IA, MAX_PREGUNTA, SALUDO_BETA, SALUDO_IA, responderBeta } from "@/lib/asistente-beta";
import type { Via } from "@/lib/asistente-medicion";
import { responder, type Respuesta } from "@/lib/asistente-prototipo";
import { ZONA_HORARIA } from "@/lib/formato";
import { IconoAsistente } from "./IconoAsistente";
import { TarjetaPropuesta } from "./TarjetaPropuesta";
import { TEXTO_DICTADO, useDictado } from "./useDictado";

const ESPERA_MS = 1200; // simula lo que tardaría la versión real en buscar

const FORMATO_HORA = new Intl.DateTimeFormat("es-AR", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const horaActual = () => FORMATO_HORA.format(new Date());

/**
 * prototipo: respuestas de ejemplo (soporte). beta: guarda la pregunta y lleva a la pantalla real.
 * ia: el servidor responde con los datos de la empresa (y, si algo falla, como la beta).
 */
export type ModoAsistente = "prototipo" | "beta" | "ia";

type MensajeAsistente = {
  id: number;
  hora: string;
  de: "asistente";
  respuesta: Respuesta;
  voto: "si" | "no" | null;
  confirmado: boolean;
  nota: string | null;
  /** Id de la medición (solo tipo de respuesta, vía y pantalla), para guardar el voto. */
  consulta?: Promise<number | null>;
};
type Mensaje = { id: number; hora: string; de: "yo"; texto: string } | MensajeAsistente;


/**
 * Conversación del prototipo del asistente, con el estilo de la app de Claude: lo del dueño en un
 * globo gris a la derecha, las respuestas sin globo a todo el ancho, y abajo una caja redondeada con
 * el texto arriba y el micrófono y "enviar" abajo a la derecha. Se usa en /diseno/asistente y en el panel
 * flotante. `activo` en false apaga el micrófono. En modo "beta" no hay sugerencias ni datos: se guarda
 * lo que pregunta (avisado en pantalla) y, si reconoce el tema, ofrece la pantalla real.
 */
export function Conversacion({
  sugerencias,
  enPanel = false,
  activo = true,
  campoRef,
  modo = "prototipo",
}: {
  sugerencias: readonly string[];
  modo?: ModoAsistente;
  enPanel?: boolean;
  activo?: boolean;
  campoRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const ia = modo === "ia";
  // La IA se comporta como la beta en lo visible (sin sugerencias de ejemplo, sin votos, pregunta guardada).
  const beta = modo === "beta" || ia;
  const [texto, setTexto] = useState("");
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [buscando, setBuscando] = useState(false);
  const propio = useRef<HTMLInputElement>(null);
  const campo = campoRef ?? propio;
  const lista = useRef<HTMLDivElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const siguiente = useRef(1);

  const ruta = usePathname();

  function preguntar(pregunta: string, via: Via = "sugerencia") {
    const limpia = pregunta.trim();
    if (!limpia || buscando) return;
    setTexto("");
    setBuscando(true);
    setMensajes((m) => [...m, { id: siguiente.current++, hora: horaActual(), de: "yo", texto: limpia }]);
    campo.current?.blur();
    if (ia) {
      // Si el servidor no contesta (sin conexión, sesión vencida), la beta responde igual.
      preguntarAsistente({ texto: limpia, via: via === "sugerencia" ? "escrito" : via, ruta })
        .catch(() => responderBeta(limpia))
        .then((respuesta) => {
          const id = siguiente.current++;
          setMensajes((m) => [...m, { id, hora: horaActual(), de: "asistente", respuesta, voto: null, confirmado: false, nota: null }]);
          setBuscando(false);
        });
      return;
    }
    espera.current = setTimeout(() => {
      const id = siguiente.current++;
      const respuesta = beta ? responderBeta(limpia) : responder(limpia);
      // Prototipo: se mide el tipo de respuesta, no lo que escribió (puede traer nombres o teléfonos).
      // Beta: se guarda la pregunta (la pantalla lo avisa), para aprender qué necesita el dueño.
      if (beta) guardarPregunta({ texto: limpia, via, ruta }).catch(() => {});
      const consulta = beta ? undefined : registrarConsulta({ clave: respuesta.clave, via, ruta }).catch(() => null);
      setMensajes((m) => [...m, { id, hora: horaActual(), de: "asistente", respuesta, voto: null, confirmado: false, nota: null, consulta }]);
      setBuscando(false);
    }, beta ? ESPERA_MS / 2 : ESPERA_MS);
  }
  useEffect(() => () => clearTimeout(espera.current), []);

  // Siempre se ve lo último, como en un chat.
  useEffect(() => {
    const l = lista.current;
    if (l) l.scrollTop = l.scrollHeight;
  }, [mensajes, buscando]);

  const dictado = useDictado(setTexto, (t) => preguntar(t, "dictado"));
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
      className={`flex min-h-0 flex-col bg-superficie ${enPanel ? "flex-1" : "h-[calc(100dvh-21.5rem)] min-h-[17rem] lg:h-[calc(100dvh-16rem)] lg:min-h-[30rem] overflow-hidden rounded-tarjeta border border-borde"}`}
    >
      <div ref={lista} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
        <div>
          <QuienHabla />
          {beta ? (
            <div className="flex flex-col gap-1">
              <p className="text-base text-tinta">{ia ? SALUDO_IA : SALUDO_BETA}</p>
              {/* Aviso de privacidad (Ley 25.326): lo esencial siempre a la vista, el detalle a un toque. */}
              <details className="text-sm text-tinta-3">
                <summary className="min-h-toque cursor-pointer rounded py-2.5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primario">
                  {ia ? AVISO_CORTO_IA : AVISO_CORTO_BETA} <span className="font-medium text-primario underline underline-offset-2">Más detalles</span>
                </summary>
                <p>{ia ? AVISO_IA : AVISO_BETA}</p>
              </details>
            </div>
          ) : (
            <p className="text-base text-tinta">¡Hola! Preguntame por tus viajes, cobros y gastos, o pedime que agende un viaje.</p>
          )}
        </div>

        {mensajes.map((m) =>
          m.de === "yo" ? (
            // Lo tuyo: globo lleno a la derecha (se distingue sin leer), con la hora abajo.
            <div key={m.id} className="flex flex-col items-end gap-1">
              <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primario px-4 py-2.5 text-base break-words text-sobre-color">{m.texto}</p>
              <time className="px-1 text-sm text-tinta-3">{m.hora}</time>
            </div>
          ) : (
            // La respuesta va sin globo, a todo el ancho (las listas con montos no se aprietan en 375 px),
            // con el ícono y el nombre arriba para que se sepa quién habla.
            <section key={m.id} aria-label="Respuesta" className="min-w-0">
              <QuienHabla hora={m.hora} />
              <RespuestaVista
                r={m.respuesta}
                conVoto={!beta}
                voto={m.voto}
                votar={(v) => {
                  cambiar(m.id, { voto: v });
                  m.consulta?.then((c) => (c ? votarConsulta(c, v) : undefined)).catch(() => {});
                }}
                confirmado={m.confirmado}
                confirmar={() => {
                  cambiar(m.id, { confirmado: true });
                  if (m.respuesta.orden?.pedido) guardarPedido(m.respuesta.orden.pedido);
                }}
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
          ),
        )}

        {buscando && (
          <p className="flex items-center gap-1.5 py-1" role="status">
            <Avatar />
            <span className="w-1" aria-hidden="true" />
            <span className="sr-only">Buscando en tus viajes y cobros…</span>
            {[0, 150, 300].map((d) => (
              <span key={d} aria-hidden="true" className="h-2 w-2 animate-bounce rounded-full bg-tinta-3" style={{ animationDelay: `${d}ms` }} />
            ))}
          </p>
        )}
      </div>

      <div className={`flex flex-col gap-2 pt-1 ${enPanel ? "pb-[calc(0.5rem+env(safe-area-inset-bottom))] in-data-teclado:pb-2" : "pb-3"}`}>
        <div className="flex gap-2 overflow-x-auto px-3 pb-1 empty:hidden" aria-label="Preguntas sugeridas">
          {(beta ? [] : sugerencias).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => preguntar(s)}
              disabled={buscando || escuchando}
              className="min-h-toque shrink-0 rounded-full border border-borde bg-superficie px-3 text-sm text-tinta-2 active:bg-fondo disabled:opacity-60"
            >
              {s}
            </button>
          ))}
        </div>

        {/* Caja de escritura como la de Claude: texto arriba, micrófono y enviar abajo a la derecha. */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dictado.detener();
            preguntar(texto, "escrito");
          }}
          className="mx-3 flex flex-col gap-1 rounded-3xl border border-borde bg-superficie px-2 pt-1 pb-2 shadow-sm focus-within:border-tinta-3"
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
            placeholder={escuchando ? "Te escucho…" : "Preguntale a TrakRoad"}
            enterKeyHint="send"
            autoComplete="off"
            maxLength={beta ? MAX_PREGUNTA : 200}
            className="min-h-11 w-full bg-transparent px-2 text-base text-tinta outline-none placeholder:text-tinta-3"
          />
          <div className="flex items-center gap-2">
            <p className={`min-w-0 flex-1 px-2 text-sm ${escuchando ? "text-tinta-2" : "text-peligro"}`} role="status">
              {avisoDictado}
            </p>
            {dictado.disponible && (
              <button
                type="button"
                onClick={() => (escuchando ? dictado.parar() : dictado.empezar())}
                aria-label={escuchando ? "Dejar de escuchar" : "Dictar"}
                aria-pressed={escuchando}
                disabled={buscando}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-50 ${
                  escuchando ? "animate-pulse bg-peligro text-sobre-color" : "text-tinta-2 active:bg-fondo"
                }`}
              >
                {escuchando ? <IconoParar /> : <IconoMicrofono />}
              </button>
            )}
            <button
              type="submit"
              aria-label="Enviar"
              disabled={buscando || !hayTexto}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-tinta text-sobre-color active:bg-tinta-2 disabled:bg-borde disabled:text-superficie"
            >
              <IconoEnviar />
            </button>
          </div>
        </form>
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
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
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
  conVoto,
  voto,
  votar,
  confirmado,
  confirmar,
  preguntar,
  enPrototipo,
  ocupado,
}: {
  r: Respuesta;
  conVoto: boolean;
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
          <p key={`${i}-${linea}`} className={i === 0 ? "text-base font-semibold" : "text-base text-tinta-2"}>
            {linea}
          </p>
        ))}
      </div>

      {r.propuesta && <TarjetaPropuesta p={r.propuesta} />}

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

      {r.datos && (
        <dl className="flex flex-col divide-y divide-borde rounded-control border border-borde">
          {r.datos.map((d) => (
            <div key={d.etiqueta} className="flex flex-wrap justify-between gap-x-3 px-3 py-2">
              <dt className="text-base text-tinta-2">{d.etiqueta}</dt>
              <dd className="text-base font-semibold break-words">{d.valor}</dd>
            </div>
          ))}
        </dl>
      )}

      {r.enlace && (
        <Boton href={r.enlace.href} ancho>
          {r.enlace.texto}
        </Boton>
      )}

      {r.enlaces?.map((e) => (
        <Boton key={e.href} href={e.href} variante="secundario" ancho>
          {e.texto}
        </Boton>
      ))}

      {r.pie && <p className="text-sm text-tinta-3">{r.pie}</p>}

      {r.accion && (
        <Boton ancho onClick={() => enPrototipo(r.accion!)}>
          {r.accion}
        </Boton>
      )}

      {conVoto && (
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
      )}
    </div>
  );
}

function Avatar() {
  return (
    <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-tinta text-sobre-color">
      <IconoAsistente tamano={16} chispa="var(--color-acento)" />
    </span>
  );
}

/** Ícono, nombre y hora arriba de lo que dice TrakRoad. */
function QuienHabla({ hora }: { hora?: string }) {
  return (
    <p className="mb-2 flex items-center gap-2 text-sm">
      <Avatar />
      <span className="font-semibold text-tinta">TrakRoad</span>
      {hora && (
        <>
          <span aria-hidden="true" className="text-tinta-3">·</span>
          <time className="text-tinta-3">{hora}</time>
        </>
      )}
    </p>
  );
}
