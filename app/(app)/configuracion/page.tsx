import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { GrupoMenu, ItemMenu } from "@/components/ui";
import { obtenerSesion } from "@/lib/datos";
import { misFunciones } from "@/lib/datos-funciones";
import { obtenerChoferesConfig, obtenerEmpresaConfig, obtenerTarifasConfig, obtenerUnidadesConfig } from "@/lib/datos-configuracion";
import { Tour } from "@/components/tour/Tour";

export const metadata: Metadata = { title: "Configuración · TrakRoad" };

export default async function Configuracion() {
  await exigirApp();
  const [{ perfil }, tarifas, unidades, choferes, empresa, funciones] = await Promise.all([
    obtenerSesion(),
    obtenerTarifasConfig(),
    obtenerUnidadesConfig(),
    obtenerChoferesConfig(),
    obtenerEmpresaConfig(),
    misFunciones(),
  ]);
  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
      <div className="flex items-start justify-between gap-3 lg:col-span-2">
        <div>
          <h1 className="text-2xl font-bold">Configuración</h1>
          <p className="mt-1 text-base text-tinta-3">Los datos de tu empresa: lo que usan los viajes, los cobros y las alertas.</p>
        </div>
        <Tour id="configuracion" />
      </div>
      <GrupoMenu titulo="Viajes">
        <ItemMenu href="/configuracion/tarifas" icono="💲" titulo="Tarifas" detalle={`${tarifas.filter((t) => t.activa).length} rutas activas · importar desde Excel`} />
        <ItemMenu href="/configuracion/unidades" icono="🚚" titulo="Unidades" detalle={`${unidades.filter((u) => u.activa).length} activas`} />
        <ItemMenu href="/configuracion/choferes" icono="🧑‍✈️" titulo="Choferes" detalle={`${choferes.filter((c) => c.activo).length} activos`} />
        {funciones.has("combustible") && (
          <ItemMenu href="/configuracion/combustible" icono="⛽" titulo="Combustible esperado" detalle="Litros por ruta y por unidad · semáforo" />
        )}
      </GrupoMenu>
      <GrupoMenu titulo="Empresa y cobros">
        <ItemMenu href="/configuracion/empresa" icono="🏢" titulo="Empresa" detalle={`${empresa.nombre} · vence a los ${empresa.dias_vencimiento} días`} />
        {funciones.has("ganancia") && (
          <ItemMenu href="/gastos/costos-fijos" icono="📌" titulo="Costos fijos" detalle="Seguro, patente, GPS, contador · se descuentan de la ganancia" />
        )}
        {perfil?.rol === "dueno" && <ItemMenu href="/mas/datos-cobro" icono="💳" titulo="Datos para cobrar" detalle="Alias, CBU, mensajes y plazos" />}
      </GrupoMenu>
    </div>
  );
}
