import { exigirApp } from "@/lib/guardia";
import { Aviso } from "@/components/ui";
import { unidadPorNombre } from "@/lib/asistente-pedidos";
import type { Metadata } from "next";
import { obtenerOpcionesViaje } from "@/lib/datos-viajes";
import { hoyEnArgentina } from "@/lib/formato";
import { hayCalculoAutomatico } from "@/lib/ors";
import { FormularioViaje } from "./FormularioViaje";

export const metadata: Metadata = { title: "Nuevo viaje · TrakRoad" };

const esFecha = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);

export default async function NuevoViaje({ searchParams }: PageProps<"/viajes/nuevo">) {
  await exigirApp();
  const { unidad, unidadNombre, fecha, destino, llegada, pedido } = await searchParams;
  const opciones = await obtenerOpcionesViaje();
  const lugaresUsados = [...new Set([...opciones.tarifas, ...opciones.agenda].flatMap((x) => [x.origen, x.destino]))];
  return (
    <div className="flex flex-col gap-4 lg:max-w-6xl">
      <h1 className="text-2xl font-bold">Nuevo viaje</h1>
      {typeof pedido === "string" && (
        <Aviso tono="advertencia">Pedido por el asistente: ya cargamos unidad, destino y fechas. Falta cliente, autos y precio.</Aviso>
      )}
      {/* Un id nuevo cada vez que se abre: un doble envío no crea dos viajes. */}
      <FormularioViaje
        id={crypto.randomUUID()}
        hoy={hoyEnArgentina()}
        opciones={opciones}
        unidadInicial={
          typeof unidad === "string" ? unidad : typeof unidadNombre === "string" ? (unidadPorNombre(opciones.unidades, unidadNombre)?.id ?? null) : null
        }
        fechaInicial={esFecha(fecha) ? fecha : null}
        llegadaInicial={esFecha(llegada) ? llegada : null}
        destinoInicial={typeof destino === "string" ? destino.slice(0, 80) : null}
        pedidoId={typeof pedido === "string" ? pedido : null}
        lugaresUsados={lugaresUsados}
        conServicio={hayCalculoAutomatico()}
      />
    </div>
  );
}
