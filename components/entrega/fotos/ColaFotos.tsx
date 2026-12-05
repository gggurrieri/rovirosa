"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Angulo, Momento } from "@/lib/fotos";
import { achicarFoto, fotosEnCola, guardarEnCola, sacarDeCola } from "@/lib/fotos-navegador";

export type SubirFoto = (f: FormData) => Promise<{ ok: true } | { ok: false; error: string }>;
type EstadoFoto = "enviando" | "esperando" | "lista" | "error";
export type Foto = { id: string; item: string; momento: Momento; angulo: Angulo; nota: string; url: string | null; estado: EstadoFoto; error?: string };

type Cola = {
  fotos: Foto[];
  agregar: (item: string, momento: Momento, angulo: Angulo, nota: string, archivo: Blob) => Promise<void>;
  descartar: (id: string) => void;
  /** Saca de la pantalla las fotos de un auto ya confirmado (quedan en la base). */
  olvidar: (item: string, momento: Momento) => void;
};

const Contexto = createContext<Cola | null>(null);

/** La cola si la página tiene fotos (link del chofer); null en la app. */
export const useColaFotosSiHay = (): Cola | null => useContext(Contexto);

export function useColaFotos(): Cola {
  const c = useContext(Contexto);
  if (!c) throw new Error("useColaFotos fuera de <ColaFotos>");
  return c;
}

/**
 * Cola de fotos de la página del chofer. Cada foto se achica, se guarda en el celular y se manda.
 * Si no hay señal queda "esperando" y se reintenta sola (al volver la conexión y cada 20 segundos),
 * aunque se cierre y se vuelva a abrir el link. Cada foto tiene su id: no se duplica.
 */
export function ColaFotos({
  link,
  subir,
  iniciales,
  children,
}: {
  /** Identifica el link (para no mezclar fotos de otro viaje guardadas en el mismo celular). */
  link: string;
  subir: SubirFoto;
  /** Fotos que ya están en la base sin confirmar (si se cortó a mitad de camino). */
  iniciales: { id: string; item: string; momento: Momento; angulo: Angulo }[];
  children: React.ReactNode;
}) {
  const [fotos, setFotos] = useState<Foto[]>(() => iniciales.map((f) => ({ ...f, nota: "", url: null, estado: "lista" as const })));
  const enCurso = useRef(new Set<string>());
  const archivos = useRef(new Map<string, { item: string; momento: Momento; angulo: Angulo; nota: string; archivo: Blob }>());

  const cambiar = useCallback((id: string, c: Partial<Foto>) => setFotos((fs) => fs.map((f) => (f.id === id ? { ...f, ...c } : f))), []);

  const mandar = useCallback(
    async (id: string) => {
      const a = archivos.current.get(id);
      if (!a || enCurso.current.has(id)) return;
      enCurso.current.add(id);
      cambiar(id, { estado: "enviando", error: undefined });
      const f = new FormData();
      f.set("id", id);
      f.set("item", a.item);
      f.set("momento", a.momento);
      f.set("angulo", a.angulo);
      f.set("nota", a.nota);
      f.set("archivo", a.archivo, `${id}.jpg`);
      try {
        const r = await subir(f);
        if (r.ok) {
          cambiar(id, { estado: "lista" });
          archivos.current.delete(id);
          void sacarDeCola(id);
        } else {
          // La base la rechazó (link vencido, auto ya entregado…): reintentar no sirve
          cambiar(id, { estado: "error", error: r.error });
          archivos.current.delete(id);
          void sacarDeCola(id);
        }
      } catch {
        cambiar(id, { estado: "esperando" }); // sin señal: queda en el celular
      } finally {
        enCurso.current.delete(id);
      }
    },
    [cambiar, subir],
  );

  // Al abrir: las fotos que quedaron en el celular sin mandar
  useEffect(() => {
    let vivo = true;
    void fotosEnCola(link).then((guardadas) => {
      if (!vivo) return;
      for (const g of guardadas) archivos.current.set(g.id, { item: g.item, momento: g.momento as Momento, angulo: g.angulo as Angulo, nota: g.nota, archivo: g.archivo });
      setFotos((fs) => [
        ...fs.filter((f) => !guardadas.some((g) => g.id === f.id)),
        ...guardadas.map((g) => ({ id: g.id, item: g.item, momento: g.momento as Momento, angulo: g.angulo as Angulo, nota: g.nota, url: URL.createObjectURL(g.archivo), estado: "esperando" as const })),
      ]);
      for (const g of guardadas) void mandar(g.id);
    });
    return () => {
      vivo = false;
    };
  }, [link, mandar]);

  // Reintentos: al volver la señal y cada 20 segundos
  useEffect(() => {
    const reintentar = () => {
      for (const id of archivos.current.keys()) void mandar(id);
    };
    window.addEventListener("online", reintentar);
    const reloj = setInterval(reintentar, 20_000);
    return () => {
      window.removeEventListener("online", reintentar);
      clearInterval(reloj);
    };
  }, [mandar]);

  const agregar = useCallback(
    async (item: string, momento: Momento, angulo: Angulo, nota: string, original: Blob) => {
      const id = crypto.randomUUID();
      setFotos((fs) => [...fs, { id, item, momento, angulo, nota, url: null, estado: "enviando" }]);
      let archivo: Blob;
      try {
        archivo = await achicarFoto(original);
      } catch {
        cambiar(id, { estado: "error", error: "No se pudo leer la foto. Sacala de nuevo." });
        return;
      }
      cambiar(id, { url: URL.createObjectURL(archivo) });
      archivos.current.set(id, { item, momento, angulo, nota, archivo });
      await guardarEnCola({ id, link, item, momento, angulo, nota, archivo, creada: Date.now() });
      await mandar(id);
    },
    [cambiar, link, mandar],
  );

  const descartar = useCallback((id: string) => {
    archivos.current.delete(id);
    void sacarDeCola(id);
    setFotos((fs) => fs.filter((f) => f.id !== id));
  }, []);

  const olvidar = useCallback((item: string, momento: Momento) => {
    setFotos((fs) => fs.filter((f) => !(f.item === item && f.momento === momento)));
  }, []);

  const valor = useMemo(() => ({ fotos, agregar, descartar, olvidar }), [fotos, agregar, descartar, olvidar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
