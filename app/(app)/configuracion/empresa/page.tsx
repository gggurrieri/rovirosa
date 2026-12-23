import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { obtenerEmpresaConfig } from "@/lib/datos-configuracion";
import { adminVeGanancia, ajustesGanancia } from "@/lib/datos-ganancia";
import { Aviso, Encabezado } from "../componentes";
import { fotosHabilitadas } from "@/lib/supabase/servicio";
import { FormularioEmpresa } from "./FormularioEmpresa";
import { FotosObligatorias } from "./FotosObligatorias";
import { Aviso as AvisoUI } from "@/components/ui";
import { misFunciones } from "@/lib/datos-funciones";
import { CostoChofer } from "./CostoChofer";
import { AdminVeGanancia } from "./AdminVeGanancia";
import { SalidasQueVen } from "./SalidasQueVen";
import { salidasVistaCliente } from "@/lib/datos-pedidos";
import { hoyEnArgentina } from "@/lib/formato";

export const metadata: Metadata = { title: "Empresa · TrakRoad" };

export default async function Empresa({ searchParams }: PageProps<"/configuracion/empresa">) {
  await exigirApp();
  const { guardada } = await searchParams;
  const [e, ganancia, funciones, adminVe] = await Promise.all([obtenerEmpresaConfig(), ajustesGanancia(), misFunciones(), adminVeGanancia()]);
  const conSalidas = funciones.has("proximas_salidas");
  const salidas = conSalidas ? await salidasVistaCliente() : null;
  return (
    <div className="flex flex-col gap-4 lg:max-w-xl">
      <Encabezado volver={{ href: "/configuracion", texto: "Configuración" }} titulo="Empresa" />
      {guardada && <Aviso>Datos de la empresa guardados.</Aviso>}
      <FormularioEmpresa nombre={e.nombre} cuit={e.cuit} dias={e.dias_vencimiento} whatsapp={e.whatsapp_contacto}
        horizonte={conSalidas ? e.salidas_horizonte_dias : null}
      />
      {conSalidas && <SalidasQueVen salidas={salidas} horizonte={e.salidas_horizonte_dias} hoy={hoyEnArgentina()} />}
      {e.fotos_obligatorias && !funciones.has("fotos") && (
        <AvisoUI tono="advertencia">Las fotos del auto están suspendidas por TrakRoad: por ahora las entregas no las piden, aunque estén marcadas como obligatorias.</AvisoUI>
      )}
      <FotosObligatorias activo={e.fotos_obligatorias} habilitadas={fotosHabilitadas()} />
      <CostoChofer actual={ganancia.chofer} />
      {funciones.has("ganancia") && <AdminVeGanancia activo={adminVe} />}
    </div>
  );
}
