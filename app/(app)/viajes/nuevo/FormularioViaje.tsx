"use client";

import { BarraAcciones, Boton, ErrorFormulario, estiloCampo } from "@/components/ui";
import { useActionState, useRef, useState } from "react";
import type { OpcionesViaje, Vehiculo } from "@/lib/datos-viajes";
import { formatearPlata, type Moneda } from "@/lib/formato";
import { celularNuevo, mismoWhatsApp } from "@/lib/cliente-nuevo";
import { type AutoBorrador, armarViaje, avisosDisponibilidad, avisosFechaPedida, clientesParecidos } from "@/lib/viajes";
import { CampoEntrega } from "@/components/CampoEntrega";
import { CampoPedido } from "@/components/CampoPedido";
import { CampoLugar } from "@/components/CampoLugar";
import { descartarPedido, rutaHacia } from "@/lib/asistente-pedidos";
import { buscarAutosCargados, crearViaje, type EstadoFormulario } from "../actions";
import { CampoPlata } from "@/components/CampoPlata";
import { CamposIdentificacion } from "@/components/CamposIdentificacion";
import {
  type AutoCargado,
  buscarAutoCargado,
  estaIdentificado,
  mensajeAutoCargado,
  nombreAuto,
  normalizarIdentificacion,
} from "@/lib/identificacion-auto";

/** completarDespues: «Lo completo después» (solo para cargar; no se guarda). */
export type AutoUI = AutoBorrador & { key: number; busqueda: string; modoNuevo: boolean; precioEditado: boolean; completarDespues: boolean };

/** Lo que va a armarViaje / armarCambios. ya_identificado sale del auto ya cargado (en el servidor, de la base). */
export function autoABorrador(a: AutoUI, vehiculos: readonly Vehiculo[]): AutoBorrador {
  const v = a.vehiculo_id ? vehiculos.find((x) => x.id === a.vehiculo_id) : undefined;
  return {
    cliente_id: a.cliente_id,
    cliente_nuevo: a.cliente_nuevo,
    vehiculo_id: a.vehiculo_id,
    marca: a.marca,
    modelo: a.modelo,
    precio: a.precio,
    entrega: a.entrega,
    fecha_deseada: a.fecha_deseada,
    flexibilidad: a.flexibilidad,
    dominio: a.dominio,
    chasis: a.chasis,
    identificar_despues: a.completarDespues,
    ya_identificado: v ? estaIdentificado({ dominio: v.dominio, chasis: v.vin }) : false,
  };
}

const estadoInicial: EstadoFormulario = { error: null };
const RUTAS_FRECUENTES = 4;
const sinSimbolo = (centavos: number, moneda: Moneda) => formatearPlata(centavos, moneda).replace(/^(US)?\$ /, "");
const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const campo = estiloCampo;
const chip = (activo: boolean) =>
  `min-h-12 rounded-xl border px-3 py-2 text-left text-base font-medium ${
    activo ? "border-primario bg-primario-suave text-primario-fuerte" : "border-borde-campo bg-superficie text-tinta"
  }`;

let siguienteClave = 1;
export const autoVacio = (precio: string): AutoUI => ({
  key: siguienteClave++,
  cliente_id: null,
  cliente_nuevo: null,
  vehiculo_id: null,
  marca: "",
  modelo: "",
  dominio: "",
  chasis: "",
  precio,
  busqueda: "",
  modoNuevo: false,
  precioEditado: false,
  completarDespues: false,
});

