import type { Metadata } from "next";
import { siHaySesionIrAInicio } from "@/lib/guardia";
import { FormularioRegistro } from "./FormularioRegistro";

export const metadata: Metadata = { title: "Crear usuario · TrakRoad" };

export default async function PaginaRegistro() {
  await siHaySesionIrAInicio();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-10 pb-10">
      <p className="mb-10 text-lg font-bold tracking-tight text-primario">TrakRoad</p>
      <div className="flex flex-1 flex-col justify-center pb-[10vh]">
        <FormularioRegistro />
      </div>
    </main>
  );
}
