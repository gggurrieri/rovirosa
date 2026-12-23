"use client";

import { estiloCampo } from "@/components/ui";
import Link from "next/link";
import { useActionState, useState } from "react";
import type { OpcionesViaje } from "@/lib/datos-viajes";
import {
  armarCambios,
  borradorDesde,
  camposEditables,
  type CampoViaje,
  precioPideMotivo,
  puedeCambiarAutos,
  puedeCambiarPrecios,
  type ViajeOriginal,
} from "@/lib/edicion";
import { type Anticipo, textoAnticipo } from "@/lib/entregas";
import { formatearPlata } from "@/lib/formato";
import { CampoEntrega } from "@/components/CampoEntrega";
import { CampoPedido } from "@/components/CampoPedido";
import { CampoLugar } from "@/components/CampoLugar";
import { avisosDisponibilidad, avisosFechaPedida } from "@/lib/viajes";
import { editarViaje, type EstadoFormulario } from "../../actions";
import { type AutoUI, autoABorrador, autoVacio, TarjetaAuto } from "../../nuevo/FormularioViaje";
import { CampoPlata } from "@/components/CampoPlata";

const estadoInicial: EstadoFormulario = { error: null };

const campo = estiloCampo;
const chip = (activo: boolean) =>
  `min-h-12 rounded-xl border px-3 py-2 text-base font-medium disabled:opacity-60 ${
    activo ? "border-primario bg-primario-suave text-primario-fuerte" : "border-borde-campo bg-superficie text-tinta"
  }`;

const AYUDA: Partial<Record<ViajeOriginal["estado"], string>> = {
  en_retiro: "El viaje ya está en retiro: podés cambiar el chofer, las notas y los precios.",
  en_viaje: "El viaje ya salió: podés cambiar el chofer, las notas y los precios.",
  entregado: "El viaje ya se entregó: podés cambiar las notas y los precios. Un cambio de precio pide motivo.",
  cerrado: "El viaje está cerrado: podés cambiar las notas y los precios. Un cambio de precio pide motivo.",
  cancelado: "El viaje está cancelado: solo podés cambiar las notas.",
};

