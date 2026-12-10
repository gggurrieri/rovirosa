import { exigirFuncion } from "@/lib/datos-funciones";
import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { configConsumo } from "@/lib/datos-combustible";
import { Aviso, Encabezado } from "../componentes";
import { FormularioConsumo } from "./FormularioConsumo";

export const metadata: Metadata = { title: "Combustible · TrakRoad" };

/** Cuánto debería gastar cada unidad: por ruta (ida y vuelta) y, de respaldo, cada 100 km. */
export default async function Combustible({ searchParams }: PageProps<"/configuracion/combustible">) {
  await exigirApp();
  await exigirFuncion("combustible");
  const { guardado } = await searchParams;
  const config = await configConsumo();
  return (
    <div className="flex flex-col gap-4">
      <Encabezado volver={{ href: "/configuracion", texto: "Configuración" }} titulo="Combustible esperado" />
      {guardado && <Aviso>Consumo guardado. Los viajes ya se comparan con estos valores.</Aviso>}
      <p className="max-w-3xl text-base text-tinta-2">
        Con esto, cada viaje terminado compara los litros de los tickets contra lo que debería haber gastado. Lo que dejes vacío no se compara: la app
        no inventa un número.
      </p>
      <FormularioConsumo config={config} />
    </div>
  );
}
