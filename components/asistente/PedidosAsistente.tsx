"use client";

import { useSyncExternalStore } from "react";
import { Boton, Chip } from "@/components/ui";
import { descartarPedido, leerPedidos, pedidoVencido, sinPedidos, suscribirPedidos, urlCompletar } from "@/lib/asistente-pedidos";
import { textoFecha } from "@/lib/asistente-ordenes";
import { hoyEnArgentina } from "@/lib/formato";

/**
 * Viajes que el dueño reservó desde el asistente y falta completar (cliente, autos y precio).
 * Prototipo: salen del navegador, no de la base, y solo los ve soporte (quien ve el asistente).
 * `compacto`: una línea por pedido, para Inicio y el Calendario.
 */
export function PedidosAsistente({ compacto = false }: { compacto?: boolean }) {
  const pedidos = useSyncExternalStore(suscribirPedidos, leerPedidos, sinPedidos);
  if (!pedidos.length) return null;
  const hoy = hoyEnArgentina();

  return (
    <section aria-label="Pedidos del asistente" className="flex flex-col gap-3">
      {pedidos.map((p) => {
        const vencido = pedidoVencido(p, hoy);
        return (
          <article
            key={p.id}
            className={`relative flex flex-col gap-2 rounded-tarjeta border-2 border-dashed bg-superficie ${compacto ? "p-3" : "p-4"} ${vencido ? "border-peligro" : "border-advertencia"}`}
          >
            <div className="flex flex-wrap items-center gap-2 pr-10">
              <Chip tono={vencido ? "peligro" : "advertencia"}>{vencido ? "Ya salió · sin completar" : "Falta completar"}</Chip>
              <span className="text-sm text-tinta-3">Pedido por el asistente · Prototipo</span>
            </div>
            <p className={`${compacto ? "text-base" : "text-lg"} font-semibold`}>
              {p.unidad} → {p.destino}
            </p>
            <p className="text-base text-tinta-2">
              Sale el {textoFecha(p.sale)}
              {p.vuelve !== p.sale && <> · vuelve el {textoFecha(p.vuelve)}</>}
            </p>
            {!compacto && <p className="text-base text-tinta-2">Falta: cliente, autos y precio.</p>}
            <Boton href={urlCompletar(p)} ancho={!compacto} tamano={compacto ? "compacto" : "normal"} className={compacto ? "self-start" : "lg:self-start"}>
              Completar viaje
            </Boton>
            <button
              type="button"
              onClick={() => descartarPedido(p.id)}
              aria-label={`Descartar el pedido de ${p.unidad} a ${p.destino}`}
              className="absolute top-1 right-1 flex size-11 items-center justify-center rounded-full text-xl text-tinta-3 active:bg-fondo"
            >
              ×
            </button>
          </article>
        );
      })}
    </section>
  );
}
