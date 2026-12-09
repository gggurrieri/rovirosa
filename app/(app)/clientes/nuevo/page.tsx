import type { Metadata } from "next";
import { Aviso, EncabezadoPagina } from "@/components/ui";
import { exigirApp } from "@/lib/guardia";
import { FormularioNuevoCliente } from "./FormularioNuevoCliente";

export const metadata: Metadata = { title: "Nuevo cliente · TrakRoad" };

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export default async function NuevoCliente({ searchParams }: PageProps<"/clientes/nuevo">) {
  await exigirApp();
  const p = await searchParams;
  const nombre = texto(p.nombre, 120);
  const whatsapp = texto(p.whatsapp, 30);
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoPagina volver={{ href: "/clientes", texto: "Clientes" }} titulo="Nuevo cliente" />
      {p.desde === "asistente" && <Aviso tono="info">Lo armó el asistente con lo que escribiste. Revisalo y tocá «Guardar»: hasta entonces no se guardó nada.</Aviso>}
      <FormularioNuevoCliente nombre={nombre} whatsapp={whatsapp} />
    </div>
  );
}
