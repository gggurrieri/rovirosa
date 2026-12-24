import { misFunciones } from "@/lib/datos-funciones";
import { Tour } from "@/components/tour/Tour";
import { linkChoferUtil } from "@/lib/funciones";
import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChipEstado } from "@/components/ChipEstado";
import { MenuMas } from "@/components/MenuMas";
import { Aviso as AvisoUI, Boton } from "@/components/ui";
import { obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { obtenerHistorial } from "@/lib/datos-historial";
import { obtenerViaje } from "@/lib/datos-viajes";
import { codigoViaje, formatearFecha, formatearPlata, hoyEnArgentina } from "@/lib/formato";
import { formatearMomento, type LineaHistorial } from "@/lib/historial";
import { NOMBRE_ESTADO, textoPedido } from "@/lib/viajes";
import { linkGoogleCalendar } from "@/lib/ics";
import { urlBase } from "@/lib/url-base";
import { progresoEntrega, textoCancelado, totalCobrado } from "@/lib/entregas";
import { puedeCancelar } from "@/lib/viajes";
import { AccionesEstado } from "./AccionesEstado";
import { CancelarViaje, type PedidoQueSeCae } from "./CancelarViaje";
import { pedidosDeLugar } from "@/lib/datos-pedidos";
import { linkWhatsAppCliente } from "@/lib/envio-constancia";
import { mensajeSalidaCancelada, pedidosQueSeCancelan, textoLugares, textoSinAviso } from "@/lib/salidas";
import { Constancias } from "./Constancias";
import { EntregaAuto } from "./EntregaAuto";
import { FotosViaje } from "./FotosViaje";
import { veoGanancia } from "@/lib/datos-ganancia";
import { GananciaViaje } from "./GananciaViaje";
import { GastosViaje } from "./GastosViaje";
import { LugaresViaje } from "./LugaresViaje";
import { IdentificarAuto } from "./IdentificarAuto";
import { MandarSeguimiento } from "@/components/seguimiento/MandarSeguimiento";
import { obtenerDatosSeguimientoViaje } from "@/lib/datos-seguimiento";
import { clientesConSeguimiento } from "@/lib/seguimiento";
import { avisoQuedaronSinIdentificar, pendienteDeIdentificar, textoIdentificacion } from "@/lib/identificacion-auto";

export const metadata: Metadata = { title: "Viaje · TrakRoad" };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COBRO: Record<string, { texto: string; clases: string }> = {
  pendiente: { texto: "Pendiente", clases: "text-peligro" },
  parcial: { texto: "Parcial", clases: "text-advertencia" },
  pagado: { texto: "Pagado", clases: "text-exito" },
  cancelado: { texto: "Cancelado", clases: "text-tinta-3" },
};

export default async function DetalleViaje({ params, searchParams }: PageProps<"/viajes/[id]">) {
  await exigirApp();
  const { id } = await params;
  const { creado, estado: cambio, editado, entregado, entrega_deshecha, cancelar } = await searchParams;
  if (!ES_UUID.test(id)) notFound();
  const [viaje, { perfil }, funciones, veo] = await Promise.all([obtenerViaje(id), obtenerSesion(), misFunciones(), veoGanancia()]);
  if (!viaje) notFound();
  // El historial sale de la auditoría, que solo ve el dueño.
  const historial = perfil?.rol === "dueno" ? await obtenerHistorial(viaje) : null;
  // Patente y chasis: los carga o corrige quien puede editar (dueño y administración).
  const puedeEditar = puedeVerOperacion(perfil);

  const hoy = hoyEnArgentina();
  const progreso = progresoEntrega(viaje.autos);
  const conEntrega = viaje.estado === "en_viaje" || viaje.estado === "entregado";
  const linkGoogle = linkGoogleCalendar(
    {
      id: viaje.id, numero: viaje.numero, fecha_salida: viaje.fecha_salida, fecha_llegada: viaje.fecha_llegada_estimada,
      origen: viaje.origen, destino: viaje.destino, estado: viaje.estado, unidad: viaje.unidad, chofer: viaje.chofer,
      autos: viaje.autos.filter((a) => a.estado_cobro !== "cancelado").length,
    },
    `${await urlBase()}/viajes/${viaje.id}`,
  );
  // Al abrir «Cancelar viaje…»: los pedidos de lugar que se caen con el viaje, con su aviso listo
  const conPedidos = cancelar === "1" && puedeEditar && funciones.has("proximas_salidas") && puedeCancelar(viaje.estado);
  const leidos = conPedidos ? await pedidosDeLugar("todos", { viaje: viaje.id }) : [];
  const pedidosQueSeCaen: PedidoQueSeCae[] = pedidosQueSeCancelan(leidos ?? []).map((p) => {
    const wa = linkWhatsAppCliente(p.whatsapp, mensajeSalidaCancelada(p, hoy));
    return {
      id: p.id,
      cliente: p.cliente,
      detalle: p.estado === "aprobado" ? `reserva de ${textoLugares(p.lugares)}` : `pidió ${textoLugares(p.lugares)}`,
      avisar: wa.conDestinatario ? wa.href : null,
      sinAviso: textoSinAviso(p),
    };
  });
  const clientes = [...new Set(viaje.autos.filter((a) => a.estado_cobro !== "cancelado").map((a) => a.cliente_nombre))].join(" y ");
  // Sin patente ni chasis y todavía por entregar (los ya entregados sin datos no cuentan)
  const esPendiente = (a: (typeof viaje.autos)[number]) =>
    pendienteDeIdentificar({ dominio: a.dominio, chasis: a.chasis, cancelado: a.estado_cobro === "cancelado", fecha_entrega: a.fecha_entrega }, viaje.estado);
  const sinIdentificar = viaje.autos.filter(esPendiente);
  // Un renglón por cliente activo con algún auto de este viaje que sale en su seguimiento
  const datosSeguimiento = puedeEditar && viaje.estado !== "cancelado" ? await obtenerDatosSeguimientoViaje([...new Set(viaje.autos.map((a) => a.cliente_id))]) : null;
  const clientesSeguimiento = datosSeguimiento
    ? clientesConSeguimiento(
        viaje.autos.map((a) => ({ cliente_id: a.cliente_id, cliente_nombre: a.cliente_nombre, cancelado: a.estado_cobro === "cancelado", fecha_entrega: a.fecha_entrega })),
        viaje.estado,
        hoy,
        datosSeguimiento.dias,
        datosSeguimiento.activos,
      )
    : [];

  return (
    <div className="flex flex-col gap-5 lg:max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <Link href="/viajes" className="inline-flex min-h-toque items-center text-base font-medium text-primario">
          ← Viajes
        </Link>
        <Tour id="viaje" />
      </div>

      {creado && (
        <Aviso>
          Viaje {codigoViaje(viaje.numero)} guardado.{sinIdentificar.length > 0 && ` ${avisoQuedaronSinIdentificar(sinIdentificar.length)}`}
        </Aviso>
      )}
      {typeof editado === "string" && /^\d+$/.test(editado) && (
        <Aviso>
          Viaje {codigoViaje(viaje.numero)} actualizado ({editado} {editado === "1" ? "cambio" : "cambios"}).
        </Aviso>
      )}
      {entregado && <Aviso>Auto entregado ({progreso.texto}).</Aviso>}
      {entrega_deshecha && <Aviso>Entrega deshecha.</Aviso>}
      {typeof cambio === "string" && cambio in NOMBRE_ESTADO && (
        <Aviso>Estado actualizado: {NOMBRE_ESTADO[cambio as keyof typeof NOMBRE_ESTADO]}.</Aviso>
      )}

      <section className="rounded-2xl bg-superficie p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lg font-bold text-tinta">Viaje {codigoViaje(viaje.numero)}</p>
            {/* El número de antes de la numeración por empresa, para reconocer documentos viejos (solo acá, nunca en lo público) */}
            {viaje.numero_anterior !== null && viaje.numero_anterior !== viaje.numero && (
              <p className="text-sm text-tinta-3">Antes: #{viaje.numero_anterior}</p>
            )}
            <p className="text-sm text-tinta-3">
              {formatearFecha(viaje.fecha_salida)}
              {viaje.fecha_llegada_estimada && ` → ${formatearFecha(viaje.fecha_llegada_estimada)}`}
            </p>
          </div>
          <div className="-my-2 -mr-2 flex items-center gap-1" data-tour="estado">
            <ChipEstado estado={viaje.estado} />
            {puedeCancelar(viaje.estado) && (
              <MenuMas etiqueta={`Más opciones del viaje ${codigoViaje(viaje.numero)}`}>
                <Link
                  href={`/viajes/${viaje.id}?cancelar=1`}
                  replace
                  scroll={false}
                  className="flex min-h-toque items-center rounded-lg px-3 text-base font-medium text-peligro hover:bg-peligro-suave"
                >
                  Cancelar viaje…
                </Link>
              </MenuMas>
            )}
          </div>
        </div>
        <h1 className="mt-2 text-2xl font-bold break-words">
          {viaje.origen} → {viaje.destino}
        </h1>
        <p className="mt-1 text-base text-tinta-3">
          {viaje.unidad ?? "Sin unidad"} · {viaje.chofer ?? "sin chofer"}
        </p>
        {viaje.notas && <p className="mt-3 text-base wrap-anywhere whitespace-pre-line text-tinta-2">{viaje.notas}</p>}
        {viaje.estado === "cancelado" && (
          <p className="mt-3 text-base wrap-anywhere text-tinta-2">
            <span className="font-semibold text-tinta">Motivo:</span> {textoCancelado(viaje.cancelado_tipo, viaje.cancelado_motivo)}
            {viaje.cancelado_en && ` · el ${formatearMomento(viaje.cancelado_en).split(" ")[0]}`}
          </p>
        )}
      </section>

      {/* Se abre desde el ⋯ del encabezado: queda justo debajo, a la vista */}
      {cancelar === "1" && puedeCancelar(viaje.estado) && (
        <CancelarViaje viajeId={viaje.id} estado={viaje.estado} cobrado={totalCobrado(viaje.autos)} clientes={clientes} pedidos={pedidosQueSeCaen} pedidosSinLeer={leidos === null} />
      )}

      <AccionesEstado
        viajeId={viaje.id}
        estado={viaje.estado}
        salida={viaje.fecha_salida}
        hoy={hoy}
        entregaParcial={progreso.entregados > 0}
        pendientes={viaje.autos
          .filter((a) => a.estado_cobro !== "cancelado" && !a.fecha_entrega)
          .map((a) => ({ item_id: a.item_id, nombre: a.vehiculo ?? "auto", cliente: a.cliente_nombre, vehiculo_id: a.vehiculo_id, sinIdentificar: esPendiente(a) }))}
        conFirma={funciones.has("constancia")}
      />

      {puedeEditar && funciones.has("proximas_salidas") && viaje.estado !== "cancelado" && <LugaresViaje viajeId={viaje.id} estado={viaje.estado} hoy={hoy} />}

      {clientesSeguimiento.length > 0 && (
        <section aria-labelledby="seguimiento-clientes" className="flex flex-col gap-3">
          <h2 id="seguimiento-clientes" className="text-lg font-semibold">
            Seguimiento para los clientes
          </h2>
          <ul className="flex flex-col divide-y divide-borde-suave rounded-2xl bg-superficie px-4 shadow-sm">
            {clientesSeguimiento.map(([clienteId, nombre]) => (
              <li key={clienteId} className="flex flex-col gap-2 py-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
                <p className="min-w-0 text-base font-medium break-words">{nombre}</p>
                <div className="lg:shrink-0">
                  <MandarSeguimiento clienteId={clienteId} viajeId={viaje.id} nombre={nombre} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Constancias
        activa={funciones.has("constancia")}
        conLink={linkChoferUtil(funciones)}
        viajeId={viaje.id}
        estado={viaje.estado}
        empresa={perfil?.empresa ?? ""}
        remitente={perfil?.nombre ?? null}
        hayPendientes={viaje.autos.some((a) => a.estado_cobro !== "cancelado" && !a.fecha_entrega)}
        vehiculos={new Map(viaje.autos.map((a) => [a.item_id, a.vehiculo ?? "auto"]))}
      />

      <section className="flex flex-col gap-3" data-tour="autos">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="text-lg font-semibold">Autos ({viaje.autos.length})</h2>
            {sinIdentificar.length > 0 && (
              <a href={`#auto-${sinIdentificar[0].item_id}`} className="inline-flex min-h-toque items-center text-sm font-medium text-advertencia-fuerte">
                ⚠️ {sinIdentificar.length} sin patente ni chasis
              </a>
            )}
          </div>
          {conEntrega && <p className="text-sm font-medium text-tinta-3">{progreso.texto}</p>}
        </div>
        <ul className="flex flex-col gap-3">
          {viaje.autos.map((a) => {
            const cobro = a.vencido ? { texto: "Vencido", clases: "text-peligro font-semibold" } : COBRO[a.estado_cobro];
            const pendiente = esPendiente(a);
            return (
              <li key={a.item_id} id={`auto-${a.item_id}`} className="scroll-mt-20 rounded-2xl bg-superficie p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/clientes/${a.cliente_id}`} className="inline-flex min-h-toque items-center text-base font-semibold break-words text-tinta underline decoration-borde underline-offset-4">
                      {a.cliente_nombre}
                    </Link>
                    <p className="text-sm text-tinta-3">{a.vehiculo ?? "Auto sin datos"}</p>
                    {a.entrega && <p className="text-sm font-medium break-words text-tinta-2">📍 Se entrega en {a.entrega}</p>}
                    {a.fecha_deseada && <p className="text-sm text-tinta-2">Lo pidió para el {textoPedido(a.fecha_deseada, a.flexibilidad)}</p>}
                  </div>
                  <p className={`shrink-0 text-sm ${cobro?.clases ?? ""}`}>{cobro?.texto}</p>
                </div>
                {/* Patente y chasis a todo el ancho de la tarjeta: el formulario en línea entra cómodo a 375 px */}
                {pendiente && (!puedeEditar || !a.vehiculo_id) ? (
                  <div className="mt-1">
                    <AvisoUI tono="advertencia">
                      {puedeEditar ? "Falta patente o chasis. Este auto no tiene ficha: avisale a soporte." : "Falta patente o chasis. Pedile a la oficina que lo cargue."}
                    </AvisoUI>
                  </div>
                ) : (
                  a.vehiculo_id &&
                  (puedeEditar ? (
                    <IdentificarAuto viajeId={viaje.id} vehiculoId={a.vehiculo_id} nombre={a.vehiculo ?? "auto"} dominio={a.dominio} chasis={a.chasis} pendiente={pendiente} />
                  ) : (
                    textoIdentificacion(a.dominio, a.chasis) && <p className="text-sm font-medium break-all text-tinta-2">{textoIdentificacion(a.dominio, a.chasis)}</p>
                  ))
                )}
                <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <dt className="text-tinta-3">Precio</dt>
                    <dd className="font-medium tabular-nums">{formatearPlata(a.precio_centavos, a.moneda)}</dd>
                  </div>
                  <div>
                    <dt className="text-tinta-3">Cobrado</dt>
                    <dd className="font-medium tabular-nums">{formatearPlata(a.cobrado_centavos, a.moneda)}</dd>
                  </div>
                  <div>
                    <dt className="text-tinta-3">Saldo</dt>
                    <dd className="font-semibold tabular-nums">{formatearPlata(Math.max(a.saldo_centavos, 0), a.moneda)}</dd>
                  </div>
                </dl>
                {a.estado_cobro === "cancelado" && a.cobrado_centavos > 0 && (
                  <p className="mt-2 text-sm font-medium text-tinta-2">Seña retenida: {formatearPlata(a.cobrado_centavos, a.moneda)}</p>
                )}
                {a.estado_cobro !== "cancelado" &&
                  (conEntrega ? (
                    <EntregaAuto
                      viajeId={viaje.id}
                      itemId={a.item_id}
                      nombre={a.vehiculo ?? "auto"}
                      fechaEntrega={a.fecha_entrega}
                      salida={viaje.fecha_salida}
                      hoy={hoy}
                      puedeEntregar={false}
                      puedeDeshacer
                    />
                  ) : (
                    a.fecha_entrega && <p className="mt-2 text-sm text-tinta-3">Entregado el {formatearFecha(a.fecha_entrega)}</p>
                  ))}
                {a.saldo_centavos > 0 && a.estado_cobro !== "cancelado" && (
                  <Link href={`/cobros/nuevo?cliente=${a.cliente_id}`} className="mt-1 inline-flex min-h-toque items-center text-sm font-medium text-primario">
                    Registrar pago →
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {funciones.has("ganancia") && veo && <GananciaViaje viajeId={viaje.id} esDueno={perfil?.rol === "dueno"} />}

      {/* Las fotos ya sacadas se ven siempre, aunque la función esté apagada: son la prueba ante un reclamo. */}
      <FotosViaje viajeId={viaje.id} autos={viaje.autos.map((a) => ({ item_id: a.item_id, nombre: a.vehiculo ?? "Auto", cliente: a.cliente_nombre }))} />

      {funciones.has("gastos") && (
        <GastosViaje viajeId={viaje.id} estado={viaje.estado} salida={viaje.fecha_salida} hoy={hoy} esDueno={perfil?.rol === "dueno"} conCombustible={funciones.has("combustible")} />
      )}

      {/* Acciones de oficina, al final: lo frecuente (arriba) no queda tapado por lo ocasional */}
      <section aria-label="Más acciones del viaje" className="flex flex-col gap-2 lg:flex-row lg:flex-wrap">
        <Boton href={`/viajes/${viaje.id}/editar`} variante="secundario">
          ✏️ Editar viaje
        </Boton>
        {viaje.estado !== "cancelado" && (
          <Boton href={linkGoogle} externo variante="texto">
            📅 Agregar a Google Calendar
          </Boton>
        )}
      </section>

      {historial && <Historial lineas={historial} />}
    </div>
  );
}

function Historial({ lineas }: { lineas: LineaHistorial[] }) {
  return (
    <details className="rounded-2xl bg-superficie p-4 shadow-sm">
      <summary className="text-base font-semibold text-tinta-2">Historial de cambios ({lineas.length})</summary>
      {lineas.length === 0 ? (
        <p className="mt-3 text-base text-tinta-3">Todavía no hay cambios registrados.</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-3">
          {lineas.map((l) => (
            <li key={`${l.en}-${l.quien}`} className="border-l-2 border-borde pl-3">
              <p className="text-sm text-tinta-3">
                {formatearMomento(l.en)} · {l.quien}
              </p>
              <ul className="text-base">
                {l.cambios.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              {l.motivo && <p className="text-sm text-tinta-3">Motivo: {l.motivo}</p>}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-xl bg-exito-suave px-4 py-3 text-base font-medium text-exito-fuerte">
      ✅ {children}
    </p>
  );
}
