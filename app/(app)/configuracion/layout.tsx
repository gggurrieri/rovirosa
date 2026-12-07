import { exigirApp } from "@/lib/guardia";
import Link from "next/link";
import { obtenerSesion } from "@/lib/datos";

/**
 * La configuración (tarifas, unidades, choferes y datos de la empresa) es del dueño.
 * La base también lo exige; acá se evita mostrar formularios que no se pueden guardar.
 */
export default async function LayoutConfiguracion({ children }: { children: React.ReactNode }) {
  await exigirApp();
  const { perfil } = await obtenerSesion();
  if (perfil?.rol === "dueno") return children;
  return (
    <div className="flex flex-col gap-4 lg:max-w-xl">
      <h1 className="text-2xl font-bold">Configuración</h1>
      <p className="rounded-2xl bg-white p-5 text-base text-slate-700 shadow-sm">
        Las tarifas, las unidades, los choferes y los datos de la empresa los cambia el dueño. Si hace falta una ruta o una unidad nueva,
        pedíselo. Mientras tanto, en un viaje podés escribir el precio a mano.
      </p>
      <Link href="/" className="inline-flex min-h-toque items-center self-start text-base font-medium text-sky-700">
        Volver al inicio
      </Link>
    </div>
  );
}