/** El origen más usado en las tarifas de la empresa ("Buenos Aires"): de ahí salen casi todos los viajes. */
function origenHabitual(tarifas: readonly { origen: string }[]): string {
  const cuenta = new Map<string, number>();
  for (const t of tarifas) cuenta.set(t.origen, (cuenta.get(t.origen) ?? 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

export function FormularioViaje({
  id,
  hoy,
  opciones,
  unidadInicial = null,
  fechaInicial = null,
  llegadaInicial = null,
  destinoInicial = null,
  pedidoId = null,
  lugaresUsados = [],
  conServicio = false,
}: {
  id: string;
  hoy: string;
  opciones: OpcionesViaje;
  /** Ciudades ya usadas en tarifas y viajes: se sugieren al escribir "Otra ruta". */
  lugaresUsados?: string[];
  /** Hay clave de OpenRouteService: también sugiere ciudades del mapa. */
  conServicio?: boolean;
  /** Desde el calendario: la unidad y el día ya elegidos. */
  unidadInicial?: string | null;
  fechaInicial?: string | null;
  /** Desde un pedido del asistente: la vuelta aproximada y el destino ("Salta"). */
  llegadaInicial?: string | null;
  destinoInicial?: string | null;
  /** Al guardar, el pedido del asistente deja de figurar como "Falta completar". */
  pedidoId?: string | null;
}) {
  const [estado, accion, enviando] = useActionState(crearViaje, estadoInicial);
  const { tarifas, unidades, choferes, clientes, vehiculos } = opciones;

  // Con destino (pedido del asistente): la ruta con tarifa que va ahí, o "Otra ruta" con el destino escrito.
  const [rutaInicial] = useState(() => (destinoInicial ? rutaHacia(tarifas, destinoInicial) : null));
  const [tarifaId, setTarifaId] = useState<string | null>(rutaInicial?.id ?? null);
  const [otraRuta, setOtraRuta] = useState(Boolean(destinoInicial && !rutaInicial));
  // Desde un pedido se muestra solo la ruta del pedido (con "Cambiar ruta" para ver las demás).
  const [soloPedido, setSoloPedido] = useState(Boolean(destinoInicial));
  const [origen, setOrigen] = useState(() => rutaInicial?.origen ?? (destinoInicial ? origenHabitual(tarifas) : ""));
  const [destino, setDestino] = useState(rutaInicial?.destino ?? destinoInicial ?? "");
  const [moneda, setMoneda] = useState<Moneda>(rutaInicial?.moneda ?? "ARS");
  const [fechaSalida, setFechaSalida] = useState(fechaInicial ?? hoy);
  const [fechaLlegada, setFechaLlegada] = useState(llegadaInicial && llegadaInicial >= (fechaInicial ?? hoy) ? llegadaInicial : "");
  const inicial = opciones.unidades.find((u) => u.id === unidadInicial) ?? null;
  const [unidadId, setUnidadId] = useState<string | null>(inicial?.id ?? null);
  const [choferId, setChoferId] = useState<string | null>(inicial?.chofer_habitual_id ?? null);
  const [notas, setNotas] = useState("");
  const [autos, setAutos] = useState<AutoUI[]>(() => [autoVacio(rutaInicial ? sinSimbolo(rutaInicial.precio_base_centavos, rutaInicial.moneda) : "")]);
  const [confirmarCero, setConfirmarCero] = useState(false);
  const [todasLasRutas, setTodasLasRutas] = useState(() => (rutaInicial ? tarifas.indexOf(rutaInicial) >= RUTAS_FRECUENTES : false));

  const tarifa = tarifas.find((t) => t.id === tarifaId) ?? null;
  const unidad = unidades.find((u) => u.id === unidadId) ?? null;
  const chofer = choferes.find((c) => c.id === choferId) ?? null;
  const precioTarifa = tarifa ? sinSimbolo(tarifa.precio_base_centavos, tarifa.moneda) : "";

  const borrador = {
    origen,
    destino,
    tarifa_id: tarifaId,
    moneda,
    fecha_salida: fechaSalida,
    fecha_llegada: fechaLlegada || null,
    unidad_id: unidadId,
    unidad_nombre: unidad?.nombre ?? "",
    capacidad: unidad?.capacidad_autos ?? null,
    chofer_id: choferId,
    notas,
    autos: autos.map((a) => autoABorrador(a, vehiculos)),
  };
  const armado = armarViaje(borrador);
  const avisos = unidadId
    ? avisosDisponibilidad(
        {
          unidad_id: unidadId,
          unidad_nombre: unidad?.nombre ?? "",
          chofer_id: choferId,
          chofer_nombre: chofer?.nombre ?? "",
          desde: fechaSalida,
          hasta: fechaLlegada || fechaSalida,
        },
        opciones.agenda,
        opciones.bloqueos,
      )
    : [];
  // Fuera de lo que pidió algún cliente: avisa, no bloquea.
  const avisosPedido = avisosFechaPedida(
    fechaSalida,
    autos.map((a, i) => ({
      cliente: clientes.find((c) => c.id === a.cliente_id)?.nombre ?? (a.cliente_nuevo?.nombre.trim() || `El cliente del auto ${i + 1}`),
      fecha_deseada: a.fecha_deseada,
      flexibilidad: a.flexibilidad,
    })),
  );
  const lleno = unidad !== null && autos.length >= unidad.capacidad_autos;
  const necesitaConfirmar = armado.ok && armado.autosEnCero > 0;
  const puedeGuardar = armado.ok && (!necesitaConfirmar || confirmarCero) && !enviando;

  function elegirTarifa(t: (typeof tarifas)[number]) {
    setTarifaId(t.id);
    setOtraRuta(false);
    setOrigen(t.origen);
    setDestino(t.destino);
    setMoneda(t.moneda);
    const precio = sinSimbolo(t.precio_base_centavos, t.moneda);
    setAutos((lista) => lista.map((a) => (a.precioEditado ? a : { ...a, precio })));
  }

  function elegirOtraRuta() {
    setTarifaId(null);
    setOtraRuta(true);
    setOrigen("");
    setDestino("");
    setAutos((lista) => lista.map((a) => (a.precioEditado ? a : { ...a, precio: "" })));
  }

  function elegirUnidad(nueva: string) {
    setUnidadId(nueva);
    setChoferId(unidades.find((u) => u.id === nueva)?.chofer_habitual_id ?? null);
  }

  const cambiarAuto = (key: number, cambios: Partial<AutoUI>) =>
    setAutos((lista) => lista.map((a) => (a.key === key ? { ...a, ...cambios } : a)));

  return (
    // Computadora: dos columnas (viaje a la izquierda, autos a la derecha) y "Guardar" siempre a la vista.
    <form action={accion} onSubmit={() => pedidoId && descartarPedido(pedidoId)} className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
      <input type="hidden" name="viaje" value={JSON.stringify({ id, confirmarCero, ...borrador })} />

      <div className="flex flex-col gap-6">
      {/* 1. Ruta */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-tinta-2">Ruta</h2>
          {soloPedido && (
            <button type="button" onClick={() => setSoloPedido(false)} className="min-h-11 px-1 text-base font-medium text-primario">
              Cambiar ruta
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2">
          {(soloPedido ? tarifas.filter((t) => t.id === tarifaId) : todasLasRutas ? tarifas : tarifas.slice(0, RUTAS_FRECUENTES)).map((t) => (
            <button key={t.id} type="button" onClick={() => elegirTarifa(t)} aria-pressed={tarifaId === t.id} className={chip(tarifaId === t.id)}>
              <span className="flex items-center justify-between gap-2">
                <span>
                  {t.origen} → {t.destino}
                </span>
                <span className="shrink-0 text-sm text-tinta-3 tabular-nums">{formatearPlata(t.precio_base_centavos, t.moneda)}</span>
              </span>
            </button>
          ))}
          {!soloPedido && !todasLasRutas && tarifas.length > RUTAS_FRECUENTES && (
            <button type="button" onClick={() => setTodasLasRutas(true)} className="min-h-12 text-left text-base font-medium text-primario">
              Ver todas las rutas ({tarifas.length})
            </button>
          )}
          {!soloPedido && (
            <button type="button" onClick={elegirOtraRuta} aria-pressed={otraRuta} className={chip(otraRuta)}>
              Otra ruta…
            </button>
          )}
        </div>
        {otraRuta && (
          <div className="grid grid-cols-2 gap-2">
            <CampoLugar etiqueta="Origen" mostrarEtiqueta={false} valor={origen} propios={lugaresUsados} conServicio={conServicio} clase={campo}
              onEscribir={setOrigen} onElegir={(t) => setOrigen(t)} />
            <CampoLugar etiqueta="Destino" mostrarEtiqueta={false} valor={destino} propios={lugaresUsados} conServicio={conServicio} clase={campo}
              onEscribir={setDestino} onElegir={(t) => setDestino(t)} />
            <p data-ayuda-lugar className="col-span-2 text-sm text-tinta-3">El cliente ve la ciudad en su link de seguimiento: no cargues direcciones acá.</p>
            <div className="col-span-2 flex gap-2" role="radiogroup" aria-label="Moneda">
              {(["ARS", "USD"] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={moneda === m} onClick={() => setMoneda(m)} className={`${chip(moneda === m)} flex-1 text-center`}>
                  {m === "ARS" ? "Pesos" : "Dólares"}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Fecha */}
      <label className="flex flex-col gap-2">
        <span className="text-base font-semibold text-tinta-2">Fecha de salida</span>
        <input type="date" value={fechaSalida} onChange={(e) => setFechaSalida(e.target.value)} className={`${campo} h-14 text-lg`} />
      </label>

      {/* 3. Unidad y chofer */}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-tinta-2">Unidad</h2>
        <div className="grid grid-cols-3 gap-2">
          {unidades.map((u) => (
            <button key={u.id} type="button" onClick={() => elegirUnidad(u.id)} aria-pressed={unidadId === u.id} className={`${chip(unidadId === u.id)} text-center`}>
              <span className="block">{u.nombre}</span>
              <span className="block text-xs font-normal text-tinta-3">
                {u.capacidad_autos} {u.capacidad_autos === 1 ? "auto" : "autos"}
              </span>
            </button>
          ))}
        </div>
        {unidad && (
          <label className="flex items-center gap-3">
            <span className="shrink-0 text-base text-tinta-2">Chofer</span>
            <select value={choferId ?? ""} onChange={(e) => setChoferId(e.target.value || null)} className={campo}>
              <option value="">Sin asignar</option>
              {choferes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                  {c.id === unidad.chofer_habitual_id ? " (habitual)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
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

      </div>

      {/* 4. Autos */}
      <section className="flex flex-col gap-3 lg:row-span-2">
        <h2 className="text-base font-semibold text-tinta-2">Autos</h2>
        {autos.map((a, i) => (
          <TarjetaAuto
            key={a.key}
            numero={i + 1}
            auto={a}
            otros={autos.filter((x) => x.key !== a.key)}
            clientes={clientes}
            vehiculos={vehiculos}
            moneda={moneda}
            onCambiar={(cambios) => cambiarAuto(a.key, cambios)}
            onQuitar={autos.length > 1 ? () => setAutos((lista) => lista.filter((x) => x.key !== a.key)) : null}
          />
        ))}
        <button
          type="button"
          disabled={lleno}
          onClick={() => setAutos((lista) => [...lista, autoVacio(precioTarifa)])}
          className="h-12 rounded-xl border-2 border-dashed border-borde-campo text-base font-medium text-primario disabled:text-tinta-3"
        >
          {lleno ? `${unidad?.nombre} está completo (${unidad?.capacidad_autos})` : "+ Agregar otro auto"}
        </button>
      </section>

      {/* 5. Más datos */}
      <details className="rounded-xl bg-superficie p-4 shadow-sm">
        <summary className="text-base font-medium text-tinta-2">Más datos (opcional)</summary>
        <div className="mt-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm text-tinta-3">Llegada estimada</span>
            <input type="date" value={fechaLlegada} min={fechaSalida} onChange={(e) => setFechaLlegada(e.target.value)} className={campo} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-tinta-3">Notas (direcciones, contactos, horarios)</span>
            <textarea value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={1000} rows={3} className="rounded-lg border border-borde-campo px-3 py-2 text-base" />
          </label>
        </div>
      </details>

      {/* 6. Resumen y guardar */}
      <div className="flex flex-col gap-3 lg:col-span-2">
        {necesitaConfirmar && (
          <label className="flex items-start gap-3 rounded-control bg-advertencia-suave p-4 text-base text-advertencia-fuerte">
            <input type="checkbox" checked={confirmarCero} onChange={(e) => setConfirmarCero(e.target.checked)} className="mt-1 h-5 w-5 accent-advertencia" />
            Confirmo que {armado.autosEnCero === 1 ? "hay un auto" : `hay ${armado.autosEnCero} autos`} a $ 0.
          </label>
        )}
        <ErrorFormulario error={estado.error} />
      </div>
      <div className="lg:col-span-2">
        <BarraAcciones
          fija
          resumen={
            armado.ok ? (
              <span className="font-semibold tabular-nums">
                {autos.length} {autos.length === 1 ? "auto" : "autos"} · {formatearPlata(armado.total, moneda)}
                {armado.sinIdentificar > 0 && (
                  <span className="text-advertencia-fuerte"> · {armado.sinIdentificar} sin patente ni chasis</span>
                )}
              </span>
            ) : (
              <span className="text-tinta-3">Falta: {armado.error}</span>
            )
          }
        >
          <Boton href="/viajes" variante="texto" className="text-tinta-3">
            Cancelar
          </Boton>
          <Boton type="submit" tamano="accion" disabled={!puedeGuardar} enviando={enviando}>
            Guardar viaje
          </Boton>
        </BarraAcciones>
      </div>
    </form>
  );
}

export function TarjetaAuto({
  numero,
  auto,
  otros,
  clientes,
  vehiculos,
  moneda,
  onCambiar,
  onQuitar,
}: {
  numero: number;
  auto: AutoUI;
  otros: AutoUI[];
  clientes: { id: string; nombre: string; whatsapp?: string | null }[];
  vehiculos: Vehiculo[];
  moneda: Moneda;
  onCambiar: (cambios: Partial<AutoUI>) => void;
  onQuitar: (() => void) | null;
}) {
  const cliente = clientes.find((c) => c.id === auto.cliente_id) ?? null;
  const autosDelCliente = vehiculos.filter((v) => v.cliente_id === auto.cliente_id);
  const sinCliente = !auto.cliente_id && !auto.modoNuevo;

  // Atajos: clientes ya elegidos en otros autos de este viaje (incluidos los nuevos).
  const atajos = new Map<string, Partial<AutoUI>>();
  for (const o of otros) {
    if (o.cliente_id) {
      const c = clientes.find((x) => x.id === o.cliente_id);
      if (c) atajos.set(c.nombre, { cliente_id: c.id, cliente_nuevo: null, modoNuevo: false });
    } else if (o.cliente_nuevo?.nombre.trim()) {
      atajos.set(`${o.cliente_nuevo.nombre.trim()} (nuevo)`, { cliente_id: null, cliente_nuevo: { ...o.cliente_nuevo }, modoNuevo: true });
    }
  }

  const resultados =
    auto.busqueda.trim() === ""
      ? []
      : clientes.filter((c) => normalizar(c.nombre).includes(normalizar(auto.busqueda.trim()))).slice(0, 6);
  const parecidos = auto.modoNuevo && auto.cliente_nuevo ? clientesParecidos(auto.cliente_nuevo.nombre, clientes).slice(0, 3) : [];
  // El mismo WhatsApp que otro cliente: casi siempre es la misma persona con otro nombre.
  const celular = auto.modoNuevo && auto.cliente_nuevo?.whatsapp.trim() ? celularNuevo(auto.cliente_nuevo.whatsapp) : null;
  const delMismoNumero = celular && !("error" in celular) ? mismoWhatsApp(celular.numero, clientes) : undefined;
  const avisoNumero = delMismoNumero && !parecidos.some((c) => c.id === delMismoNumero.id) ? delMismoNumero : undefined;

  const elegirCliente = (id: string) =>
    onCambiar({ cliente_id: id, cliente_nuevo: null, modoNuevo: false, busqueda: "", vehiculo_id: null, completarDespues: false });
  const despues = { marcado: auto.completarDespues, onCambiar: (completarDespues: boolean) => onCambiar({ completarDespues }) };

  // Auto ya cargado con la misma patente o chasis: se consulta al salir del campo. Lo encontrado
  // se compara siempre con lo escrito ahora (si se corrige la patente, el aviso desaparece).
  const [cargados, setCargados] = useState<AutoCargado[]>([]);
  const consulta = useRef(0);
  async function buscarCargado() {
    if (auto.vehiculo_id) return;
    const pedido = ++consulta.current;
    const encontrados = await buscarAutosCargados({ dominio: auto.dominio ?? "", chasis: auto.chasis ?? "" }).catch(() => []);
    if (pedido === consulta.current) setCargados(encontrados);
  }
  const vehiculo = vehiculos.find((v) => v.id === auto.vehiculo_id) ?? null;
  const cargado = auto.vehiculo_id ? null : buscarAutoCargado(cargados, { dominio: auto.dominio, chasis: auto.chasis }, auto.cliente_id ?? undefined);
  const delMismoCliente = cargado !== null && cargado.cliente_id === auto.cliente_id && autosDelCliente.some((v) => v.id === cargado.id);
  const porChasis = cargado !== null && !(cargado.dominio !== null && cargado.dominio === normalizarIdentificacion(auto.dominio));
  const usarAuto = (id: string) => {
    setCargados([]);
    onCambiar({ vehiculo_id: id, dominio: "", chasis: "", completarDespues: false });
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-superficie p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-base font-semibold">Auto {numero}</p>
        {onQuitar && (
          <button type="button" onClick={onQuitar} className="text-sm font-medium text-peligro">
            Quitar
          </button>
        )}
      </div>

      {/* Cliente */}
      {cliente ? (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-fondo px-3 py-2">
          <span className="text-base font-medium">{cliente.nombre}</span>
          <button type="button" onClick={() => onCambiar({ cliente_id: null, vehiculo_id: null })} className="text-sm font-medium text-primario">
            Cambiar
          </button>
        </div>
      ) : auto.modoNuevo ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-tinta-3">Cliente nuevo</p>
          <input
            aria-label={`Nombre del cliente nuevo (auto ${numero})`}
            placeholder="Nombre"
            value={auto.cliente_nuevo?.nombre ?? ""}
            onChange={(e) => onCambiar({ cliente_nuevo: { nombre: e.target.value, whatsapp: auto.cliente_nuevo?.whatsapp ?? "" } })}
            className={campo}
          />
          <input
            aria-label={`WhatsApp del cliente nuevo (auto ${numero})`}
            placeholder="WhatsApp (opcional)"
            inputMode="tel"
            value={auto.cliente_nuevo?.whatsapp ?? ""}
            onChange={(e) => onCambiar({ cliente_nuevo: { nombre: auto.cliente_nuevo?.nombre ?? "", whatsapp: e.target.value } })}
            className={campo}
          />
          {avisoNumero && (
            <button type="button" onClick={() => elegirCliente(avisoNumero.id)} className="min-h-toque rounded-lg bg-advertencia-suave px-3 py-2 text-left text-base text-advertencia-fuerte">
              Ese WhatsApp ya es de <strong>{avisoNumero.nombre}</strong>. Usar ese cliente
            </button>
          )}
          {parecidos.map((c) => (
            <button key={c.id} type="button" onClick={() => elegirCliente(c.id)} className="min-h-toque rounded-lg bg-advertencia-suave px-3 py-2 text-left text-base text-advertencia-fuerte">
              ¿Es <strong>{c.nombre}</strong>? Usar ese cliente
            </button>
          ))}
          <button type="button" onClick={() => onCambiar({ modoNuevo: false, cliente_nuevo: null })} className="self-start text-sm font-medium text-primario">
            Buscar un cliente existente
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {atajos.size > 0 && (
            <div className="flex flex-wrap gap-2">
              {[...atajos].map(([nombre, cambios]) => (
                <button key={nombre} type="button" onClick={() => onCambiar({ ...cambios, busqueda: "", vehiculo_id: null })} className="rounded-full bg-primario-suave px-3 py-2 text-sm font-medium text-primario-fuerte">
                  {nombre}
                </button>
              ))}
            </div>
          )}
          <input
            type="search"
            aria-label={`Cliente del auto ${numero}`}
            placeholder="Buscá el cliente"
            value={auto.busqueda}
            onChange={(e) => onCambiar({ busqueda: e.target.value })}
            className={campo}
          />
          {resultados.map((c) => (
            <button key={c.id} type="button" onClick={() => elegirCliente(c.id)} className="min-h-12 rounded-lg px-3 py-2 text-left text-base active:bg-fondo">
              {c.nombre}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onCambiar({ modoNuevo: true, cliente_nuevo: { nombre: auto.busqueda.trim(), whatsapp: "" }, busqueda: "" })}
            className="inline-flex min-h-toque items-center self-start rounded-full bg-fondo px-4 text-sm font-medium text-tinta"
          >
            + Cliente nuevo
          </button>
        </div>
      )}

      {/* Vehículo */}
      {!sinCliente && (
        <div className="flex flex-col gap-2">
          {autosDelCliente.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {autosDelCliente.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={auto.vehiculo_id === v.id}
                  onClick={() => onCambiar({ vehiculo_id: auto.vehiculo_id === v.id ? null : v.id, dominio: "", chasis: "", completarDespues: false })}
                  className={`rounded-full border px-3 py-2 text-sm font-medium ${auto.vehiculo_id === v.id ? "border-primario bg-primario-suave text-primario-fuerte" : "border-borde-campo text-tinta-2"}`}
                >
                  {nombreAuto(v)}
                </button>
              ))}
            </div>
          )}
          {vehiculo ? (
            // Auto ya cargado: lo que tiene se ve como texto; lo que le falta se puede completar.
            <CamposIdentificacion
              numero={numero}
              dominio={auto.dominio ?? ""}
              chasis={auto.chasis ?? ""}
              onCambiar={onCambiar}
              patenteFija={vehiculo.dominio}
              chasisFijo={vehiculo.vin}
              despues={despues}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <input aria-label={`Marca del auto ${numero}`} placeholder="Marca" value={auto.marca} onChange={(e) => onCambiar({ marca: e.target.value })} className={campo} />
                <input aria-label={`Modelo del auto ${numero}`} placeholder="Modelo" value={auto.modelo} onChange={(e) => onCambiar({ modelo: e.target.value })} className={campo} />
              </div>
              <CamposIdentificacion numero={numero} dominio={auto.dominio ?? ""} chasis={auto.chasis ?? ""} onCambiar={onCambiar} onSalir={buscarCargado} despues={despues} />
              {cargado && (
                <div role="status" className="flex flex-col gap-2 rounded-lg bg-advertencia-suave px-3 py-2 text-sm text-advertencia-fuerte">
                  <p>{mensajeAutoCargado(cargado, auto.cliente_id ?? undefined, porChasis)}</p>
                  {delMismoCliente && (
                    <button type="button" onClick={() => usarAuto(cargado.id)} className="inline-flex min-h-toque items-center self-start rounded-full bg-superficie px-4 text-sm font-semibold text-primario">
                      Usar ese auto
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Precio */}
      <label className="flex items-center justify-between gap-3">
        <span className="shrink-0 text-base text-tinta-2">Precio ({moneda === "ARS" ? "$" : "US$"})</span>
        <CampoPlata
          aria-label={`Precio del auto ${numero}`}
          placeholder="0"
          value={auto.precio}
          onCambiar={(precio) => onCambiar({ precio, precioEditado: true })}
          className={`${campo} max-w-40 text-right text-lg tabular-nums`}
        />
      </label>
      <CampoEntrega numero={numero} valor={auto.entrega ?? ""} onCambiar={(entrega) => onCambiar({ entrega })} />
      <CampoPedido numero={numero} fecha={auto.fecha_deseada ?? ""} flexibilidad={auto.flexibilidad ?? 0} onCambiar={onCambiar} />
    </div>
  );
}
