import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Instalar } from "@/components/Instalar";
import { MarcoAyuda, PasosNumerados } from "@/components/ayuda/MarcoAyuda";
import { Aviso, Boton, claseBoton } from "@/components/ui";
import { conDesde, desdeValido, destinoDesbloquear, esRobot, temaPorClave } from "@/lib/ayuda";
import { destinoSeguro } from "@/lib/bloqueo";
import { crearClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Ayuda para entrar · TrakRoad", robots: { index: false, follow: false } };

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Anota que se abrió el tema (solo tema y desde). Si la base no responde o llegó al tope, sigue igual. */
async function medir(tema: string, desde: string): Promise<string | null> {
  // Robots y vistas previas de links (WhatsApp, buscadores) no cuentan.
  if (esRobot((await headers()).get("user-agent"))) return null;
  try {
    const { data } = await (await crearClienteServidor()).rpc("registrar_ayuda", { p_tema: tema, p_desde: desde });
    return typeof data === "string" ? data : null;
  } catch {
    return null;
  }
}

export default async function TemaAyuda({ params, searchParams }: PageProps<"/ayuda/[tema]">) {
  const { tema: clave } = await params;
  const p = await searchParams;
  const desde = desdeValido(uno(p.desde));
  // Desde el bloqueo: la pantalla donde estaba (validada: siempre una ruta propia).
  const volverA = desde === "desbloquear" && uno(p.volver) ? destinoSeguro(uno(p.volver)) : null;
  const tema = temaPorClave(clave);
  if (!tema) redirect(conDesde("/ayuda?noexiste=1", desde));
  const sirvio = uno(p.sirvio) === "si";
  // Al volver de «¿Te sirvió?» no se cuenta otra apertura.
  const voto = sirvio ? null : await medir(tema.clave, desde);
  const bloqueada = desde === "desbloquear";
  const volver = bloqueada ? { href: destinoDesbloquear(volverA), texto: "Volver a desbloquear" } : { href: "/login?salida=1", texto: "Volver a entrar" };
  const acciones = tema.acciones.filter((a) => !a.soloDesbloqueo || bloqueada);

  return (
    <MarcoAyuda actual={tema.clave} desde={desde} volver={volverA}>
      <article className="flex max-w-xl flex-col gap-6">
        <Link href={conDesde("/ayuda", desde, volverA)} prefetch={false} className="flex min-h-toque items-center text-base font-medium text-primario lg:hidden">
          ← Todos los temas
        </Link>
        <h1 className="flex items-start gap-3 text-2xl font-bold text-tinta lg:text-3xl">
          <span aria-hidden="true">{tema.icono}</span>
          <span>{tema.titulo}</span>
        </h1>
        {tema.instalar ? (
          <Instalar />
        ) : (
          <div className="rounded-tarjeta bg-superficie p-5 shadow-tarjeta">
            <PasosNumerados pasos={tema.pasos} />
          </div>
        )}
        {tema.nota && <p className="rounded-tarjeta bg-primario-suave px-4 py-3 text-base text-primario-fuerte">💡 {tema.nota}</p>}
        {acciones.length > 0 && (
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {acciones.map((a) => {
              const clase = `${claseBoton({ variante: a.secundaria ? "secundario" : "principal", tamano: "accion" })} w-full sm:w-auto`;
              // Con la pantalla bloqueada hay sesión: ir al ingreso devolvería al bloqueo (y a Face ID,
              // justo lo que no anda). Se cierra la sesión como en «Entrar con email y contraseña».
              if (bloqueada && a.href.startsWith("/login")) {
                return (
                  <form key={a.href + a.texto} action="/desbloquear/salir" method="post" className="contents">
                    <button type="submit" className={clase}>
                      {a.texto}
                    </button>
                  </form>
                );
              }
              const href = a.href === "/desbloquear" ? destinoDesbloquear(volverA) : conDesde(a.href, desde, volverA);
              return (
                <Link key={a.href + a.texto} href={href} prefetch={false} className={clase}>
                  {a.texto}
                </Link>
              );
            })}
          </div>
        )}
        <section aria-label="¿Te sirvió?" className="border-t border-borde pt-5">
          {sirvio ? (
            <Aviso
              tono="exito"
              accion={
                <Link href={volver.href} prefetch={false} className={claseBoton({ variante: "texto", tamano: "compacto" })}>
                  {volver.texto}
                </Link>
              }
            >
              Buenísimo. Gracias por avisar.
            </Aviso>
          ) : (
            <form action="/ayuda/votar" method="post" className="flex flex-col gap-3">
              <p className="text-lg font-semibold text-tinta">¿Te sirvió?</p>
              <input type="hidden" name="tema" value={tema.clave} />
              <input type="hidden" name="desde" value={desde} />
              {volverA && <input type="hidden" name="volver" value={volverA} />}
              {voto && <input type="hidden" name="clave" value={voto} />}
              <div className="flex gap-3">
                <Boton type="submit" name="util" value="si" variante="secundario" tamano="normal" className="flex-1 sm:flex-none">
                  👍 Sí, gracias
                </Boton>
                <Boton type="submit" name="util" value="no" variante="secundario" tamano="normal" className="flex-1 sm:flex-none">
                  👎 No, ver otro tema
                </Boton>
              </div>
            </form>
          )}
        </section>
      </article>
    </MarcoAyuda>
  );
}
