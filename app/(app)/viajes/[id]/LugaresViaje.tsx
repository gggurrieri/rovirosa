import Link from "next/link";
import { FilaPedidoLugar } from "@/components/pedidos/FilaPedidoLugar";
import { Aviso } from "@/components/ui";
import { lugaresDeViaje, pedidosDeLugar } from "@/lib/datos-pedidos";
import { resumenLugares, textoElClienteVe, textoMotivoNoPublicada } from "@/lib/salidas";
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
