import { exigirFuncion } from "@/lib/datos-funciones";
import { exigirApp } from "@/lib/guardia";
import Link from "next/link";
import { obtenerSesion } from "@/lib/datos";

/** Mantenimiento: lo ven y lo cargan el dueño y administración (la base también lo exige). */
export default async function LayoutMantenimiento({ children }: { children: React.ReactNode }) {
  await exigirApp();
  await exigirFuncion("mantenimiento");
  const { perfil } = await obtenerSesion();
  if (perfil?.rol === "dueno" || perfil?.rol === "administrativo") return children;
  return (
    <div className="flex flex-col gap-4 lg:max-w-xl">
      <h1 className="text-2xl font-bold">Mantenimiento</h1>
      <p className="rounded-tarjeta bg-superficie p-5 text-base text-tinta-2 shadow-tarjeta">El mantenimiento de las unidades lo llevan el dueño y la oficina.</p>
      <Link href="/" className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
        Volver al inicio
      </Link>
    </div>
  );
}