export function FormularioEdicion({
  viajeId,
  numero,
  version,
  original,
  opciones,
  lugaresUsados = [],
  conServicio = false,
  precargar = null,
}: {
  viajeId: string;
  numero: number;
  version: string;
  original: ViajeOriginal;
  opciones: Omit<OpcionesViaje, "tarifas">;
  lugaresUsados?: string[];
  conServicio?: boolean;
  /** «Cargar autos» de una reserva (próximas salidas): N renglones nuevos con el cliente ya elegido. */
  precargar?: { cliente_id: string; autos: number } | null;
}) {
  const [estado, accion, enviando] = useActionState(editarViaje, estadoInicial);
  const { unidades, choferes, clientes, vehiculos } = opciones;
  const inicial = borradorDesde(original);
  const editables = camposEditables(original.estado);
  const puede = (c: CampoViaje) => editables.includes(c);
  const moneda = original.autos[0]?.moneda ?? "ARS";

  const [origen, setOrigen] = useState(inicial.origen);
  const [destino, setDestino] = useState(inicial.destino);
  const [fechaSalida, setFechaSalida] = useState(inicial.fecha_salida);
  const [fechaLlegada, setFechaLlegada] = useState(inicial.fecha_llegada);
  const [unidadId, setUnidadId] = useState(inicial.unidad_id);
  const [choferId, setChoferId] = useState(inicial.chofer_id);
  const [notas, setNotas] = useState(inicial.notas);
  const [precios, setPrecios] = useState(inicial.precios);
  const [entregas, setEntregas] = useState(inicial.entregas ?? {});
  const [pedidos, setPedidos] = useState(inicial.pedidos ?? {});
  const [quitar, setQuitar] = useState<string[]>([]);
  const [anticipos, setAnticipos] = useState<Record<string, Anticipo>>({});
  const [agregar, setAgregar] = useState<AutoUI[]>(() =>
    precargar && puedeCambiarAutos(original.estado)
      ? Array.from({ length: precargar.autos }, () => ({ ...autoVacio(""), cliente_id: precargar.cliente_id }))
      : [],
  );
  const [motivo, setMotivo] = useState("");
  const [confirmarCero, setConfirmarCero] = useState(false);

  const unidad = unidades.find((u) => u.id === unidadId) ?? null;
  const chofer = choferes.find((c) => c.id === choferId) ?? null;
  const borrador = {
    origen,
    destino,
    fecha_salida: fechaSalida,
    fecha_llegada: fechaLlegada,
    unidad_id: unidadId,
    chofer_id: choferId,
    notas,
    precios,
    entregas,
    pedidos,
    quitar,
    anticipos,
    agregar: agregar.map((a) => autoABorrador(a, vehiculos)),
    motivo,
  };
  const armado = armarCambios(original, {
    ...borrador,
    capacidad: unidad?.capacidad_autos ?? null,
    unidad_nombre: unidad?.nombre ?? "",
  });
  // Se mira el texto tipeado, no el resultado de armarCambios: si falta el motivo,
  // armarCambios da error y el campo para escribirlo tiene que aparecer igual.
  const cambioPrecio = Object.entries(precios).some(([id, texto]) => texto.trim() !== inicial.precios[id]);
  const quitaConPagos = original.autos.some((a) => quitar.includes(a.item_id) && a.cobrado_centavos > 0);
  const pideMotivo = (precioPideMotivo(original.estado) && cambioPrecio) || quitaConPagos;
  const cambiaAgenda = fechaSalida !== inicial.fecha_salida || fechaLlegada !== inicial.fecha_llegada || unidadId !== inicial.unidad_id || choferId !== inicial.chofer_id;
  const avisos =
    unidadId && cambiaAgenda
      ? avisosDisponibilidad(
          {
            unidad_id: unidadId,
            unidad_nombre: unidad?.nombre ?? "",
            chofer_id: choferId,
            chofer_nombre: chofer?.nombre ?? "",
            desde: fechaSalida,
            hasta: fechaLlegada || fechaSalida,
          },
          opciones.agenda.filter((v) => v.numero !== numero),
          opciones.bloqueos,
        )
      : [];
  // Fuera de lo que pidió algún cliente: avisa, no bloquea (los autos que se quitan no cuentan).
  const avisosPedido = !puede("fecha_salida") ? [] : avisosFechaPedida(fechaSalida, [
    ...original.autos
      .filter((a) => !quitar.includes(a.item_id))
      .map((a) => ({ cliente: a.nombre, fecha_deseada: pedidos[a.item_id]?.fecha_deseada, flexibilidad: pedidos[a.item_id]?.flexibilidad })),
    ...agregar.map((a, i) => ({
      cliente: clientes.find((c) => c.id === a.cliente_id)?.nombre ?? (a.cliente_nuevo?.nombre.trim() || `El cliente del auto ${original.autos.length + i + 1}`),
      fecha_deseada: a.fecha_deseada,
      flexibilidad: a.flexibilidad,
    })),
  ]);
  const activos = original.autos.length - quitar.length + agregar.length;
  const lleno = unidad !== null && activos >= unidad.capacidad_autos;
  const necesitaConfirmar = armado.ok && armado.autosEnCero > 0;
  const cantidad = armado.ok ? armado.cantidad : 0;
  const puedeGuardar = armado.ok && cantidad > 0 && (!necesitaConfirmar || confirmarCero) && !enviando;

  const cambiarAuto = (key: number, cambios: Partial<AutoUI>) =>
    setAgregar((lista) => lista.map((a) => (a.key === key ? { ...a, ...cambios } : a)));

  return (
    <form action={accion} className="flex flex-col gap-6">
      <input type="hidden" name="edicion" value={JSON.stringify({ viaje_id: viajeId, version, confirmarCero, ...borrador })} />

      {AYUDA[original.estado] && (
        <p className="rounded-xl bg-primario-suave px-4 py-3 text-base text-primario-fuerte">{AYUDA[original.estado]}</p>
      )}

      {/* Ruta y fechas */}
      <section className="grid grid-cols-2 gap-3">
        <CampoLugar nombre="origen" etiqueta="Origen" valor={origen} deshabilitado={!puede("origen")} propios={lugaresUsados} conServicio={conServicio}
          clase={campo} onEscribir={setOrigen} onElegir={(t) => setOrigen(t)} />
        <CampoLugar nombre="destino" etiqueta="Destino" valor={destino} deshabilitado={!puede("destino")} propios={lugaresUsados} conServicio={conServicio}
          clase={campo} onEscribir={setDestino} onElegir={(t) => setDestino(t)} />
        <p data-ayuda-lugar className="col-span-2 -mt-1 text-sm text-tinta-3">El cliente ve la ciudad en su link de seguimiento: no cargues direcciones acá.</p>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-tinta-3">Salida</span>
          <input name="fecha_salida" type="date" value={fechaSalida} disabled={!puede("fecha_salida")} onChange={(e) => setFechaSalida(e.target.value)} className={campo} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-tinta-3">Llegada estimada</span>
          <input name="fecha_llegada" type="date" value={fechaLlegada} min={fechaSalida} disabled={!puede("fecha_llegada")} onChange={(e) => setFechaLlegada(e.target.value)} className={campo} />
        </label>
      </section>

      {/* Unidad y chofer */}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-tinta-2">Unidad</h2>
        <div className="grid grid-cols-3 gap-2">
          {unidades.map((u) => (
            <button
              key={u.id}
              type="button"
              disabled={!puede("unidad_id")}
              onClick={() => setUnidadId(u.id)}
              aria-pressed={unidadId === u.id}
              className={`${chip(unidadId === u.id)} text-center`}
            >
              {u.nombre}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-3">
          <span className="shrink-0 text-base text-tinta-2">Chofer</span>
          <select name="chofer" value={choferId ?? ""} disabled={!puede("chofer_id")} onChange={(e) => setChoferId(e.target.value || null)} className={campo}>
            <option value="">Sin asignar</option>
            {choferes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        {avisos.map((aviso) => (
          <p key={aviso} role="status" className="rounded-xl bg-advertencia-suave px-4 py-3 text-base text-advertencia-fuerte">
            ⚠️ {aviso} Podés guardar igual.
          </p>
        ))}
        {avisosPedido.map((aviso) => (
          <p key={aviso} role="status" className="rounded-xl bg-advertencia-suave px-4 py-3 text-base text-advertencia-fuerte">
            ⚠️ {aviso} Podés guardar igual.
          </p>
        ))}
      </section>

      {/* Autos */}
      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-tinta-2">Autos</h2>
        {original.autos.map((a) => {
          const seQuita = quitar.includes(a.item_id);
          return (
            <div key={a.item_id} className={`flex flex-col gap-3 rounded-2xl bg-superficie p-4 shadow-sm ${seQuita ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-semibold break-words">{a.nombre}</p>
                  {a.cobrado_centavos > 0 && (
                    <p className="text-sm text-tinta-3">Cobrado {formatearPlata(a.cobrado_centavos, a.moneda)}</p>
                  )}
                </div>
                {puedeCambiarAutos(original.estado) &&
                  (seQuita ? (
                    <button type="button" onClick={() => setQuitar((l) => l.filter((x) => x !== a.item_id))} className="shrink-0 text-sm font-medium text-primario">
                      Deshacer
                    </button>
                  ) : (
                    <button type="button" onClick={() => setQuitar((l) => [...l, a.item_id])} className="shrink-0 text-sm font-medium text-peligro">
                      Quitar
                    </button>
                  ))}
              </div>
              {seQuita ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium text-peligro">Se quita al guardar.</p>
                  {a.cobrado_centavos > 0 && (
                    <fieldset className="flex flex-col gap-2">
                      <legend className="mb-1 text-sm font-medium text-tinta-2">Ya se cobró {formatearPlata(a.cobrado_centavos, a.moneda)}. ¿Qué pasa con esa plata?</legend>
                      {(["sena", "a_favor"] as const).map((opcion) => (
                        <label key={opcion} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-borde-campo px-3 py-2 has-[:checked]:border-primario has-[:checked]:bg-primario-suave">
                          <input
                            type="radio"
                            name={`anticipo-${a.item_id}`}
                            checked={anticipos[a.item_id] === opcion}
                            onChange={() => setAnticipos((x) => ({ ...x, [a.item_id]: opcion }))}
                            className="mt-1 h-5 w-5 accent-primario"
                          />
                          <span className="flex flex-col">
                            <span className="text-base font-medium">{opcion === "sena" ? "Queda como seña" : "Queda a favor del cliente"}</span>
                            <span className="text-sm text-tinta-3">
                              {textoAnticipo(opcion, { [a.moneda]: a.cobrado_centavos }, a.nombre.replace(/^.*\((.*)\)$/, "$1"))}
                            </span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                </div>
              ) : (
                <label className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-base text-tinta-2">Precio ({a.moneda === "ARS" ? "$" : "US$"})</span>
                  <CampoPlata
                    aria-label={`Precio del ${a.nombre}`}
                    value={precios[a.item_id] ?? ""}
                    disabled={!puedeCambiarPrecios(original.estado)}
                    onCambiar={(texto) => setPrecios((p) => ({ ...p, [a.item_id]: texto }))}
                    className={`${campo} max-w-40 text-right text-lg tabular-nums`}
                  />
                </label>
              )}
              {!quitar.includes(a.item_id) && (
                <>
                  <CampoEntrega numero={a.nombre} valor={entregas[a.item_id] ?? ""} onCambiar={(t) => setEntregas((x) => ({ ...x, [a.item_id]: t }))} />
                  {original.estado !== "cancelado" && (
                    <CampoPedido
                      numero={a.nombre}
                      fecha={pedidos[a.item_id]?.fecha_deseada ?? ""}
                      flexibilidad={pedidos[a.item_id]?.flexibilidad ?? 0}
                      onCambiar={(p) => setPedidos((x) => ({ ...x, [a.item_id]: p }))}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
        {agregar.map((a, i) => (
          <TarjetaAuto
            key={a.key}
            numero={original.autos.length + i + 1}
            auto={a}
            otros={agregar.filter((x) => x.key !== a.key)}
            clientes={clientes}
            vehiculos={vehiculos}
            moneda={moneda}
            onCambiar={(cambios) => cambiarAuto(a.key, cambios)}
            onQuitar={() => setAgregar((lista) => lista.filter((x) => x.key !== a.key))}
          />
        ))}
        {puedeCambiarAutos(original.estado) && (
          <button
            type="button"
            disabled={lleno}
            onClick={() => setAgregar((lista) => [...lista, autoVacio("")])}
            className="h-12 rounded-xl border-2 border-dashed border-borde-campo text-base font-medium text-primario disabled:text-tinta-3"
          >
            {lleno ? `${unidad?.nombre} está completo (${unidad?.capacidad_autos})` : "+ Agregar otro auto"}
          </button>
        )}
      </section>

      <label className="flex flex-col gap-1">
        <span className="text-sm text-tinta-3">Notas (direcciones, contactos, horarios)</span>
        <textarea name="notas" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={1000} rows={3} className="rounded-lg border border-borde-campo px-3 py-2 text-base" />
      </label>

      {(cambioPrecio || quitaConPagos || motivo !== "") && (
        <label className="flex flex-col gap-1">
          <span className="text-sm text-tinta-3">
            Motivo del cambio {pideMotivo ? "(obligatorio)" : "(opcional)"}
          </span>
          <input name="motivo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: se sumó un peaje" className={campo} />
        </label>
      )}

      {!armado.ok && <p className="text-base text-tinta-3">Revisá: {armado.error}</p>}
      {necesitaConfirmar && (
        <label className="flex items-start gap-3 rounded-xl bg-advertencia-suave p-4 text-base text-advertencia-fuerte">
          <input type="checkbox" checked={confirmarCero} onChange={(e) => setConfirmarCero(e.target.checked)} className="mt-1 h-5 w-5 accent-advertencia" />
          Confirmo que {armado.autosEnCero === 1 ? "hay un auto" : `hay ${armado.autosEnCero} autos`} a $ 0.
        </label>
      )}
      {estado.error && (
        <p role="alert" className="rounded-xl bg-peligro-suave px-4 py-3 text-base text-peligro-fuerte">
          {estado.error}
        </p>
      )}
      <div className="flex flex-col gap-3">
        <button
          type="submit"
          disabled={!puedeGuardar}
          className="h-14 rounded-xl bg-primario text-lg font-semibold text-white active:bg-primario-fuerte disabled:bg-borde disabled:text-tinta-3"
        >
          {enviando ? "Guardando…" : cantidad === 0 ? "Sin cambios" : `Guardar ${cantidad} ${cantidad === 1 ? "cambio" : "cambios"}`}
        </button>
        <Link href={`/viajes/${viajeId}`} className="text-center text-base font-medium text-tinta-3">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
