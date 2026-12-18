import type { Metadata } from "next";
import { Boton } from "@/components/ui";

export const metadata: Metadata = { title: "Contraseña nueva · TrakRoad" };

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * Paso intermedio del link del mail: un toque en «Continuar» lo usa. Si el link se usara solo con
 * abrirlo, el antivirus del mail (que lo abre antes que la persona) lo dejaría vencido.
 */
export default async function ContinuarRecuperacion({ searchParams }: PageProps<"/recuperar/continuar">) {
  const p = await searchParams;
  const tokenHash = uno(p.token_hash);
  const codigo = uno(p.code);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-10 pb-10">
      <p className="mb-10 text-lg font-bold tracking-tight text-primario">TrakRoad</p>
      <div className="flex flex-1 flex-col justify-center pb-[10vh]">
        <h1 className="text-3xl font-bold text-tinta">Elegí tu contraseña nueva</h1>
        <p className="mt-2 mb-8 text-lg text-tinta-3">Tocá «Continuar» para elegirla. Tenés 15 minutos.</p>
        {tokenHash || codigo ? (
          <form method="post" action="/auth/recuperar">
            {tokenHash && <input type="hidden" name="token_hash" value={tokenHash} />}
            {tokenHash && <input type="hidden" name="type" value={uno(p.type)} />}
            {codigo && <input type="hidden" name="code" value={codigo} />}
            <Boton type="submit" tamano="accion" ancho>
              Continuar
            </Boton>
          </form>
        ) : (
          <Boton href="/recuperar" tamano="accion" ancho>
            Pedir un link nuevo
          </Boton>
        )}
      </div>
    </main>
  );
}
