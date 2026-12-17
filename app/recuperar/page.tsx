import type { Metadata } from "next";
import { FormularioRecuperar } from "./FormularioRecuperar";

export const metadata: Metadata = { title: "Recuperar contraseña · TrakRoad" };

// Sin «si hay sesión, ir a Inicio»: alguien con la app abierta en otro lado igual puede pedir el link.
export default async function PaginaRecuperar({ searchParams }: PageProps<"/recuperar">) {
  const { vencido } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-10 pb-10">
      <p className="mb-10 text-lg font-bold tracking-tight text-primario">TrakRoad</p>
      <div className="flex flex-1 flex-col justify-center pb-[10vh]">
        <FormularioRecuperar vencido={vencido === "tiempo" ? "tiempo" : vencido ? "link" : null} />
      </div>
    </main>
  );
}
