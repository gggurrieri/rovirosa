import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { avisarAprobado } from "@/app/(app)/pedidos/actions";
import { BotonEnviar } from "@/components/pedidos/BotonEnviar";
import { AccionesReserva, ResolverPedido } from "@/components/pedidos/ResolverPedido";
import { Aviso, Chip, claseBoton, EncabezadoPagina, Tarjeta } from "@/components/ui";
import { obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { exigirFuncion } from "@/lib/datos-funciones";
import { pedidoDeLugar } from "@/lib/datos-pedidos";
import { normalizarWhatsApp } from "@/lib/recordatorio";
import { hoyEnArgentina } from "@/lib/formato";
import { exigirApp } from "@/lib/guardia";
import {
  chipEstadoOficina,
  diaLargo,
  entra,
  ERROR_PEDIDOS,
  linkCargarAutos,
  NO_CARGAR_EN_RETIRO,
  puedeCargarAutos,
  SIN_WHATSAPP_CLIENTE,
  textoAprobado,
  textoAutos,
  textoNoEntra,
  textoPidio,
  textoRetiroEntrega,
  textoSalidaOficina,
  textoSiApruebas,
  textoYaResuelto,
} from "@/lib/salidas";

export const metadata: Metadata = { title: "Pedido de lugar · TrakRoad" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Un pedido de lugar (desde el push, Inicio, el viaje o /pedidos). Aprobar reserva los lugares en el
 * viaje (sin autos ni precio); después, «Avisarle» por WhatsApp y el administrativo carga los autos.
 */
export default async function PedidoLugar({ params, searchParams }: PageProps<"/pedidos/[id]">) {
  await exigirApp();
  await exigirFuncion("proximas_salidas");
  const { perfil } = await obtenerSesion();
  if (!puedeVerOperacion(perfil)) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const p = await pedidoDeLugar(id);
  if (p === null) notFound();
  const hoy = hoyEnArgentina();

  if (p === "error") {
    return (
      <div className="flex flex-col gap-5">
        <EncabezadoPagina volver={{ href: "/pedidos", texto: "Pedidos" }} titulo="Pedido de lugar" />
        <Aviso tono="error">{ERROR_PEDIDOS}</Aviso>
      </div>
    );
  }

  const chip = chipEstadoOficina(p);
  const conWhatsApp = Boolean(p.whatsapp && normalizarWhatsApp(p.whatsapp));
  const pendiente = p.estado === "pendiente";
  const reservado = p.estado === "aprobado" || p.estado === "cargado";
  const puedeAprobar = pendiente && p.cliente_activo && entra(p);
  // Tocó «Aprobar» en una fila y la base dijo que no: si ya no está pendiente y lo resolvió alguien
  // (no un doble toque propio), se dice quién y a qué hora en vez de «Reservaste…».
  const yaResuelto = sp.fallo === "1" && !pendiente && p.resuelto_en !== null && p.resuelto_por !== perfil?.nombre;

  return (
    <div className="flex flex-col gap-5">
      <EncabezadoPagina volver={{ href: "/pedidos", texto: "Pedidos" }} titulo="Pedido de lugar" acciones={<Chip tono={chip.tono}>{chip.texto}</Chip>} />
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-8">
        <div className="flex flex-col gap-4">
          <Tarjeta aria-label="Pedido">
            <p className="text-lg font-semibold break-words">
              <Link href={`/clientes/${p.cliente_id}`} className="text-tinta underline-offset-4 active:underline">
                {p.cliente}
              </Link>
              <span className="font-normal text-tinta-2"> · {textoAutos(p.lugares)}</span>
            </p>
            {!p.cliente_activo && (
              <p className="mt-1">
                <Chip tono="neutro">Cliente desactivado</Chip>
              </p>
            )}
            <p className="mt-2 text-base break-words">{textoRetiroEntrega(p.retiro, p.entrega)}</p>
            {p.detalle && <p className="mt-2 text-base break-words text-tinta-2">«{p.detalle}»</p>}
            <p className="mt-2 text-sm text-tinta-3">{textoPidio(p.creado_en, hoy)}</p>
          </Tarjeta>
          <Tarjeta aria-label="Salida">
            <h2 className="text-base font-semibold text-tinta-2">Salida</h2>
            <p className="mt-1 text-base break-words">
              <Link href={`/viajes/${p.viaje_id}`} className="font-medium text-primario">
                {textoSalidaOficina(p, hoy)}
              </Link>
            </p>
            {p.salida !== p.salida_pedida && (
              <p className="mt-1 text-sm font-medium text-advertencia-fuerte">Lo pidió para el {diaLargo(p.salida_pedida, hoy)}: la salida cambió de fecha.</p>
            )}
            {p.capacidad !== null && (
              <p className="mt-1 text-sm text-tinta-3">
                {p.ocupados} {p.ocupados === 1 ? "ocupado" : "ocupados"} · {p.reservados} {p.reservados === 1 ? "reservado" : "reservados"} · quedan {p.libres ?? 0} de{" "}
                {p.capacidad}
              </p>
            )}
            {pendiente && p.libres !== null && (entra(p) ? <p className="mt-1 text-sm font-medium text-tinta-2">{textoSiApruebas(p.libres, p.lugares)}</p> : null)}
          </Tarjeta>
        </div>

        <div className="flex flex-col gap-3">
          {sp.fallo === "1" && pendiente && <Aviso tono="error">No se pudo aprobar. Mirá el detalle y probá de nuevo.</Aviso>}
          {pendiente && !entra(p) && p.cliente_activo && (
            <Aviso tono="advertencia">{p.libres === null ? "Asigná una unidad al viaje para aprobar." : textoNoEntra(p.libres, p.lugares)}</Aviso>
          )}
          {pendiente && (
            <ResolverPedido
              pedidoId={p.id}
              clienteId={p.cliente_id}
              lugares={p.lugares}
              puedeAprobar={puedeAprobar}
              conWhatsApp={conWhatsApp}
              hoy={hoy}
              abrirNoPuedo={sp.no === "1" || (!puedeAprobar && p.cliente_activo)}
              cambioFecha={sp.confirmar === "1" && p.salida !== p.salida_pedida ? p.salida : null}
            />
          )}

          {reservado && (
            <>
              {yaResuelto ? (
                <Aviso tono="info">{textoYaResuelto(p.resuelto_por, p.resuelto_en)}</Aviso>
              ) : (
                <Aviso tono="exito">
                  {p.faltan > 0 && p.estado === "aprobado" ? textoAprobado(p.lugares, p.viaje_numero, p.faltan) : "Los autos de este pedido ya están cargados en el viaje."}
                </Aviso>
              )}
              {conWhatsApp ? (
                <form action={avisarAprobado}>
                  <input type="hidden" name="pedido_id" value={p.id} />
                  <BotonEnviar
                    texto={
                      <>
                        <span aria-hidden="true">📲</span>&nbsp;Avisarle a {p.cliente}
                      </>
                    }
                    enviando="Abriendo WhatsApp…"
                    className={`${claseBoton({ variante: "exito", tamano: "accion", ancho: true })} break-words`}
                  />
                </form>
              ) : (
                <p className="text-sm text-tinta-3">
                  {SIN_WHATSAPP_CLIENTE}{" "}
                  <Link href={`/clientes/${p.cliente_id}#contacto`} className="font-medium text-primario">
                    Cargar WhatsApp
                  </Link>
                </p>
              )}
              {p.faltan > 0 && p.estado === "aprobado" && (
                <>
                  {puedeCargarAutos(p.viaje_estado) ? (
                    <Link
                      href={linkCargarAutos(p.viaje_id, p.cliente_id, p.faltan)}
                      className={claseBoton({
                        variante: "principal",
                        ancho: true,
                      })}
                    >
                      Cargar autos
                    </Link>
                  ) : (
                    <Aviso tono="advertencia">{NO_CARGAR_EN_RETIRO}</Aviso>
                  )}
                  <AccionesReserva pedidoId={p.id} />
                </>
              )}
            </>
          )}

          {yaResuelto && !reservado && <Aviso tono="info">{textoYaResuelto(p.resuelto_por, p.resuelto_en)}</Aviso>}
          {!pendiente && !reservado && (
            <Tarjeta>
              <p className="text-base text-tinta-2">
                {p.estado === "vencido"
                  ? "La salida ya pasó o el viaje ya salió sin respuesta."
                  : p.estado === "salio_sin_cargar"
                    ? "Salió sin cargar: el viaje salió y los autos de esta reserva no se cargaron. Ya no ocupa lugar."
                    : p.estado === "salida_cancelada"
                      ? "Se canceló el viaje: el pedido quedó sin efecto."
                      : `${p.estado === "rechazado" ? "Rechazado" : "Reserva liberada"}${p.resuelto_por ? ` por ${p.resuelto_por}` : ""}${p.motivo ? `: ${p.motivo}` : "."}`}
              </p>
            </Tarjeta>
          )}
        </div>
      </div>
    </div>
  );
}
