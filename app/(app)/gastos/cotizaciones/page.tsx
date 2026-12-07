import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { TablaCotizaciones } from "@/components/gastos/TablaCotizaciones";
import { EncabezadoPagina } from "@/components/ui";
import { leerCotizaciones } from "@/lib/datos-mantenimiento";

export const metadata: Metadata = { title: "Cotizaciones · TrakRoad" };

/** Cotizaciones para los gastos de viajes al exterior (dueño y administración). */
export default async function Cotizaciones() {
  await exigirApp();
  const actuales = await leerCotizaciones();
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoPagina volver={{ href: "/gastos", texto: "Gastos" }} titulo="Cotizaciones" />
      <p className="max-w-2xl text-base text-tinta-2">
        Cuántos pesos vale cada moneda. Cuando el chofer carga un peaje en Chile, por ejemplo, lo pone en pesos chilenos y la app lo pasa a pesos
        con este valor. Si una cotización estaba mal, en cada gasto se puede corregir.
      </p>
      <TablaCotizaciones actuales={actuales} />
    </div>
  );
}
