import Link from "next/link";
import { aprobarDesdeFila } from "@/app/(app)/pedidos/actions";
import { Chip } from "@/components/ui";
import { codigoViaje } from "@/lib/formato";
import { localidadPublica } from "@/lib/seguimiento";
import {
  chipEstadoOficina,
  ciudadDestino,
  diaCorto,
  entra,
  linkCargarAutos,
  NO_CARGAR_EN_RETIRO,
  type PedidoOficina,
  puedeCargarAutos,
  recorridoSalida,
  textoAutos,
  textoLugares,
} from "@/lib/salidas";
import { BotonEnviar } from "./BotonEnviar";

export const CLASE_APROBAR = "flex min-h-toque items-center rounded-control bg-primario px-4 text-base font-semibold text-sobre-color active:bg-primario-fuerte";
const CLASE_LINK = "flex min-h-toque items-center px-2 text-base font-medium text-primario";

const recorrido = (p: PedidoOficina) => recorridoSalida(localidadPublica(p.origen), ciudadDestino(p.destino) || null);

/**
 * Un pedido de lugar en una fila (Inicio, detalle del viaje y /pedidos). Pendiente: «Aprobar» y «No
 * puedo» (o «No entra» si ya no hay lugar). Para cargar: «Cargar autos». Resuelto: su estado. Sin plata.
 */
export function FilaPedidoLugar({ p, hoy, modo }: { p: PedidoOficina; hoy: string; modo: "pendiente" | "cargar" | "resuelto" }) {
  const quedan = p.libres === null ? "sin unidad asignada" : p.libres === 1 ? "queda 1 lugar" : `quedan ${p.libres} lugares`;
  const detalle =
    modo === "cargar"
      ? `${textoLugares(p.faltan || p.lugares)} en ${p.viaje_numero !== null ? codigoViaje(p.viaje_numero) : "el viaje"} · ${diaCorto(p.salida, hoy)}`
      : `${textoAutos(p.lugares)} · ${diaCorto(p.salida, hoy)} · ${recorrido(p)}`;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3" data-pedido={p.id}>
      <Link href={`/pedidos/${p.id}`} className="min-w-0 flex-1 basis-48">
        <p className="text-base font-semibold break-words">{p.cliente}</p>
        <p className="text-sm break-words text-tinta-2">{detalle}</p>
        {modo === "pendiente" && (
          <p className="text-sm break-words text-tinta-3">
            Retira en {p.retiro} · {quedan}
          </p>
        )}
        {modo === "cargar" && <p className="text-sm break-words text-tinta-3">Retira en {p.retiro}</p>}
        {modo === "cargar" && !puedeCargarAutos(p.viaje_estado) && <p className="text-sm font-medium break-words text-advertencia-fuerte">{NO_CARGAR_EN_RETIRO}</p>}
      </Link>
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        {modo === "pendiente" && <AccionesPendiente p={p} />}
        {modo === "cargar" && puedeCargarAutos(p.viaje_estado) && (
          <Link href={linkCargarAutos(p.viaje_id, p.cliente_id, p.faltan || p.lugares)} className={CLASE_APROBAR}>
            Cargar autos
          </Link>
        )}
        {modo === "cargar" && !puedeCargarAutos(p.viaje_estado) && (
          <Link href={`/pedidos/${p.id}`} className={CLASE_LINK}>
            Ver
          </Link>
        )}
        {modo === "resuelto" && <Chip tono={chipEstadoOficina(p).tono}>{chipEstadoOficina(p).texto}</Chip>}
      </div>
    </li>
  );
}

/** «Aprobar» y «No puedo» de un pendiente (o «No entra» / «Cliente desactivado» y «Ver»). */
export function AccionesPendiente({ p }: { p: PedidoOficina }) {
  return !p.cliente_activo ? (
    <>
      <Chip tono="neutro">Cliente desactivado</Chip>
      <Link href={`/pedidos/${p.id}`} className={CLASE_LINK}>
        Ver
      </Link>
    </>
  ) : entra(p) ? (
    <>
      <form action={aprobarDesdeFila}>
        <input type="hidden" name="pedido_id" value={p.id} />
        <BotonEnviar texto="Aprobar" enviando="Aprobando…" className={CLASE_APROBAR} />
      </form>
      <Link href={`/pedidos/${p.id}?no=1`} className={CLASE_LINK}>
        No puedo
      </Link>
    </>
  ) : (
    <>
      <Chip tono="advertencia">No entra</Chip>
      <Link href={`/pedidos/${p.id}`} className={CLASE_LINK}>
        Ver
      </Link>
    </>
  );
}
