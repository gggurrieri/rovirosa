"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Recuadro para firmar con el dedo (o el mouse). Devuelve la firma como PNG en base64,
 * o "" si está vacía. La imagen sale chica (unos 20 KB) para guardarla en la base.
 */
export function Firma({ onCambio }: { onCambio: (png: string) => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const [vacia, setVacia] = useState(true);

  useEffect(() => {
    const c = lienzo.current;
    if (!c) return;
    // Resolución fija (600 × 240): igual en todos los celulares y liviana.
    c.width = 600;
    c.height = 240;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
  }, []);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };

  const empezar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dibujando.current = true;
    ultimo.current = punto(e);
  };
  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando.current || !ultimo.current) return;
    const ctx = e.currentTarget.getContext("2d");
    const p = punto(e);
    ctx?.beginPath();
    ctx?.moveTo(ultimo.current.x, ultimo.current.y);
    ctx?.lineTo(p.x, p.y);
    ctx?.stroke();
    ultimo.current = p;
    if (vacia) setVacia(false);
  };
  const terminar = () => {
    if (!dibujando.current) return;
    dibujando.current = false;
    ultimo.current = null;
    if (!vacia && lienzo.current) onCambio(lienzo.current.toDataURL("image/png"));
  };
  const borrar = () => {
    const c = lienzo.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setVacia(true);
    onCambio("");
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <canvas
          ref={lienzo}
          aria-label="Recuadro para firmar"
          onPointerDown={empezar}
          onPointerMove={mover}
          onPointerUp={terminar}
          onPointerLeave={terminar}
          onPointerCancel={terminar}
          className="h-44 w-full touch-none rounded-xl border-2 border-dashed border-borde-campo bg-white"
        />
        {vacia && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-base text-slate-600">Firmá acá con el dedo</p>}
      </div>
      <button type="button" onClick={borrar} disabled={vacia} className="inline-flex min-h-toque items-center self-end px-3 text-sm font-medium text-tinta-3 disabled:opacity-40">
        Borrar firma
      </button>
    </div>
  );
}
