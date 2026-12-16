"use client";

import { Boton, estiloCampo } from "@/components/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type FiltrosPagos as Filtros, filtrosPagosAURL, filtrosPagosDesdeURL, MEDIOS } from "@/lib/pagos-grilla";

/**
 * Filtros de «Todos los pagos». Viven en la URL: «atrás» los conserva y un link los comparte.
 * En el celular quedan plegados detrás de «Filtrar»; en la computadora, a la vista y se aplican solos.
 */
export function FiltrosPagos({ filtros, clientes }: { filtros: Filtros; clientes: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);
  const espera = useRef<number | undefined>(undefined);
  const activos = [filtros.cliente, filtros.desde, filtros.hasta, filtros.medio, filtros.anulados].filter(Boolean).length;

  function aplicar(formData: FormData) {
    const params = new URLSearchParams();
    for (const [clave, valor] of formData) if (typeof valor === "string" && valor.trim() !== "") params.append(clave, valor);
    const qs = filtrosPagosAURL(filtrosPagosDesdeURL(params), { pagina: 1 });
    setAbierto(false);
    router.push(qs ? `/cobros/pagos?${qs}` : "/cobros/pagos");
  }

  // En la computadora se aplica solo. Las fechas esperan a que se termine de escribir (si no,
  // buscaría con el año a medio tipear); los desplegables y la casilla, al instante.
  const alCambiar = (e: React.FormEvent<HTMLFormElement>) => {
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    const esFecha = (e.target as HTMLInputElement).type === "date";
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => formulario.current?.requestSubmit(), esFecha ? 900 : 0);
  };
  useEffect(() => () => window.clearTimeout(espera.current), []);

  return (
    <section aria-label="Filtros" className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-controls="filtros-pagos"
        className="flex min-h-campo items-center justify-between rounded-control border border-borde-campo bg-white px-4 text-base font-medium lg:hidden"
      >
        <span>🔎 Filtrar{activos > 0 ? ` (${activos} ${activos === 1 ? "filtro" : "filtros"})` : ""}</span>
        <span aria-hidden="true">{abierto ? "▴" : "▾"}</span>
      </button>

      <form
        id="filtros-pagos"
        ref={formulario}
        action={aplicar}
        onChange={alCambiar}
        className={`${abierto ? "flex" : "hidden"} flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm lg:flex`}
      >
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-5 lg:items-end">
          <label className="flex flex-col gap-1 lg:col-span-2">
            <span className="text-sm text-slate-600">Cliente</span>
            <select name="cliente" defaultValue={filtros.cliente ?? ""} className={estiloCampo}>
              <option value="">Todos</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-slate-600">Desde</span>
            <input name="desde" type="date" defaultValue={filtros.desde ?? ""} className={estiloCampo} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-slate-600">Hasta</span>
            <input name="hasta" type="date" defaultValue={filtros.hasta ?? ""} className={estiloCampo} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-slate-600">Medio</span>
            <select name="medio" defaultValue={filtros.medio ?? ""} className={estiloCampo}>
              <option value="">Todos</option>
              {MEDIOS.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.texto}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex min-h-toque cursor-pointer items-center gap-2 text-base">
            <input type="checkbox" name="anulados" value="1" defaultChecked={filtros.anulados} className="size-5" />
            Mostrar anulados
          </label>
          {/* En la computadora se aplica solo; el botón queda para el celular (y para Enter). */}
          <Boton type="submit" className="lg:sr-only">
            Aplicar
          </Boton>
          {activos > 0 && (
            <Link href="/cobros/pagos" className="inline-flex min-h-toque items-center text-base font-medium text-tinta-3 underline">
              Limpiar filtros
            </Link>
          )}
        </div>
      </form>
    </section>
  );
}
