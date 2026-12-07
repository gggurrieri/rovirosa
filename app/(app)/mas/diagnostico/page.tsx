import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { LinkVolver, Tarjeta } from "@/components/ui";
import { estadoServidor, medirPantallaTipica } from "@/lib/diagnostico";
import { crearClienteServidor } from "@/lib/supabase/server";
import { PruebaRed } from "./PruebaRed";

export const metadata: Metadata = { title: "Velocidad · TrakRoad" };

/**
 * Velocidad: mide en el servidor cada paso de una pantalla típica (sesión, perfil, datos) y en el
 * celular la ida y vuelta. Sirve para saber si la demora es la red del celular, la distancia entre
 * servidores o el arranque del servidor.
 */
export default async function Diagnostico() {
  await exigirApp();
  const servidor = estadoServidor();
  const supabase = await crearClienteServidor();
  const { mediciones, total } = await medirPantallaTipica(supabase);

  return (
    <div className="flex flex-col gap-5 lg:max-w-2xl">
      <LinkVolver href="/mas">Más</LinkVolver>
      <div>
        <h1 className="text-2xl font-bold">Velocidad</h1>
        <p className="mt-1 text-base text-tinta-2">Cuánto tarda cada paso al abrir una pantalla. Sacale una captura y mandala.</p>
      </div>

      <Tarjeta>
        <h2 className="text-lg font-semibold">En el servidor</h2>
        <dl className="mt-3 flex flex-col gap-2 text-base">
          <Fila nombre="Región del servidor" valor={servidor.region} />
          <Fila nombre="Arranque en frío" valor={servidor.enFrio ? `Sí (recién arrancó)` : `No (vivo hace ${servidor.vivoHaceSeg} s)`} />
          {mediciones.map((m) => (
            <Fila key={m.nombre} nombre={m.nombre} valor={`${m.ms} ms${m.detalle && m.detalle !== "ok" ? ` (${m.detalle})` : ""}`} />
          ))}
          <Fila nombre="Total en el servidor" valor={`${total} ms`} fuerte />
        </dl>
      </Tarjeta>

      <PruebaRed />
    </div>
  );
}

function Fila({ nombre, valor, fuerte }: { nombre: string; valor: string; fuerte?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${fuerte ? "border-t border-borde pt-2 font-semibold" : ""}`}>
      <dt className="text-tinta-2">{nombre}</dt>
      <dd className="text-right tabular-nums">{valor}</dd>
    </div>
  );
}
