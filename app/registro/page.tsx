import Link from "next/link";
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
      <Link href="/ayuda/alta?desde=registro" prefetch={false} className="flex min-h-toque items-center justify-center text-base font-medium text-tinta-2 underline underline-offset-4">
        ¿Necesitás ayuda?
      </Link>
    </main>
  );
}
