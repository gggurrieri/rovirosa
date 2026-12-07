import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { obtenerSesion } from "@/lib/datos";
import { crearClienteServidor } from "@/lib/supabase/server";
import { FormularioBloqueo } from "./FormularioBloqueo";
import { MisLlaves } from "./MisLlaves";

export const metadata: Metadata = { title: "Face ID y bloqueo · TrakRoad" };

export default async function Seguridad({ searchParams }: PageProps<"/mas/seguridad">) {
  await exigirApp();
  const { userId, email, perfil, autenticadoEn } = await obtenerSesion();
  const { guardado } = await searchParams;
  let minutos: { dueno: number; administrativo: number } | null = null;
  if (perfil?.rol === "dueno") {
    const supabase = await crearClienteServidor();
    const { data } = await supabase.from("empresas").select("bloqueo_minutos_dueno, bloqueo_minutos_administrativo").maybeSingle();
    minutos = { dueno: Number(data?.bloqueo_minutos_dueno ?? 5), administrativo: Number(data?.bloqueo_minutos_administrativo ?? 30) };
  }

  return (
    <div className="flex flex-col gap-5 lg:max-w-2xl">
      <Link href="/mas" className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
        ← Más
      </Link>
      <h1 className="text-2xl font-bold">Face ID y bloqueo</h1>
      {guardado && (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-base font-medium text-emerald-900">
          ✅ Guardado. El bloqueo nuevo vale desde la próxima vez que se abra la app.
        </p>
      )}
      <MisLlaves userId={userId} email={email} autenticadoEn={autenticadoEn} />
      {minutos && <FormularioBloqueo dueno={minutos.dueno} administrativo={minutos.administrativo} />}
      {perfil && perfil.rol !== "dueno" && (
        <p className="rounded-2xl bg-white p-5 text-base text-slate-600 shadow-sm">
          {perfil.bloqueo_minutos > 0
            ? `Si tenés Face ID activado, la app se bloquea después de ${perfil.bloqueo_minutos} minutos sin uso. Lo decide el dueño de la empresa.`
            : "El dueño de la empresa desactivó el bloqueo por inactividad."}
        </p>
      )}
    </div>
  );
}
