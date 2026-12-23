import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccionesPendiente, FilaPedidoLugar } from "@/components/pedidos/FilaPedidoLugar";
import { Aviso, Chip, EncabezadoPagina, EstadoVacio } from "@/components/ui";
import { obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { exigirFuncion } from "@/lib/datos-funciones";
import { pedidosDeLugar } from "@/lib/datos-pedidos";
import { codigoViaje, hoyEnArgentina } from "@/lib/formato";
import { exigirApp } from "@/lib/guardia";
import {
  chipEstadoOficina,
  ciudadDestino,
  diaCorto,
  ERROR_PEDIDOS,
  fechaPedido,
  FILTROS_PEDIDOS,
  filtroPedidos,
  type PedidoOficina,
  recorridoSalida,
  textoAutos,
  VACIO_PEDIDOS,
} from "@/lib/salidas";
import { fechaCorta, localidadPublica } from "@/lib/seguimiento";

export const metadata: Metadata = { title: "Pedidos de lugar · TrakRoad" };

/** Pedidos de lugar de los clientes (próximas salidas): pendientes, reservas para cargar y resueltos. */
export default async function Pedidos({ searchParams }: PageProps<"/pedidos">) {
  await exigirApp();
  await exigirFuncion("proximas_salidas");
  const { perfil } = await obtenerSesion();
  if (!puedeVerOperacion(perfil)) notFound();
  const sp = await searchParams;
  const ver = filtroPedidos(sp.ver);
  const hoy = hoyEnArgentina();
  const pedidos = await pedidosDeLugar(ver);
  const modo = ver === "pendientes" ? "pendiente" : ver === "cargar" ? "cargar" : "resuelto";

  return (
    <div className="flex flex-col gap-5">
      <EncabezadoPagina titulo="Pedidos de lugar" contador={pedidos?.length} />
      <nav aria-label="Qué pedidos ver" className="flex flex-wrap gap-2">
        {FILTROS_PEDIDOS.map((f) => {
          const activa = f.valor === ver;
          return (
            <Link
              key={f.valor}
              href={`/pedidos?ver=${f.valor}`}
              aria-current={activa ? "page" : undefined}
              className={`flex min-h-toque items-center rounded-full border px-4 text-sm font-medium ${
                activa ? "border-primario bg-primario-suave text-primario-fuerte" : "border-borde-campo bg-superficie text-tinta-2 active:bg-fondo"
              }`}
            >
              {f.texto}
            </Link>
          );
        })}
      </nav>

      {pedidos === null ? (
        <Aviso
          tono="error"
          accion={
            <a href="" className="inline-flex min-h-toque items-center font-semibold underline">
              Probar de nuevo
            </a>
          }
        >
          {ERROR_PEDIDOS}
        </Aviso>
      ) : pedidos.length === 0 ? (
        <EstadoVacio icono="🙋" texto={VACIO_PEDIDOS} />
      ) : (
        <>
          {/* Celular: las mismas filas que en Inicio */}
          <ul className="divide-y divide-borde-suave rounded-tarjeta bg-superficie shadow-tarjeta lg:hidden">
            {pedidos.map((p) => (
              <FilaPedidoLugar key={p.id} p={p} hoy={hoy} modo={modo} />
            ))}
          </ul>
          {/* Compu: tabla */}
          <div className="hidden overflow-x-auto rounded-tarjeta bg-superficie shadow-tarjeta lg:block">
            <table className="w-full text-left text-base">
              <thead className="border-b border-borde text-sm text-tinta-3">
                <tr>
                  <th className="px-4 py-3 font-medium">Pidió</th>
                  <th className="px-4 py-3 font-medium">Cliente</th>
                  <th className="px-4 py-3 font-medium">Salida</th>
                  <th className="px-4 py-3 font-medium">Autos</th>
                  <th className="px-4 py-3 font-medium">Retiro → Entrega</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borde-suave">
                {pedidos.map((p) => (
                  <FilaTabla key={p.id} p={p} hoy={hoy} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function FilaTabla({ p, hoy }: { p: PedidoOficina; hoy: string }) {
  const chip = chipEstadoOficina(p);
  return (
    <tr className="align-top">
      <td className="px-4 py-3 whitespace-nowrap text-tinta-2">{fechaCorta(fechaPedido(p.creado_en), hoy)}</td>
      <td className="px-4 py-3 font-semibold break-words">
        <Link href={`/clientes/${p.cliente_id}`} className="text-tinta">
          {p.cliente}
        </Link>
      </td>
      <td className="px-4 py-3">
        <Link href={`/viajes/${p.viaje_id}`} className="text-primario">
          {p.viaje_numero !== null ? codigoViaje(p.viaje_numero) : "Viaje"}
        </Link>
        <span className="block text-sm text-tinta-3">
          {diaCorto(p.salida, hoy)} · {recorridoSalida(localidadPublica(p.origen), ciudadDestino(p.destino) || null)}
        </span>
      </td>
      <td className="px-4 py-3 tabular-nums">{textoAutos(p.lugares)}</td>
      <td className="px-4 py-3 break-words">
        {p.retiro} → {p.entrega ?? ciudadDestino(p.destino)}
      </td>
      <td className="px-4 py-3">
        <Chip tono={chip.tono}>{chip.texto}</Chip>
      </td>
      <td className="px-4 py-3">
        {p.estado === "pendiente" ? (
          <div className="flex items-center gap-1 whitespace-nowrap">
            <AccionesPendiente p={p} />
          </div>
        ) : (
          <Link href={`/pedidos/${p.id}`} className="inline-flex min-h-toque items-center font-medium text-primario">
            Ver
          </Link>
        )}
      </td>
    </tr>
  );
}
