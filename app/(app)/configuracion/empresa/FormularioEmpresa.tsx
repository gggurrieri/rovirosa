"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { mostrarWhatsApp } from "@/lib/cliente-nuevo";
import { formatearPlata } from "@/lib/formato";
import { type Estado, guardarEmpresa, previsualizarVencimiento, type VistaPrevia } from "../actions";
import { campo, ErrorForm } from "../componentes";

const monto = (x: { ars: number; usd: number }) => [x.ars > 0 || x.usd === 0 ? formatearPlata(x.ars) : null, x.usd > 0 ? formatearPlata(x.usd, "USD") : null].filter(Boolean).join(" y ");

export function FormularioEmpresa({
  nombre,
  cuit,
  dias,
  whatsapp,
  horizonte = null,
}: {
  nombre: string;
  cuit: string | null;
  dias: number;
  whatsapp: string | null;
  /** Días de próximas salidas que ven los clientes; null = la función está apagada (no hay campo). */
  horizonte?: number | null;
}) {
  const [estado, accion, enviando] = useActionState<Estado, FormData>(guardarEmpresa, { error: null });
  const [nuevosDias, setNuevosDias] = useState(String(dias));
  const [vista, setVista] = useState<VistaPrevia>(null);
  const [, iniciar] = useTransition();
  const n = Number(nuevosDias);
  const cambia = Number.isInteger(n) && n !== dias;

  useEffect(() => {
    if (!cambia) return;
    const espera = setTimeout(() => iniciar(async () => setVista(await previsualizarVencimiento(n))), 300);
    return () => clearTimeout(espera);
  }, [cambia, n]);

  return (
    <form action={accion} className="flex flex-col gap-4 rounded-2xl bg-superficie p-5 shadow-sm">
      <label className="flex flex-col gap-1">
        <span className="text-sm text-tinta-3">Nombre de la empresa</span>
        <input name="nombre" required maxLength={120} defaultValue={nombre} className={campo} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-tinta-3">CUIT</span>
        <input name="cuit" maxLength={20} defaultValue={cuit ?? ""} placeholder="20-12345678-9" className={campo} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-tinta-3">WhatsApp para que te escriban los clientes</span>
        <input
          name="whatsapp"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={30}
          defaultValue={mostrarWhatsApp(whatsapp)}
          placeholder="11 5555 1234"
          aria-describedby="ayuda-whatsapp-empresa"
          className={campo}
        />
        <span id="ayuda-whatsapp-empresa" className="text-sm text-tinta-3">
          Sale en el link de seguimiento como «Escribirle a {nombre || "la empresa"}». Si lo dejás vacío, no hay botón.
        </span>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-tinta-3">Días para que un cobro venza (desde la entrega del auto)</span>
        <input name="dias" type="number" inputMode="numeric" min={0} max={180} required value={nuevosDias} onChange={(e) => setNuevosDias(e.target.value)} className={`${campo} max-w-32`} />
      </label>
      {horizonte !== null && (
        <label className="flex flex-col gap-1">
          <span className="text-sm text-tinta-3">Próximas salidas: mostrar las de los próximos … días</span>
          <span className="flex items-center gap-2">
            <input
              name="horizonte"
              type="number"
              inputMode="numeric"
              min={7}
              max={60}
              required
              defaultValue={horizonte}
              aria-describedby="ayuda-horizonte"
              className={`${campo} max-w-32`}
            />
            <span className="text-base text-tinta-2">días</span>
          </span>
          <span id="ayuda-horizonte" className="text-sm text-tinta-3">
            De 7 a 60. Tus clientes ven en su link de seguimiento las salidas con lugar de esos días.
          </span>
        </label>
      )}
      {cambia && vista && (
        <section aria-label="Qué cambia" className="rounded-xl bg-advertencia-suave px-4 py-3 text-base text-advertencia-profunda">
          <p className="font-semibold">Si pasás de {dias} a {n} días:</p>
          <p>
            Vencidos hoy: {vista.actual.autos} {vista.actual.autos === 1 ? "auto" : "autos"} ({monto(vista.actual)}) → pasarían a ser {vista.nuevo.autos} ({monto(vista.nuevo)}).
          </p>
          <p className="text-sm">Cambia en Inicio, Cobros, Métricas y los recordatorios.</p>
        </section>
      )}
      <ErrorForm error={estado.error} />
      <button type="submit" disabled={enviando} className="h-14 rounded-xl bg-primario text-lg font-semibold text-sobre-color active:bg-primario-fuerte disabled:opacity-60">
        {enviando ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}
