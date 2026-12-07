import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { obtenerSesion } from "@/lib/datos";
import { obtenerDatosCobro } from "@/lib/datos-clientes";
import { FormularioDatosCobro } from "./FormularioDatosCobro";

export const metadata: Metadata = { title: "Datos para cobrar · TrakRoad" };

export default async function DatosCobro({ searchParams }: PageProps<"/mas/datos-cobro">) {
  await exigirApp();
  const { perfil } = await obtenerSesion();
  const { guardado } = await searchParams;
  return (
    <div className="flex flex-col gap-4 lg:max-w-2xl">
      <Link href="/mas" className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
        ← Más
      </Link>
      <h1 className="text-2xl font-bold">Datos para cobrar</h1>
      <p className="-mt-2 text-base text-slate-600">Qué dicen los recordatorios por WhatsApp y cuándo toca cada uno.</p>
      {perfil?.rol !== "dueno" ? (
        <p className="rounded-2xl bg-white p-5 text-base text-slate-600 shadow-sm">Solo el dueño de la empresa carga los datos para cobrar.</p>
      ) : (
        <>
          {guardado && (
            <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-base font-medium text-emerald-900">
              ✅ Guardado. Los próximos recordatorios ya salen con estos datos.
            </p>
          )}
          <Formulario empresa={perfil.empresa} />
        </>
      )}
    </div>
  );
}

async function Formulario({ empresa }: { empresa: string }) {
  const d = await obtenerDatosCobro();
  return (
    <FormularioDatosCobro
      empresa={empresa}
      datos={d.datos_cobro ?? ""}
      mensaje={d.mensaje_recordatorio ?? ""}
      mensaje2={d.mensaje_recordatorio_2 ?? ""}
      plazos={d.plazos}
    />
  );
}
