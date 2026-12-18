import type { Metadata } from "next";
import Link from "next/link";
import { siHaySesionIrAInicio } from "@/lib/guardia";
import { BotonLlave } from "./BotonLlave";
import { FormularioLogin } from "./FormularioLogin";

export const metadata: Metadata = { title: "Entrar · TrakRoad" };

export default async function PaginaLogin({ searchParams }: PageProps<"/login">) {
  await siHaySesionIrAInicio();
  const { confirmado, salida } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6 py-10">
      <h1 className="text-3xl font-bold text-slate-900">TrakRoad</h1>
      <p className="mt-2 mb-8 text-lg text-slate-600">Gestión de viajes y cobros.</p>
      {confirmado && (
        <p role="status" className="mb-5 rounded-xl bg-emerald-50 px-4 py-3 text-base font-medium text-emerald-900">
          ✅ Tu email quedó confirmado. Entrá con tu email y contraseña.
        </p>
      )}
      <BotonLlave automatico={!salida} />
      <FormularioLogin />
      <Link href="/registro" prefetch={false} className="mt-8 text-center text-base font-medium text-sky-700">
        ¿Te invitaron? Creá tu usuario
      </Link>
      <Link href="/ayuda?desde=login" prefetch={false} className="mt-2 flex min-h-toque items-center justify-center text-base font-medium text-slate-600 underline underline-offset-4">
        ¿Necesitás ayuda para entrar?
      </Link>
    </main>
  );
}
