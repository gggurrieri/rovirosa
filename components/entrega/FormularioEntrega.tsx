"use client";

import Link from "next/link";
import { useState } from "react";
import { BotonPDF } from "./BotonPDF";
import { type DatosEnvio, MandarConstancia } from "./MandarConstancia";
import { type AutoAEntregar, agruparPorCliente, validarEntrega } from "@/lib/constancias";
import { faltantes, textoFaltan } from "@/lib/fotos";
import { bloqueoSinIdentificar, estaIdentificado, limpiarIdentificaciones, normalizarIdentificacion } from "@/lib/identificacion-auto";
import { CompletarIdentificacion, type IdentificacionEscrita } from "./CompletarIdentificacion";
import { pedirUbicacion } from "@/lib/fotos-navegador";
import { useColaFotosSiHay } from "./fotos/ColaFotos";
import { FotosAuto } from "./fotos/FotosAuto";
import { Firma } from "./Firma";
import { Boton, Deslizar, ErrorFormulario, estiloCampo, estiloTextarea } from "@/components/ui";

export type DatosEntrega = {
  items: string[];
  nombre: string;
  dni: string;
  observaciones: string;
  firma: string;
  /** Solo con el link del chofer: la ubicación del celular al confirmar (o null). */
  ubicacion?: unknown;
  /** Patente o chasis escritos al entregar, por ítem (de los autos que no tenían ninguno). */
  identificaciones?: Record<string, IdentificacionEscrita>;
};
export type ResultadoEntrega =
  | {
      ok: true;
      numero: number;
      token: string;
      viajeEntregado: boolean;
      /** Repetido o ya cargado por la oficina (no bloquea). */
      avisos?: string[];
      /** Solo desde la app (nunca el link del chofer): para mandársela al cliente desde el ✅. */
      envio?: DatosEnvio;
    }
  | { ok: false; error: string };

/**
 * Entregar con firma: los autos van agrupados por cliente (una constancia por cliente).
 * Sirve para el chofer (con su link) y para el dueño o administración (desde la app).
 */
