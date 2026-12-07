"use client";

import { useState } from "react";
import { claseBoton, type TamanoBoton, type VarianteBoton } from "@/components/ui/Boton";

/** La app instalada en la pantalla de inicio (sin barra del navegador). */
function esAppInstalada() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * PDF de una constancia (o de un recibo, con `url`, `archivo` y `titulo`). En el navegador se abre en otra pestaña. En la app instalada, abrirlo
 * dejaría a la persona en el PDF sin forma de volver (el iPhone no muestra barra ni botón atrás):
 * se baja y se ofrece con el menú de compartir del celular (guardar, WhatsApp, imprimir).
 */
export function BotonPDF({
  token,
  numero,
  children,
  variante = "secundario",
  tamano = "normal",
  ancho = false,
  url: urlPropia,
  archivo: nombreArchivo,
  titulo: tituloPropio,
}: {
  token?: string;
  numero: number;
  /** Otro PDF (por ejemplo, el recibo de un pago). */
  url?: string;
  archivo?: string;
  titulo?: string;
  children: React.ReactNode;
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  ancho?: boolean;
}) {
  const [estado, setEstado] = useState<"listo" | "bajando" | "error">("listo");
  const url = urlPropia ?? `/constancia/${token}`;

  async function compartir(e: React.MouseEvent<HTMLAnchorElement>) {
    if (!esAppInstalada()) return; // el link común abre otra pestaña
    e.preventDefault();
    setEstado("bajando");
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const archivo = new File([await r.blob()], nombreArchivo ?? `constancia-${numero}.pdf`, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], title: tituloPropio ?? `Constancia de entrega N° ${numero}` }).catch((err: unknown) => {
          if ((err as Error)?.name !== "AbortError") throw err; // cerrar el menú no es un error
        });
      } else {
        const enlace = document.createElement("a");
        enlace.href = URL.createObjectURL(archivo);
        enlace.download = archivo.name;
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(enlace.href), 10_000);
      }
      setEstado("listo");
    } catch {
      setEstado("error");
    }
  }

  return (
    <span className={`flex flex-col gap-1 ${ancho ? "w-full" : ""}`}>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={compartir}
        aria-busy={estado === "bajando" || undefined}
        className={claseBoton({ variante, tamano, ancho })}
      >
        {estado === "bajando" ? "Preparando el PDF…" : children}
      </a>
      {estado === "error" && (
        <span role="alert" className="text-sm text-peligro">
          No se pudo bajar el PDF. Revisá la conexión y probá de nuevo.
        </span>
      )}
    </span>
  );
}
