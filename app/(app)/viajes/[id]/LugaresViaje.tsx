import Link from "next/link";
import { AvisarCambioFecha } from "@/components/pedidos/AvisarCambioFecha";
import { FilaPedidoLugar } from "@/components/pedidos/FilaPedidoLugar";
import { Aviso } from "@/components/ui";
import { lugaresDeViaje, pedidosDeLugar } from "@/lib/datos-pedidos";
import { linkWhatsAppCliente } from "@/lib/envio-constancia";
import { cambioLaFecha, diaCorto, mensajeCambioFecha, pedidosAbiertos, textoSinAviso, resumenLugares, textoElClienteVe, textoMotivoNoPublicada } from "@/lib/salidas";
import { InterruptorPublicar } from "./InterruptorPublicar";

/**
 * «Lugares» del viaje (próximas salidas): ocupados, reservados y libres, el interruptor «Mostrar en
 * próximas salidas» (con el porqué si no se ve) y los pedidos y reservas de los clientes. Sin plata:
 * una reserva nunca suma ingresos.
 */
export async function LugaresViaje({ viajeId, estado, hoy }: { viajeId: string; estado: string; hoy: string }) {
  const [lugares, pedidos] = await Promise.all([lugaresDeViaje(viajeId), pedidosDeLugar("todos", { viaje: viajeId })]);
  const abierto = estado === "programado" || estado === "reprogramado";
  const pendientes = (pedidos ?? []).filter((p) => p.estado === "pendiente");
  const reservas = (pedidos ?? []).filter((p) => p.estado === "aprobado" && p.faltan > 0);
  if (!lugares || (!abierto && pendientes.length + reservas.length === 0)) return null;
  const motivo = lugares.publicar ? textoMotivoNoPublicada(lugares.motivo, lugares.desde, hoy) : null;
  // Se reprogramó después de que pidieron: el cliente vio otro día y hay que avisarle
  const cambiaron = abierto ? pedidosAbiertos(pedidos ?? []).filter(cambioLaFecha) : [];

  return (
    <section id="lugares" aria-labelledby="titulo-lugares" className="flex scroll-mt-20 flex-col gap-3">
      <h2 id="titulo-lugares" className="text-lg font-semibold">
        Lugares
      </h2>
      <div className="flex flex-col gap-2 rounded-tarjeta bg-superficie px-4 py-3 shadow-tarjeta">
        <p className="text-base font-medium">{resumenLugares(lugares)}</p>
        {lugares.sobrevendido && (
          <Aviso tono="advertencia">Hay más autos y reservas que lugares en la unidad. Liberá una reserva o elegí otra unidad.</Aviso>
        )}
        {abierto && <InterruptorPublicar viajeId={viajeId} inicial={lugares.publicar} />}
        {abierto && motivo && <p className="text-sm font-medium text-advertencia-fuerte">{motivo}</p>}
        {abierto && lugares.publicar && lugares.publico && <p className="text-sm break-words text-tinta-2">{textoElClienteVe(lugares.publico, hoy)}</p>}
      </div>
      {cambiaron.length > 0 && (
        <div className="flex flex-col gap-2 rounded-tarjeta bg-advertencia-suave px-4 py-3" data-prueba="cambio-fecha">
          <p className="text-base font-semibold text-advertencia-tinta">La salida cambió de fecha: avisales</p>
          <p className="text-sm text-advertencia-tinta">En su link ya ven el día nuevo, pero conviene que se enteren por WhatsApp.</p>
          <ul className="flex flex-col gap-2">
            {cambiaron.map((p) => {
              const wa = linkWhatsAppCliente(p.whatsapp, mensajeCambioFecha(p, hoy));
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="min-w-0 flex-1 basis-40 text-base break-words text-tinta">
                    <span className="font-medium">{p.cliente}</span>{" "}
                    <span className="text-sm text-tinta-2">
                      · {p.estado === "aprobado" ? "reserva" : "pedido"} para el {diaCorto(p.salida_avisada, hoy)}
                    </span>
                  </span>
                  <AvisarCambioFecha pedidoId={p.id} viajeId={viajeId} href={wa.conDestinatario ? wa.href : null} sinAviso={textoSinAviso(p)} />
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {pendientes.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-semibold text-tinta-2">
            Pedidos pendientes <span className="font-normal text-tinta-3">({pendientes.length})</span>
          </h3>
          <ul className="divide-y divide-borde-suave rounded-tarjeta bg-superficie shadow-tarjeta">
            {pendientes.map((p) => (
              <FilaPedidoLugar key={p.id} p={p} hoy={hoy} modo="pendiente" />
            ))}
          </ul>
        </div>
      )}
      {reservas.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-semibold text-tinta-2">
            Reservas <span className="font-normal text-tinta-3">({reservas.length})</span>
          </h3>
          <ul className="divide-y divide-borde-suave rounded-tarjeta bg-superficie shadow-tarjeta">
            {reservas.map((p) => (
              <FilaPedidoLugar key={p.id} p={p} hoy={hoy} modo="cargar" />
            ))}
          </ul>
          <p className="text-sm text-tinta-3">
            Para liberar una reserva, abrila y tocá «Liberar reserva».{" "}
            <Link href="/pedidos?ver=cargar" className="font-medium text-primario">
              Ver todas
            </Link>
          </p>
        </div>
      )}
    </section>
  );
}
