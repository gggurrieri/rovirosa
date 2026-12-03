"use client";

import Link from "next/link";
import { useState } from "react";
import { BotonPDF } from "./BotonPDF";
import { type AutoAEntregar, agruparPorCliente, validarEntrega } from "@/lib/constancias";
import { Firma } from "./Firma";
import { Boton, Deslizar, ErrorFormulario, estiloCampo, estiloTextarea } from "@/components/ui";

export type DatosEntrega = { items: string[]; nombre: string; dni: string; observaciones: string; firma: string };
export type ResultadoEntrega = { ok: true; numero: number; token: string; viajeEntregado: boolean } | { ok: false; error: string };

/**
 * Entregar con firma: los autos van agrupados por cliente (una constancia por cliente).
 * Sirve para el chofer (con su link) y para el dueño o administración (desde la app).
 */
export function FormularioEntrega({
  autos,
  empresa,
  registrar,
  viajeId,
}: {
  autos: AutoAEntregar[];
  empresa: string;
  registrar: (d: DatosEntrega) => Promise<ResultadoEntrega>;
  /** Desde la app: la constancia se ve en su pantalla, con "Volver al viaje". */
  viajeId?: string;
}) {
  // Si queda un solo cliente por entregar, el formulario ya viene abierto: un toque menos.
  const [abierto, setAbierto] = useState<string | null>(() => {
    const conPendientes = agruparPorCliente(autos).filter((g) => g.autos.some((a) => !a.entregado));
    return conPendientes.length === 1 ? conPendientes[0].cliente_id : null;
  });
  const [hechas, setHechas] = useState<{ numero: number; token: string; cliente: string; autos: number }[]>([]);
  const [entregados, setEntregados] = useState<Set<string>>(new Set());
  const grupos = agruparPorCliente(autos.map((a) => (entregados.has(a.item_id) ? { ...a, entregado: true } : a)));
  const pendientes = grupos.filter((g) => g.autos.some((a) => !a.entregado));

  return (
    <div className="flex flex-col gap-4">
      {hechas.map((h) => (
        <div key={h.token} role="status" className="rounded-2xl bg-emerald-50 p-4 text-base text-emerald-900">
          <p className="font-semibold">
            ✅ Entregado{h.autos > 1 ? `s ${h.autos} autos` : ""} a {h.cliente}. Constancia N° {h.numero}.
          </p>
          {viajeId ? (
            <Link href={`/viajes/${viajeId}/constancias/${h.numero}`} className="mt-1 inline-flex min-h-11 items-center font-medium underline">
              Ver la constancia
            </Link>
          ) : (
            <BotonPDF token={h.token} numero={h.numero} variante="texto" tamano="compacto">
              Ver la constancia (PDF)
            </BotonPDF>
          )}
        </div>
      ))}
      {pendientes.length === 0 && (
        <p className="rounded-2xl bg-white p-5 text-center text-lg font-semibold shadow-sm">🎉 Todos los autos de este viaje están entregados.</p>
      )}
      {grupos.map((g) => (
        <Grupo
          key={g.cliente_id}
          grupo={g}
          empresa={empresa}
          abierto={abierto === g.cliente_id}
          abrir={() => setAbierto(g.cliente_id)}
          cerrar={() => setAbierto(null)}
          registrar={registrar}
          alTerminar={(r, items) => {
            setHechas((h) => [...h, { numero: r.numero, token: r.token, cliente: g.cliente, autos: items.length }]);
            setEntregados((e) => new Set([...e, ...items]));
            setAbierto(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      ))}
    </div>
  );
}

function Grupo({
  grupo,
  empresa,
  abierto,
  abrir,
  cerrar,
  registrar,
  alTerminar,
}: {
  grupo: ReturnType<typeof agruparPorCliente>[number];
  empresa: string;
  abierto: boolean;
  abrir: () => void;
  cerrar: () => void;
  registrar: (d: DatosEntrega) => Promise<ResultadoEntrega>;
  alTerminar: (r: { numero: number; token: string }, items: string[]) => void;
}) {
  const disponibles = grupo.autos.filter((a) => !a.entregado);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set(disponibles.map((a) => a.item_id)));
  const [nombre, setNombre] = useState("");
  const [dni, setDni] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [firma, setFirma] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const lugares = [...new Set(grupo.autos.map((a) => a.entrega))];

  async function guardar() {
    const datos = { items: [...elegidos].filter((id) => disponibles.some((a) => a.item_id === id)), nombre, dni, observaciones, firma };
    const invalido = validarEntrega(datos);
    if (invalido) {
      setError(invalido);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await registrar(datos);
      if (r.ok) alTerminar(r, datos.items);
      else setError(r.error);
    } catch {
      // Sin señal en la ruta: no se perdió nada, la firma y los datos siguen en pantalla.
      setError("No se pudo guardar: parece que no hay señal. Los datos y la firma siguen acá: probá de nuevo cuando tengas internet.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section aria-label={`Entrega a ${grupo.cliente}`} className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold break-words">{grupo.cliente}</h2>
      <p className="text-sm text-slate-600">📍 {lugares.join(" · ")}</p>
      <ul className="mt-3 flex flex-col gap-2">
        {grupo.autos.map((a) => (
          <li key={a.item_id}>
            {a.entregado || !abierto ? (
              a.entregado ? (
              <p className="flex min-h-11 items-center gap-2 text-base text-emerald-800">
                ✅ {a.vehiculo ?? "Auto"} {a.dominio && <span className="text-sm text-slate-600">({a.dominio})</span>}
                <span className="text-sm">{a.constancia ? `· constancia N° ${a.constancia}` : "· entregado"}</span>
              </p>
              ) : (
                <p className="flex min-h-toque items-center gap-2 text-base">
                  🚗 {a.vehiculo ?? "Auto"} {a.dominio && <span className="text-sm text-tinta-3">({a.dominio})</span>}
                </p>
              )
            ) : (
              <label className="flex min-h-11 items-center gap-3 text-base">
                <input
                  type="checkbox"
                  checked={elegidos.has(a.item_id)}
                  onChange={(e) => {
                    const s = new Set(elegidos);
                    if (e.target.checked) s.add(a.item_id);
                    else s.delete(a.item_id);
                    setElegidos(s);
                  }}
                  className="h-6 w-6 shrink-0 accent-primario"
                />
                <span className="min-w-0 break-words">
                  {a.vehiculo ?? "Auto"} {a.dominio && <span className="text-sm text-slate-600">({a.dominio})</span>}
                  {a.contacto && <span className="block text-sm text-slate-600">Contacto: {a.contacto}</span>}
                </span>
              </label>
            )}
          </li>
        ))}
      </ul>

      {disponibles.length > 0 && !abierto && (
        <Boton onClick={abrir} tamano="accion" ancho className="mt-3">
          ✍️ Entregar con firma
        </Boton>
      )}

      {abierto && (
        <div className="mt-4 flex flex-col gap-4 border-t border-slate-100 pt-4">
          <label className="flex flex-col gap-1">
            <span className="text-base font-medium text-tinta-2">Nombre y apellido de quien recibe</span>
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="next"
              maxLength={120}
              className={`${estiloCampo} text-lg`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-base font-medium text-tinta-2">DNI</span>
            <input
              value={dni}
              onChange={(e) => setDni(e.target.value)}
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              maxLength={12}
              placeholder="Solo el número, sin foto"
              className={`${estiloCampo} text-lg tabular-nums`}
            />
          </label>
          <details>
            <summary className="flex min-h-toque cursor-pointer items-center text-base font-medium text-primario">+ Agregar observaciones (opcional)</summary>
            <textarea
              aria-label="Observaciones"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              maxLength={1000}
              rows={2}
              placeholder="Por ejemplo: rayón en la puerta trasera izquierda"
              className={estiloTextarea}
            />
          </details>
          <div className="flex flex-col gap-1">
            <span className="text-base font-medium text-tinta-2">Firma de quien recibe</span>
            {/* Ley 25.326, art. 6: para qué se piden los datos y quién los guarda */}
            <span className="text-sm text-slate-600">
              El nombre, el DNI y la firma se usan solo como constancia de esta entrega y los guarda {empresa}. Podés pedirle acceso o corrección.
            </span>
            <Firma
              onCambio={(f) => {
                setFirma(f);
                setError(null);
              }}
            />
          </div>
          <ErrorFormulario error={error} />
          <Deslizar
            texto={`Guardar entrega (${[...elegidos].filter((id) => disponibles.some((a) => a.item_id === id)).length})`}
            onConfirmar={guardar}
            variante="exito"
            enviando={guardando}
          />
          <Boton onClick={cerrar} variante="texto" className="text-tinta-3">
            Cancelar
          </Boton>
        </div>
      )}
    </section>
  );
}
