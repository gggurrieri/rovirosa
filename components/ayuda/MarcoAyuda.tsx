import Link from "next/link";
import { type Desde, TEMAS, conDesde, destinoDesbloquear } from "@/lib/ayuda";

/**
 * Marco de «Ayuda para entrar» (sin sesión). A propósito distinto del asistente de adentro: no es
 * un chat, son temas fijos con pasos. En el celular, la lista o el tema (uno por pantalla); en la
 * computadora, la lista a la izquierda y el tema a la derecha.
 */
export function MarcoAyuda({
  actual,
  desde,
  volver = null,
  aviso,
  children,
}: {
  actual: string | null;
  desde: Desde;
  /** Desde el bloqueo: la pantalla a la que vuelve al desbloquear. */
  volver?: string | null;
  aviso?: React.ReactNode;
  children: React.ReactNode;
}) {
  const salida = desde === "desbloquear" ? { href: destinoDesbloquear(volver), texto: "Volver a desbloquear" } : { href: "/login?salida=1", texto: "Volver a entrar" };
  return (
    <div className="min-h-dvh bg-fondo">
      <header className="bg-primario text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 lg:px-6">
          <Link href={conDesde("/ayuda", desde, volver)} prefetch={false} className="flex min-h-toque items-center gap-2 text-lg font-bold">
            <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-xl">
              🛟
            </span>
            Ayuda para entrar
          </Link>
          <Link href={salida.href} prefetch={false} className="flex min-h-toque items-center text-base font-medium text-white/90 underline underline-offset-4">
            {salida.texto}
          </Link>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-6 lg:grid-cols-[320px_1fr] lg:px-6 lg:py-8">
        <nav aria-label="Temas de ayuda" className={actual ? "hidden lg:block" : ""}>
          <div className="flex flex-col lg:sticky lg:top-6">
            {aviso && <div className="mb-4 flex flex-col gap-3">{aviso}</div>}
            {actual ? (
              <h2 className="mb-4 text-xl font-bold text-tinta">¿En qué te ayudamos?</h2>
            ) : (
              <h1 className="mb-4 text-2xl font-bold text-tinta">¿En qué te ayudamos?</h1>
            )}
            <ul className="flex flex-col gap-2">
              {TEMAS.map((t) => {
                const elegido = t.clave === actual;
                return (
                  <li key={t.clave}>
                    <Link
                      href={conDesde(`/ayuda/${t.clave}`, desde, volver)}
                      prefetch={false}
                      aria-current={elegido ? "page" : undefined}
                      className={`flex min-h-16 items-center gap-3 rounded-tarjeta border-2 px-4 py-3 active:bg-primario-suave ${
                        elegido ? "border-primario bg-primario-suave" : "border-transparent bg-superficie shadow-tarjeta"
                      }`}
                    >
                      <span aria-hidden="true" className="text-2xl">
                        {t.icono}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-base font-semibold text-tinta">{t.titulo}</span>
                        <span className="text-sm text-tinta-3">{t.detalle}</span>
                      </span>
                      <span aria-hidden="true" className="text-xl text-tinta-3">
                        ›
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>
        <div className={actual ? "" : "hidden lg:block"}>{children}</div>
      </main>
    </div>
  );
}

/** Pasos numerados grandes (círculo con el número). */
export function PasosNumerados({ pasos }: { pasos: string[] }) {
  return (
    <ol className="flex flex-col gap-4">
      {pasos.map((p, i) => (
        <li key={p} className="flex gap-3 text-lg text-tinta">
          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primario text-base font-bold text-white">
            {i + 1}
          </span>
          <span className="pt-0.5">{p}</span>
        </li>
      ))}
    </ol>
  );
}
