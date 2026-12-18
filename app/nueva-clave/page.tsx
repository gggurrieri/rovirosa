import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { destinoSinPermiso, puedeElegirClave } from "@/lib/recuperar";
import { crearClienteServidor } from "@/lib/supabase/server";
import { FormularioNuevaClave } from "./FormularioNuevaClave";

export const metadata: Metadata = { title: "Contraseña nueva · TrakRoad" };

/** Solo se llega desde el link del mail de recuperación (y por 15 minutos). */
export default async function PaginaNuevaClave() {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  if (!email || !puedeElegirClave(data?.claims)) redirect(destinoSinPermiso(data?.claims));
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-10 pb-10">
      <p className="mb-10 text-lg font-bold tracking-tight text-primario">TrakRoad</p>
      <div className="flex flex-1 flex-col justify-center pb-[10vh]">
        <FormularioNuevaClave email={email} />
      </div>
    </main>
  );
}
