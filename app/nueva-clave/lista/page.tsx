import type { Metadata } from "next";
import { Boton } from "@/components/ui";

export const metadata: Metadata = { title: "Contraseña nueva · TrakRoad" };

export default function ClaveLista() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-10 pb-10">
      <p className="mb-10 text-lg font-bold tracking-tight text-primario">TrakRoad</p>
      <section role="status" className="flex flex-1 flex-col justify-center pb-[10vh]">
        <h1 className="text-3xl font-bold text-tinta">Listo, ya tenés contraseña nueva</h1>
        <p className="mt-3 mb-8 text-lg text-tinta-3">La próxima vez entrá con esta. Si usabas Face ID o huella, sigue funcionando igual.</p>
        <Boton href="/" tamano="accion" ancho>
          Entrar a TrakRoad
        </Boton>
      </section>
    </main>
  );
}
