import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { Encabezado } from "../../componentes";
import { Importador } from "./Importador";

export const metadata: Metadata = { title: "Importar tarifas · TrakRoad" };

export default async function ImportarTarifas() {
  await exigirApp();
  return (
    <div className="flex flex-col gap-4 lg:max-w-2xl">
      <Encabezado volver={{ href: "/configuracion/tarifas", texto: "Tarifas" }} titulo="Importar tarifas desde Excel" />
      <Importador />
    </div>
  );
}
