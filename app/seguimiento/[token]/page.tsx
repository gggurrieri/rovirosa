import type { Metadata } from "next";
import { Chip, claseBoton, EstadoVacio, Tarjeta } from "@/components/ui";
import { hoyEnArgentina } from "@/lib/formato";
import {
  type AutoSeguimiento,
  botonContacto,
  ENTREGADOS_VISIBLES,
  LINK_NO_DISPONIBLE,
  PEDI_UNO_NUEVO,
  type Seguimiento,
  separarAutos,
  tarjetaAuto,
  textoActualizado,
  textoEnCamino,
  textoSinContacto,
  tituloEntregados,
} from "@/lib/seguimiento";
import { crearClienteAnonimo, TOKEN_SECRETO } from "@/lib/supabase/anonimo";

// Título y vista previa genéricos: WhatsApp los muestra en el chat (sin cliente, patentes ni empresa).
export const metadata: Metadata = {
  title: "Seguimiento de tus autos · TrakRoad",
  description: "Dónde está cada auto y la fecha estimada de entrega.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/**
 * Link de seguimiento del cliente: sin usuario, uno por cliente. Lo que sale lo decide la base
 * (seguimiento_publico): sin precios, cobros, chofer, unidad, número de viaje ni direcciones.
 * Se arma en el servidor y no depende de JavaScript.
 */
export default async function SeguimientoCliente({ params }: PageProps<"/seguimiento/[token]">) {
  const { token } = await params;
  const resultado = TOKEN_SECRETO.test(token) ? await leer(token) : null;

  if (resultado === "error") {
    return (
      <Columna>
        <div className="flex min-h-[70dvh] flex-col justify-center gap-3 text-center">
          <p className="text-5xl" aria-hidden="true">
            🔌
          </p>
          <h1 className="text-2xl font-bold">No pudimos cargar tus autos.</h1>
          <p className="text-base text-tinta-3">Probá de nuevo en un rato.</p>
          <a href="" className={`${claseBoton({ variante: "principal", tamano: "accion" })} mt-2 w-full`}>
            Probar de nuevo
          </a>
        </div>
      </Columna>
    );
  }
  // Inexistente, anulado, vencido o cliente desactivado: el mismo mensaje (la base devuelve lo mismo).
  if (!resultado) {
    return (
      <Columna>
        <div className="flex min-h-[70dvh] flex-col justify-center gap-3 text-center">
          <p className="text-5xl" aria-hidden="true">
            🔗
          </p>
          <h1 className="text-2xl font-bold">{LINK_NO_DISPONIBLE}</h1>
          <p className="text-base text-tinta-3">{PEDI_UNO_NUEVO}</p>
        </div>
      </Columna>
    );
  }

  const s = resultado;
  const hoy = hoyEnArgentina();
  const contacto = botonContacto(s.empresa, s.whatsapp);
  const { enCamino, entregados } = separarAutos(s.autos);
  const visibles = entregados.slice(0, ENTREGADOS_VISIBLES);
  const resto = entregados.slice(ENTREGADOS_VISIBLES);

  return (
    <Columna>
      <header>
        <p className="text-base font-semibold break-words text-tinta-2">{s.empresa}</p>
        <h1 className="mt-1 text-2xl font-bold">Seguimiento de tus autos</h1>
        <p className="mt-1 text-sm text-tinta-3">{textoActualizado(new Date())}</p>
      </header>

      {contacto && (
        <a href={contacto.href} rel="noopener noreferrer" className={`${claseBoton({ variante: "exito", tamano: "accion" })} w-full`}>
          <span aria-hidden="true">📲</span> {contacto.texto}
          <span className="sr-only"> (se abre WhatsApp)</span>
        </a>
      )}

      {s.autos.length === 0 ? (
        <EstadoVacio
          icono="🚚"
          texto={
            <>
              <span className="block font-semibold text-tinta">No tenés autos en viaje ahora.</span>
              <span className="mt-1 block">Cuando {s.empresa} cargue un viaje con tus autos, lo vas a ver acá. Guardá este link.</span>
            </>
          }
        />
      ) : (
        <>
          {enCamino.length > 0 && (
            <section aria-labelledby="en-camino" className="flex flex-col gap-3">
              <h2 id="en-camino" className="text-lg font-semibold">
                {textoEnCamino(enCamino.length)}
              </h2>
              {enCamino.map((a, n) => (
                <TarjetaSeguimiento key={`c${n}`} auto={a} hoy={hoy} empresa={s.empresa} conWhatsApp={contacto !== null} />
              ))}
            </section>
          )}
          {entregados.length > 0 && (
            <section aria-labelledby="entregados" className="flex flex-col gap-3">
              <h2 id="entregados" className="text-lg font-semibold">
                {tituloEntregados(s.dias)}
              </h2>
              {visibles.map((a, n) => (
                <TarjetaSeguimiento key={`e${n}`} auto={a} hoy={hoy} empresa={s.empresa} conWhatsApp={contacto !== null} />
              ))}
              {resto.length > 0 && (
                <details className="group flex flex-col gap-3">
                  <summary className="flex min-h-toque cursor-pointer items-center justify-center rounded-control border border-borde-campo bg-superficie px-4 text-base font-medium text-tinta group-open:mb-3">
                    Ver {resto.length} {resto.length === 1 ? "entregado" : "entregados"} más
                  </summary>
                  <div className="flex flex-col gap-3">
                    {resto.map((a, n) => (
                      <TarjetaSeguimiento key={`r${n}`} auto={a} hoy={hoy} empresa={s.empresa} conWhatsApp={contacto !== null} />
                    ))}
                  </div>
                </details>
              )}
            </section>
          )}
          {s.mas && <p className="text-sm text-tinta-3">Hay más autos de los que entran acá. Si buscás uno en particular, escribile a {s.empresa}.</p>}
        </>
      )}

      <footer className="mt-4 flex flex-col gap-1 text-center text-sm text-tinta-3">
        {!contacto && <p className="break-words">{textoSinContacto(s.empresa)}</p>}
        <p>Hecho con TrakRoad</p>
      </footer>
    </Columna>
  );
}

function Columna({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-10">{children}</main>;
}

function TarjetaSeguimiento({ auto, hoy, empresa, conWhatsApp }: { auto: AutoSeguimiento; hoy: string; empresa: string; conWhatsApp: boolean }) {
  const t = tarjetaAuto(auto, hoy, empresa, conWhatsApp);
  return (
    <Tarjeta acento={t.acento} data-auto-seguimiento>
      <h3 className="text-lg font-semibold break-words">{t.titulo}</h3>
      {t.identificacion && <p className="text-sm font-medium break-all text-tinta-2">{t.identificacion}</p>}
      <p className="mt-2">
        <Chip tono={t.chip.tono}>{t.chip.texto}</Chip>
      </p>
      {t.recorrido && <p className="mt-2 text-base break-words">{t.recorrido}</p>}
      {t.fecha && <p className="text-base text-tinta-2">{t.fecha}</p>}
      {t.aclaracion && <p className="text-sm text-tinta-3">Es estimada: si cambia, te avisamos.</p>}
      {auto.constancia && (
        <a href={`/constancia/${auto.constancia}`} rel="noopener noreferrer" className="mt-1 inline-flex min-h-toque items-center text-base font-medium text-primario underline-offset-4 active:underline">
          <span aria-hidden="true">📄</span>&nbsp;Ver constancia de entrega
        </a>
      )}
    </Tarjeta>
  );
}

async function leer(token: string): Promise<Seguimiento | null | "error"> {
  const { data, error } = await crearClienteAnonimo().rpc("seguimiento_publico", { p_token: token });
  if (error) {
    console.error("[seguimiento]", error.message);
    return "error";
  }
  return (data as Seguimiento | null) ?? null;
}
