import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { obtenerEmpresaConfig } from "@/lib/datos-configuracion";
import { ajustesGanancia } from "@/lib/datos-ganancia";
import { Aviso, Encabezado } from "../componentes";
import { fotosHabilitadas } from "@/lib/supabase/servicio";
import { FormularioEmpresa } from "./FormularioEmpresa";
import { FotosObligatorias } from "./FotosObligatorias";
import { CostoChofer } from "./CostoChofer";

export const metadata: Metadata = { title: "Empresa · TrakRoad" };

export default async function Empresa({ searchParams }: PageProps<"/configuracion/empresa">) {
  await exigirApp();
  const { guardada } = await searchParams;
  const [e, ganancia] = await Promise.all([obtenerEmpresaConfig(), ajustesGanancia()]);
  return (
    <div className="flex flex-col gap-4 lg:max-w-xl">
      <Encabezado volver={{ href: "/configuracion", texto: "Configuración" }} titulo="Empresa" />
      {guardada && <Aviso>Datos de la empresa guardados.</Aviso>}
      <FormularioEmpresa nombre={e.nombre} cuit={e.cuit} dias={e.dias_vencimiento} />
      <FotosObligatorias activo={e.fotos_obligatorias} habilitadas={fotosHabilitadas()} />
      <CostoChofer actual={ganancia.chofer} />
    </div>
  );
}