export function FormularioEntrega({
  autos,
  empresa,
  registrar,
  viajeId,
  remitente = null,
  fotos,
}: {
  autos: AutoAEntregar[];
  empresa: string;
  registrar: (d: DatosEntrega) => Promise<ResultadoEntrega>;
  /** Desde la app: la constancia se ve en su pantalla, con "Volver al viaje", y se manda al cliente. */
  viajeId?: string;
  /** Desde la app: nombre de quien entrega (firma del mail al cliente). */
  remitente?: string | null;
  /** Link del chofer: fotos de la entrega (y si son obligatorias) y ubicación al confirmar. */
  fotos?: { obligatorias: boolean };
}) {
  // Si queda un solo cliente por entregar, el formulario ya viene abierto: un toque menos.
  const [abierto, setAbierto] = useState<string | null>(() => {
    const conPendientes = agruparPorCliente(autos).filter((g) => g.autos.some((a) => !a.entregado));
    return conPendientes.length === 1 ? conPendientes[0].cliente_id : null;
  });
  const [hechas, setHechas] = useState<{ numero: number; token: string; cliente: string; autos: string[]; avisos: string[]; envio?: DatosEnvio }[]>([]);
  const [entregados, setEntregados] = useState<Set<string>>(new Set());
  const grupos = agruparPorCliente(autos.map((a) => (entregados.has(a.item_id) ? { ...a, entregado: true } : a)));
  const pendientes = grupos.filter((g) => g.autos.some((a) => !a.entregado));

  return (
    <div className="flex flex-col gap-4">
      {hechas.map((h) => (
        <div key={h.token} role="status" className="flex flex-col gap-2 rounded-tarjeta bg-exito-suave p-4 text-exito-tinta">
          <div>
            <p className="text-lg font-semibold break-words">
              <span aria-hidden="true">✅</span> Entregado{h.autos.length > 1 ? `s ${h.autos.length} autos` : ""} a {h.cliente}. Constancia N° {h.numero}.
            </p>
            {h.avisos.map((a) => (
              <p key={a} className="mt-1 text-base text-tinta-2">
                {a}
              </p>
            ))}
          </div>
          {viajeId && h.envio && (
            <>
              <p className="text-base font-medium">Mandásela al cliente:</p>
              <MandarConstancia viajeId={viajeId} numero={h.numero} envio={h.envio} autos={h.autos} empresa={empresa} remitente={remitente} tamano="accion" />
            </>
          )}
          {viajeId ? (
            <Link href={`/viajes/${viajeId}/constancias/${h.numero}`} className="inline-flex min-h-11 items-center self-start font-medium underline">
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
        <p className="rounded-2xl bg-superficie p-5 text-center text-lg font-semibold shadow-sm">🎉 Todos los autos de este viaje están entregados.</p>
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
          fotos={fotos}
          alTerminar={(r, items) => {
            const nombres = items.map((id) => g.autos.find((a) => a.item_id === id)?.vehiculo ?? "auto");
            setHechas((h) => [...h, { numero: r.numero, token: r.token, cliente: g.cliente, autos: nombres, avisos: r.avisos ?? [], envio: r.envio }]);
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
  fotos,
  alTerminar,
}: {
  grupo: ReturnType<typeof agruparPorCliente>[number];
  empresa: string;
  abierto: boolean;
  abrir: () => void;
  cerrar: () => void;
  registrar: (d: DatosEntrega) => Promise<ResultadoEntrega>;
  fotos?: { obligatorias: boolean };
  alTerminar: (r: { numero: number; token: string; avisos?: string[]; envio?: DatosEnvio }, items: string[]) => void;
}) {
  const disponibles = grupo.autos.filter((a) => !a.entregado);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set(disponibles.map((a) => a.item_id)));
  const [nombre, setNombre] = useState("");
  const [dni, setDni] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [firma, setFirma] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [identificaciones, setIdentificaciones] = useState<Record<string, IdentificacionEscrita>>({});
  const lugares = [...new Set(grupo.autos.map((a) => a.entrega))];
  const cola = useColaFotosSiHay();
  const conFotos = Boolean(fotos && cola);
  const items = [...elegidos].filter((id) => disponibles.some((a) => a.item_id === id));
  // Con fotos: lo que falta de cada auto elegido, y si hay fotos sin mandar
  const fotosDe = (id: string) => (cola?.fotos ?? []).filter((f) => f.item === id && f.momento === "entrega");
  const faltaFoto = conFotos && fotos?.obligatorias
    ? items.map((id) => ({ id, faltan: faltantes(fotosDe(id).filter((f) => f.estado === "lista").map((f) => f.angulo)) })).find((x) => x.faltan.length > 0)
    : undefined;
  const sinMandar = conFotos ? items.some((id) => fotosDe(id).some((f) => f.estado === "enviando" || f.estado === "esperando")) : false;
  // Un auto elegido sin patente ni chasis no se puede entregar: se carga acá o se destilda.
  const sinIdentificar = disponibles.find(
    (a) =>
      elegidos.has(a.item_id) &&
      !estaIdentificado(a) &&
      !normalizarIdentificacion(identificaciones[a.item_id]?.chasis) &&
      !normalizarIdentificacion(identificaciones[a.item_id]?.dominio),
  );
  const bloqueo = sinIdentificar
    ? bloqueoSinIdentificar(sinIdentificar.vehiculo)
    : faltaFoto
    ? `${textoFaltan(faltaFoto.faltan)} de ${disponibles.find((a) => a.item_id === faltaFoto.id)?.vehiculo ?? "un auto"}`
    : sinMandar
      ? "Esperá que se manden las fotos"
      : null;

  async function guardar() {
    const datos: DatosEntrega = { items, nombre, dni, observaciones, firma, identificaciones };
    const ids = limpiarIdentificaciones(identificaciones, items);
    const invalido = ids.ok ? validarEntrega(datos) : ids.error;
    if (invalido) {
      setError(invalido);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      if (conFotos) datos.ubicacion = await pedirUbicacion();
      const r = await registrar(datos);
      if (r.ok) {
        for (const id of datos.items) cola?.olvidar(id, "entrega");
        alTerminar(r, datos.items);
      }
      else setError(r.error);
    } catch {
      // Sin señal en la ruta: no se perdió nada, la firma y los datos siguen en pantalla.
      setError("No se pudo guardar: parece que no hay señal. Los datos y la firma siguen acá: probá de nuevo cuando tengas internet.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section aria-label={`Entrega a ${grupo.cliente}`} className="rounded-2xl bg-superficie p-4 shadow-sm">
      <h2 className="text-lg font-semibold break-words">{grupo.cliente}</h2>
      <p className="text-sm text-tinta-3">📍 {lugares.join(" · ")}</p>
      <ul className="mt-3 flex flex-col gap-2">
        {grupo.autos.map((a) => (
          <li key={a.item_id}>
            {a.entregado || !abierto ? (
              a.entregado ? (
              <p className="flex min-h-11 items-center gap-2 text-base text-exito-fuerte">
                ✅ {a.vehiculo ?? "Auto"} {a.dominio && <span className="text-sm text-tinta-3">({a.dominio})</span>}
                <span className="text-sm">{a.constancia ? `· constancia N° ${a.constancia}` : "· entregado"}</span>
              </p>
              ) : (
                <p className="flex min-h-toque items-center gap-2 text-base">
                  🚗 {a.vehiculo ?? "Auto"} {a.dominio && <span className="text-sm text-tinta-3">({a.dominio})</span>}
                </p>
              )
            ) : (
              <>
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
                  {a.vehiculo ?? "Auto"} {a.dominio && <span className="text-sm text-tinta-3">({a.dominio})</span>}
                  {a.contacto && <span className="block text-sm text-tinta-3">Contacto: {a.contacto}</span>}
                </span>
              </label>
              {elegidos.has(a.item_id) && (
                <div className="mt-1 mb-2 pl-9">
                  <CompletarIdentificacion
                    auto={a.vehiculo ?? "el auto"}
                    dominio={a.dominio}
                    chasis={a.chasis}
                    valor={identificaciones[a.item_id] ?? { dominio: "", chasis: "" }}
                    onCambiar={(v) => {
                      setIdentificaciones((m) => ({ ...m, [a.item_id]: v }));
                      setError(null);
                    }}
                  />
                </div>
              )}
              </>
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
        <div className="mt-4 flex flex-col gap-4 border-t border-borde pt-4">
          {conFotos &&
            disponibles
              .filter((a) => elegidos.has(a.item_id))
              .map((a) => (
                <div key={a.item_id} className="flex flex-col gap-2">
                  <p className="text-base font-semibold break-words">📸 Fotos de la entrega: {a.vehiculo ?? "Auto"}</p>
                  <FotosAuto item={a.item_id} momento="entrega" auto={a.vehiculo ?? "el auto"} obligatorias={Boolean(fotos?.obligatorias)} />
                </div>
              ))}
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
            <span className="text-sm text-tinta-3">
              El nombre, el DNI y la firma se usan solo como constancia de esta entrega y los guarda {empresa}. Podés pedirle acceso o corrección.
            </span>
            <Firma
              onCambio={(f) => {
                setFirma(f);
                setError(null);
              }}
            />
          </div>
          {conFotos && (
            <span className="text-sm text-tinta-3">
              Al guardar, el celular te pide la ubicación de este momento: {empresa} la guarda solo como constancia de la entrega. Si no das permiso, se guarda igual, sin ubicación.
            </span>
          )}
          <ErrorFormulario error={error} />
          {bloqueo && <p className="text-base font-medium text-tinta-2">{bloqueo}</p>}
          <Deslizar texto={`Guardar entrega (${items.length})`} onConfirmar={guardar} variante="exito" enviando={guardando} disabled={Boolean(bloqueo)} />
          <Boton onClick={cerrar} variante="texto" className="text-tinta-3">
            Cancelar
          </Boton>
        </div>
      )}
    </section>
  );
}
