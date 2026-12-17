import type { Metadata } from "next";
import { Boton } from "@/components/ui";

export const metadata: Metadata = { title: "Contraseña nueva · TrakRoad" };

export default function ClaveLista() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-10 pb-10">
      <p className="mb-10 text-lg font-bold tracking-tight text-primario">TrakRoad</p>
      <section role="status" className="flex flex-1 flex-col justify-center pb-[10vh]">
        <h1 className="text-3xl font-bold text-tinta">Listo, ya tenés contraseña nueva</h1>
        <p className="mt-3 mb-8 text-lg text-tinta-3">Si tenés TrakRoad instalada en el celular, cerrá esta pantalla y abrila desde el ícono: entrás con Face ID, huella o la contraseña nueva.</p>
        <Boton href="/" tamano="accion" ancho>
          Seguir acá
        </Boton>
      </section>
    </main>
  );
}
