"use client";

import { useRef, useState } from "react";
import { Boton, estiloCampo } from "@/components/ui";
import { type Angulo, faltantes, type Momento, NOMBRE_ANGULO, PASOS, textoFaltan } from "@/lib/fotos";
import { type Foto, useColaFotos } from "./ColaFotos";

const ICONO: Record<Foto["estado"], string> = { enviando: "⏳", esperando: "📶", lista: "✅", error: "⚠️" };
const TEXTO: Record<Foto["estado"], string> = { enviando: "Mandando…", esperando: "Sin señal: se manda sola", lista: "Lista", error: "No se guardó" };

/** Estado de las fotos de un auto en un momento: qué falta y si hay alguna sin mandar. */
export function useEstadoFotos(item: string, momento: Momento) {
  const { fotos } = useColaFotos();
  const propias = fotos.filter((f) => f.item === item && f.momento === momento);
  const listas = propias.filter((f) => f.estado === "lista").map((f) => f.angulo);
  return {
    propias,
    faltan: faltantes(listas),
    sinMandar: propias.filter((f) => f.estado === "enviando" || f.estado === "esperando").length,
  };
}

/**
 * Fotos guiadas de un auto: un botón grande con la próxima foto (frente → lateral izquierdo →
 * trasera → lateral derecho → tablero), las opcionales se pueden saltear, y al final daños con nota.
 * Abre la cámara de atrás del celular; en la computadora, el selector de archivos.
 */
export function FotosAuto({ item, momento, auto, obligatorias }: { item: string; momento: Momento; auto: string; obligatorias: boolean }) {
  const { agregar, descartar } = useColaFotos();
  const { propias, faltan, sinMandar } = useEstadoFotos(item, momento);
  const [salteadas, setSalteadas] = useState<Set<Angulo>>(new Set());
  const [nota, setNota] = useState<string | null>(null);
  const camaras = useRef(new Map<Angulo, HTMLInputElement>());

  const tomadas = new Set(propias.filter((f) => f.estado !== "error").map((f) => f.angulo));
  const proximo = PASOS.find((p) => !tomadas.has(p.angulo) && !salteadas.has(p.angulo));
  const abrir = (a: Angulo) => camaras.current.get(a)?.click();
  const elegida = (a: Angulo, e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = ""; // para poder sacar otra del mismo ángulo
    if (!archivo) return;
    void agregar(item, momento, a, a === "dano" ? (nota ?? "").trim() : "", archivo);
    if (a === "dano") setNota(null);
  };

  return (
    <div className="flex flex-col gap-3" aria-label={`Fotos ${momento === "retiro" ? "del retiro" : "de la entrega"} de ${auto}`} role="group">
      {[...PASOS.map((p) => p.angulo), "dano" as const].map((a) => (
        <input
          key={a}
          ref={(el) => {
            if (el) camaras.current.set(a, el);
          }}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          aria-label={`Sacar foto: ${NOMBRE_ANGULO[a]} de ${auto}`}
          onChange={(e) => elegida(a, e)}
        />
      ))}

      {proximo ? (
        <div className="flex flex-col gap-2 rounded-control bg-fondo p-3">
          <p className="text-base">
            <strong>
              {proximo.titulo}
              {!proximo.obligatoria && " (opcional)"}
            </strong>
            <span className="block text-sm text-tinta-3">{proximo.ayuda}</span>
          </p>
          <Boton onClick={() => abrir(proximo.angulo)} tamano="accion" ancho>
            📸 Sacar foto: {proximo.titulo}
          </Boton>
          {!proximo.obligatoria && (
            <Boton variante="texto" onClick={() => setSalteadas((s) => new Set([...s, proximo.angulo]))}>
              Saltear
            </Boton>
          )}
        </div>
      ) : (
        <p className="text-base font-medium text-exito-fuerte">✓ Fotos de la vuelta listas</p>
      )}

      {propias.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {propias.map((f) => (
            <li key={f.id} className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => (f.estado === "error" ? descartar(f.id) : abrir(f.angulo))}
                className="relative aspect-[4/3] overflow-hidden rounded-control bg-fondo text-left"
                aria-label={f.estado === "error" ? `Quitar foto con error: ${NOMBRE_ANGULO[f.angulo]}` : `Volver a sacar: ${NOMBRE_ANGULO[f.angulo]}`}
              >
                {f.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- foto local del celular (blob:), no pasa por el optimizador
                  <img src={f.url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center text-2xl" aria-hidden="true">📷</span>
                )}
                <span className="absolute right-1 bottom-1 rounded bg-white/90 px-1 text-sm" title={TEXTO[f.estado]}>
                  {ICONO[f.estado]}
                </span>
              </button>
              <span className="text-sm leading-tight text-tinta-2">
                {NOMBRE_ANGULO[f.angulo]}
                {f.nota && `: ${f.nota}`}
                {f.estado !== "lista" && <span className={`block ${f.estado === "error" ? "text-peligro" : "text-tinta-3"}`}>{f.error ?? TEXTO[f.estado]}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {nota === null ? (
        <Boton variante="secundario" onClick={() => setNota("")} ancho>
          + Foto de un daño
        </Boton>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-base font-medium text-tinta-2">¿Qué daño es y dónde?</span>
            <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} placeholder="Ej.: raspón en la puerta izquierda" className={estiloCampo} />
          </label>
          <div className="flex gap-2">
            <Boton onClick={() => abrir("dano")} disabled={nota.trim().length < 3}>
              📸 Sacar foto del daño
            </Boton>
            <Boton variante="texto" onClick={() => setNota(null)}>
              Cancelar
            </Boton>
          </div>
        </div>
      )}

      {obligatorias && faltan.length > 0 && <p className="text-sm text-tinta-3">{textoFaltan(faltan)} (obligatorias).</p>}
      {sinMandar > 0 && (
        <p className="text-sm text-tinta-3" role="status">
          {sinMandar === 1 ? "1 foto se está mandando" : `${sinMandar} fotos se están mandando`}. Si no hay señal, quedan guardadas en el celular y se mandan solas.
        </p>
      )}
    </div>
  );
}
