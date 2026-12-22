"use client";

import { Boton, estiloCampo } from "@/components/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type FiltrosViajes as Filtros, filtrosAURL, filtrosDesdeURL } from "@/lib/grilla";
import { NOMBRE_ESTADO } from "@/lib/viajes";

const ESTADOS = Object.entries(NOMBRE_ESTADO) as [keyof typeof NOMBRE_ESTADO, string][];
const campo = estiloCampo;

/**
 * Filtros de la grilla. Viven en la URL: "atrás" los conserva y un link los comparte.
 * En el celular quedan plegados detrás de "Filtrar"; en la computadora, siempre a la vista.
 */
export function FiltrosViajes({
  filtros,
  unidades,
  clientes,
}: {
  filtros: Filtros;
  unidades: { id: string; nombre: string }[];
  clientes: { id: string; nombre: string }[];
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);
  const buscador = useRef<HTMLInputElement>(null);
  const espera = useRef<number | undefined>(undefined);

  // En la computadora los filtros se aplican solos (sin "Aplicar"): la búsqueda, 400 ms después
  // de dejar de escribir; los desplegables y estados, al cambiarlos. En el celular, con "Aplicar".
  const enComputadora = () => window.matchMedia("(min-width: 1024px)").matches;
  const aplicarSolo = (demora: number) => {
    if (!enComputadora()) return;
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => formulario.current?.requestSubmit(), demora);
  };

  // "/" lleva al buscador (como en Gmail o GitHub), salvo que ya se esté escribiendo en un campo.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      buscador.current?.focus();
    };
    window.addEventListener("keydown", alTeclear);
    return () => {
      window.removeEventListener("keydown", alTeclear);
      window.clearTimeout(espera.current);
    };
  }, []);
  const activos =
    filtros.estados.length + [filtros.cobro, filtros.desde, filtros.hasta, filtros.unidad, filtros.cliente, filtros.texto, filtros.falta].filter(Boolean).length;

  function aplicar(formData: FormData) {
    const params = new URLSearchParams();
    for (const [clave, valor] of formData) if (typeof valor === "string" && valor.trim() !== "") params.append(clave, valor);
    const nuevos = filtrosDesdeURL(params);
    // Se conserva el orden elegido; se vuelve a la primera página.
    const qs = filtrosAURL(nuevos, { orden: filtros.orden, dir: filtros.dir, pagina: 1 });
    setAbierto(false);
    router.push(qs ? `/viajes?${qs}` : "/viajes");
  }

  return (
    <section aria-label="Filtros" className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        className="flex min-h-campo items-center justify-between rounded-control border border-borde-campo bg-superficie px-4 text-base font-medium lg:hidden"
      >
        <span>🔎 Filtrar{activos > 0 ? ` (${activos} ${activos === 1 ? "filtro" : "filtros"})` : ""}</span>
        <span aria-hidden="true">{abierto ? "▴" : "▾"}</span>
      </button>

      <form
        ref={formulario}
        action={aplicar}
        onChange={(e) => aplicarSolo((e.target as HTMLElement).getAttribute("name") === "q" ? 400 : 0)}
        className={`${abierto ? "flex" : "hidden"} flex-col gap-3 rounded-2xl bg-superficie p-4 shadow-sm lg:flex`}
      >
        {/* Computadora, en 3 filas: búsqueda y cliente; cobro, unidad y fechas; estados a lo ancho (entran en una línea). */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
          <label className="flex flex-col gap-1 lg:col-span-2">
            <span className="text-sm text-tinta-3">
              Buscar <kbd className="ml-1 hidden rounded border border-borde px-1 text-xs lg:inline">/</kbd>
            </span>
            <input ref={buscador} name="q" type="search" defaultValue={filtros.texto} placeholder="Ruta, cliente, unidad, código…" className={campo} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-tinta-3">Cobro</span>
            <select name="cobro" defaultValue={filtros.cobro ?? ""} className={campo}>
              <option value="">Todos</option>
              <option value="con_saldo">Con saldo</option>
              <option value="vencidos">Vencidos</option>
              <option value="pagados">Pagados</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-tinta-3">Unidad</span>
            <select name="unidad" defaultValue={filtros.unidad ?? ""} className={campo}>
              <option value="">Todas</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 lg:col-span-2">
            <span className="text-sm text-tinta-3">Cliente</span>
            <select name="cliente" defaultValue={filtros.cliente ?? ""} className={campo}>
              <option value="">Todos</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-tinta-3">Salida desde</span>
            <input name="desde" type="date" defaultValue={filtros.desde ?? ""} className={campo} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-tinta-3">Salida hasta</span>
            <input name="hasta" type="date" defaultValue={filtros.hasta ?? ""} className={campo} />
          </label>
          <fieldset className="flex flex-col gap-1 lg:col-span-3">
            <legend className="mb-1 text-sm text-tinta-3">Estado del viaje</legend>
            <div className="flex flex-wrap gap-2">
              {ESTADOS.map(([valor, texto]) => (
                <label
                  key={valor}
                  className="flex min-h-toque cursor-pointer items-center rounded-full border border-borde-campo px-4 text-sm lg:min-h-10 lg:px-3 has-[:checked]:border-primario has-[:checked]:bg-primario-suave has-[:checked]:text-primario-fuerte has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-primario"
                >
                  <input type="checkbox" name="estado" value={valor} defaultChecked={filtros.estados.includes(valor)} className="sr-only" />
                  {texto}
                </label>
              ))}
            </div>
          </fieldset>
          {/* Autos por entregar sin patente ni chasis (el aviso de Inicio trae acá) */}
          <div className="flex flex-wrap gap-2 lg:items-end lg:justify-end">
            <label className="flex min-h-toque cursor-pointer items-center rounded-full border border-borde-campo px-4 text-sm lg:min-h-10 lg:px-3 has-[:checked]:border-primario has-[:checked]:bg-primario-suave has-[:checked]:text-primario-fuerte has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-primario">
              <input type="checkbox" name="falta" value="identificacion" defaultChecked={filtros.falta === "identificacion"} className="sr-only" />
              ⚠️ Falta patente o chasis
            </label>
            {/* Constancias sin mandar: solo se llega desde el aviso de Inicio; acá se ve y se puede sacar */}
            {filtros.falta === "constancia" && (
              <label className="flex min-h-toque cursor-pointer items-center rounded-full border border-borde-campo px-4 text-sm lg:min-h-10 lg:px-3 has-[:checked]:border-primario has-[:checked]:bg-primario-suave has-[:checked]:text-primario-fuerte has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-primario">
                <input type="checkbox" name="falta" value="constancia" defaultChecked className="sr-only" />
                📄 Constancia sin mandar
              </label>
            )}
          </div>
        </div>
        <div className={`flex items-center gap-4 ${activos === 0 ? "lg:-mt-3 lg:h-0 lg:overflow-hidden" : ""}`}>
          {/* En la computadora se aplica solo; el botón queda para el celular (y para Enter) */}
          <Boton type="submit" className="lg:sr-only">
            Aplicar
          </Boton>
          {activos > 0 && (
            <Link href="/viajes" className="inline-flex min-h-toque items-center text-base font-medium text-tinta-3 underline">
              Limpiar filtros
            </Link>
          )}
        </div>
      </form>
    </section>
  );
}
