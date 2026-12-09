"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Lo mínimo del reconocimiento de voz del navegador (no está en los tipos de TypeScript). */
type Reconocimiento = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type Constructor = new () => Reconocimiento;

function constructor(): Constructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type EstadoDictado = "listo" | "escuchando" | "sin-permiso" | "no-escuche" | "sin-conexion" | "error";

const nada = () => () => {};

/**
 * Dictado con el reconocimiento de voz del navegador (gratis, es-AR). Va escribiendo en `alTexto`
 * y, al terminar la frase, llama a `alTerminar` con el texto final. Si el navegador no lo tiene
 * (Firefox, algunas apps instaladas en iPhone), `disponible` es false y se usa el micrófono del teclado.
 */
export function useDictado(alTexto: (t: string) => void, alTerminar: (t: string) => void) {
  const disponible = useSyncExternalStore(nada, () => constructor() !== null, () => false);
  const [estado, setEstado] = useState<EstadoDictado>("listo");
  const rec = useRef<Reconocimiento | null>(null);
  const texto = useRef("");
  const llamadas = useRef({ alTexto, alTerminar });
  useEffect(() => {
    llamadas.current = { alTexto, alTerminar };
  });

  const detener = useCallback(() => {
    rec.current?.abort();
    rec.current = null;
    setEstado((s) => (s === "escuchando" ? "listo" : s));
  }, []);

  const empezar = useCallback(() => {
    const C = constructor();
    if (!C) return;
    detener();
    const r = new C();
    r.lang = "es-AR";
    r.interimResults = true;
    r.continuous = false;
    texto.current = "";
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      texto.current = t;
      llamadas.current.alTexto(t);
    };
    r.onerror = (e) => {
      setEstado(e.error === "not-allowed" || e.error === "service-not-allowed" ? "sin-permiso" : e.error === "no-speech" ? "no-escuche" : e.error === "network" ? "sin-conexion" : e.error === "aborted" ? "listo" : "error");
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      const final = texto.current.trim();
      setEstado((s) => (s === "escuchando" ? (final ? "listo" : "no-escuche") : s));
      if (final) llamadas.current.alTerminar(final);
    };
    rec.current = r;
    setEstado("escuchando");
    try {
      r.start();
    } catch {
      setEstado("error");
    }
  }, [detener]);

  const parar = useCallback(() => {
    if (rec.current) rec.current.stop();
    else setEstado("listo");
  }, []);

  useEffect(() => detener, [detener]);

  return { disponible, estado, empezar, parar, detener, reiniciar: () => setEstado("listo") };
}

export const TEXTO_DICTADO: Record<EstadoDictado, string | null> = {
  listo: null,
  escuchando: "Te escucho… hablá y, cuando termines, quedate en silencio.",
  "sin-permiso": "No tengo permiso para usar el micrófono. Activalo en los ajustes del navegador o usá el micrófono 🎤 del teclado.",
  "no-escuche": "No te escuché. Tocá 🎤 y probá de nuevo.",
  "sin-conexion": "Para dictar hace falta internet. Escribí la pregunta.",
  error: "No pude usar el micrófono. Usá el micrófono 🎤 del teclado.",
};
