import { exigirFuncion } from "@/lib/datos-funciones";
import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { Aviso, EncabezadoPagina } from "@/components/ui";
import { costosDelMes, mesDe, nombreMesCorto, opcionesMeses, vigentesDesde } from "@/lib/costos-fijos";
import { leerCostosFijos, unidadesParaCostos } from "@/lib/datos-costos-fijos";
import { veoGanancia } from "@/lib/datos-ganancia";
import { leerCotizaciones } from "@/lib/datos-mantenimiento";
import { formatearPlata, hoyEnArgentina } from "@/lib/formato";
import { FilaCostoFijo } from "./FilaCostoFijo";
import { FormularioCostoFijo } from "./FormularioCostoFijo";

export const metadata: Metadata = { title: "Costos fijos · TrakRoad" };

/** Costos fijos del mes (dueño y administración): se cargan una vez y Métricas los descuenta de la ganancia (que ve quien puede). */
export default async function CostosFijos({ searchParams }: PageProps<"/gastos/costos-fijos">) {
  await exigirApp();
  await exigirFuncion("ganancia");
  const { guardado } = await searchParams;
  const mesActual = mesDe(hoyEnArgentina());
  const [costos, unidades, cotizaciones, veo] = await Promise.all([leerCostosFijos(), unidadesParaCostos(), leerCotizaciones(), veoGanancia()]);
  const cotizacionUsd = cotizaciones.find((c) => c.moneda === "USD")?.valor ?? null;
  const lista = vigentesDesde(costos, mesActual);
  const delMes = costosDelMes(costos, mesActual, cotizacionUsd);
  const reemplazos = new Map(costos.filter((c) => c.anterior_id).map((c) => [c.anterior_id as string, c]));
  const meses = opcionesMeses(mesActual);

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoPagina volver={{ href: "/gastos", texto: "Gastos" }} titulo="Costos fijos" />
      {guardado && <Aviso>{veo ? "Costo guardado. La ganancia del mes en Métricas ya lo descuenta." : "Costo guardado."}</Aviso>}
      <p className="max-w-2xl text-base text-tinta-2">
        Lo que pagás todos los meses aunque no salga ningún viaje: seguro, patente, GPS, contador. Se carga una vez{veo ? " y la ganancia de cada mes lo descuenta" : " y queda para todos los meses"}.
        No controla si ya se pagó.
      </p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4">
          <section aria-label="Total del mes" className="rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
            <p className="text-sm font-medium text-tinta-2">Costos fijos de {nombreMesCorto(mesActual)}</p>
            <p className="mt-1 text-3xl font-bold tabular-nums" data-monto>
              {formatearPlata(delMes.total)}
            </p>
            {delMes.sinCotizacion > 0 && (
              <p className="mt-2 text-sm font-medium text-advertencia-fuerte">
                {delMes.sinCotizacion === 1 ? "Hay 1 costo en dólares que no se suma" : `Hay ${delMes.sinCotizacion} costos en dólares que no se suman`}: falta la{" "}
                <Link href="/gastos/cotizaciones" className="underline underline-offset-4">
                  cotización del dólar
                </Link>
                .
              </p>
            )}
          </section>

          {lista.length === 0 ? (
            <p className="rounded-tarjeta bg-superficie p-4 text-base text-tinta-2 shadow-tarjeta">
              Todavía no cargaste costos fijos. Empezá por el seguro{veo ? ": con eso la ganancia del mes ya se acerca a la real" : ""}.
            </p>
          ) : (
            <ul aria-label="Costos fijos" className="flex flex-col divide-y divide-borde rounded-tarjeta bg-superficie px-4 shadow-tarjeta">
              {lista.map((c) => (
                <FilaCostoFijo key={c.id} costo={c} reemplazo={reemplazos.get(c.id) ?? null} mesActual={mesActual} meses={meses} />
              ))}
            </ul>
          )}
        </div>

        <FormularioCostoFijo unidades={unidades} meses={meses} mesActual={mesActual} />
      </div>
    </div>
  );
}
